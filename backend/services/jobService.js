import { jobScope } from './dataScope.js';
import { and, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { jobs, jobEligibility, applications, usersTable } from '../models/schema.js';
import { getProfile, profileCompletion, validateAcademics } from './academicService.js';
import { fail, object, string } from '../utils/validation.js';
import { validateQuestions } from './questionService.js';

export const jobStatuses = ['draft', 'published', 'closed', 'cancelled', 'completed', 'archived'];
export const applicationStatuses = ['pending', 'under_review', 'shortlisted', 'interview', 'selected', 'offer_issued', 'offer_accepted', 'joined', 'rejected', 'withdrawn', 'offer_declined', 'cancelled'];

export function eligibilityFor(job, criteria, profile, applied = false, now = new Date()) {
  const reasons = [];
  if (job.status !== 'published') reasons.push('This job is not accepting applications.');
  if (job.application_deadline && new Date(job.application_deadline) <= now) reasons.push('The application deadline has passed.');
  const completion = profileCompletion(profile);
  if (!completion.complete) reasons.push(`Complete your profile: ${completion.missingLabels.join(', ')}.`);
  if (process.env.REQUIRE_STUDENT_VERIFICATION === 'true' && profile?.verification_status !== 'verified') reasons.push('The placement office must verify your student records before you can apply.');
  if (job.details?.graduation_years?.length && !job.details.graduation_years.includes(profile?.graduation_year)) reasons.push('Your graduation batch does not match this opportunity.');
  const academicallyEligible = criteria.length === 0 || criteria.some(row => ['department_id', 'course_id', 'specialization_id'].every(key => !row[key] || row[key] === profile?.[key]));
  if (!academicallyEligible) reasons.push('Your academic profile does not match this job’s eligibility criteria.');
  if (applied) reasons.push('You have already applied.');
  return { canApply: reasons.length === 0, academicallyEligible, applied, reasons };
}

export async function validateJob(input, connection = db, existing) {
  const body = object(input);
  const values = {};
  for (const [key, max] of Object.entries({ title: 200, company_name: 200, description: 20000, job_type: 50, work_mode: 50 })) values[key] = string(body[key], key, max, true);
  values.location = string(body.location, 'location', 200);
  values.application_questions = body.application_questions === undefined ? existing?.application_questions ?? [] : validateQuestions(body.application_questions, existing?.application_questions ?? []);
  const details = object(body.details ?? existing?.details ?? {});
  values.details = {};
  for (const key of ['salary_period', 'currency', 'internship_duration', 'joining_date', 'selection_rounds', 'service_agreement']) values.details[key] = string(details[key], key, 1000);
  if (details.salary_period && !['year', 'month', 'hour', 'stipend_month'].includes(details.salary_period)) fail('Choose a valid compensation period.');
  if (details.currency && !/^[A-Z]{3}$/.test(details.currency)) fail('Currency must be a three-letter code such as INR.');
  if (details.rolling === true && !body.application_deadline) fail('Set an application deadline. Rolling applications are no longer supported.');
  values.details.vacancies = details.vacancies === '' || details.vacancies == null ? null : Number(details.vacancies);
  if (values.details.vacancies !== null && (!Number.isInteger(values.details.vacancies) || values.details.vacancies < 1 || values.details.vacancies > 10000)) fail('Vacancies must be between 1 and 10,000.');
  values.details.graduation_years = details.graduation_years || [];
  if (!Array.isArray(values.details.graduation_years) || values.details.graduation_years.length > 20 || values.details.graduation_years.some(y => !Number.isInteger(y) || y < 1950 || y > new Date().getFullYear() + 15)) fail('Enter valid graduation years.');
  values.company_id = null;
  for (const key of ['salary_min', 'salary_max']) {
    const value = Object.hasOwn(body, 'expected_salary') ? (key === 'salary_min' ? body.expected_salary : null) : body[key];
    if (value == null || value === '') values[key] = null;
    else {
      if (!['string', 'number'].includes(typeof value) || !/^\d+(\.\d{1,2})?$/.test(String(value)) || Number(value) > 9999999999.99) fail('Expected salary must be a nonnegative amount with at most two decimal places.');
      values[key] = String(value);
    }
  }
  if (values.salary_min !== null && values.salary_max !== null && Number(values.salary_min) > Number(values.salary_max)) fail('Salary maximum must be at least the minimum.');
  values.status = body.status ?? 'draft';
  if (!jobStatuses.includes(values.status)) fail('Invalid job status.');
  values.application_deadline = null;
  if (body.application_deadline) {
    if (typeof body.application_deadline !== 'string' || !/T.*(Z|[+-]\d{2}:\d{2})$/.test(body.application_deadline)) fail('Deadline must be an ISO timestamp with a timezone.');
    const date = new Date(body.application_deadline);
    if (!Number.isFinite(date.getTime())) fail('Invalid deadline.');
    values.application_deadline = date;
  }
  if (values.status === 'published' && !values.application_deadline) fail('Set an application deadline before publishing.');
  if (values.status === 'published' && values.application_deadline && values.application_deadline <= new Date()) fail('Published jobs must have a future deadline.');
  if (!Array.isArray(body.eligibility ?? []) || (body.eligibility?.length ?? 0) > 50) fail('Eligibility must contain at most 50 rows.');
  const criteria = [];
  for (const row of body.eligibility ?? []) criteria.push(await validateAcademics(object(row), false, connection));
  return { values, criteria };
}

export async function attachJobDetails(rows, userId, connection = db) {
  if (!rows.length) return [];
  const ids = rows.map(row => row.id);
  const criteria = await connection.select().from(jobEligibility).where(inArray(jobEligibility.job_id, ids));
  const profile = userId ? await getProfile(userId, connection) : null;
  const applied = userId ? await connection.select({ job_id: applications.job_id }).from(applications).where(and(eq(applications.student_id, userId), inArray(applications.job_id, ids))) : [];
  return rows.map(({ admin_id, ...job }) => {
    const eligibility = criteria.filter(row => row.job_id === job.id).map(({ department_id, course_id, specialization_id }) => ({ department_id, course_id, specialization_id }));
    return { ...job, expected_salary: job.salary_max != null && job.salary_min != null && Number(job.salary_max) !== Number(job.salary_min) ? null : job.salary_min ?? job.salary_max, effective_status: job.status === 'published' && job.application_deadline && new Date(job.application_deadline) <= new Date() ? 'closed' : job.status, eligibility, ...(userId ? { eligibilityResult: eligibilityFor(job, eligibility, profile, applied.some(row => row.job_id === job.id)) } : {}) };
  });
}

export async function listJobs(query, userId, admin = false, connection = db) {
  const conditions = [];
  if (process.env.DEMO_MODE !== 'true') conditions.push(jobScope(connection));
  if (!admin) conditions.push(eq(jobs.status, 'published'));
  if (!admin && process.env.DEMO_MODE === 'true') {
    const [student] = await connection.select().from(usersTable).where(eq(usersTable.id, userId));
    if (!student?.demo_workspace_id) return [];
    conditions.push(inArray(jobs.admin_id, connection.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.demo_workspace_id, student.demo_workspace_id))));
  }
  if (admin && userId) conditions.push(eq(jobs.admin_id, userId));
  if (query.q) {
    const q = string(query.q, 'search', 200, true).replace(/[\\%_]/g, '\\$&');
    conditions.push(or(ilike(jobs.title, `%${q}%`), ilike(jobs.company_name, `%${q}%`), ilike(jobs.description, `%${q}%`)));
  }
  for (const key of ['job_type', 'work_mode', 'status']) if (query[key]) conditions.push(eq(jobs[key], string(query[key], key, 50, true)));
  if (query.location) conditions.push(ilike(jobs.location, `%${string(query.location, 'location', 200, true).replace(/[\\%_]/g, '\\$&')}%`));
  const rows = await connection.select().from(jobs).where(and(...conditions)).orderBy(desc(jobs.created_at));
  const enriched = await attachJobDetails(rows, admin ? null : userId, connection);
  const visible = admin ? enriched : enriched.filter(job => !job.application_deadline || new Date(job.application_deadline) > new Date());
  return query.eligible === 'true' ? visible.filter(job => job.eligibilityResult?.canApply) : visible;
}
