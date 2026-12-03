import { and, eq } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { departments, courses, specializations, studentProfiles, usersTable } from '../models/schema.js';
import { fail, uuid, string, object, url } from '../utils/validation.js';
import { getProfile, profileCompletion, validateAcademics } from '../services/academicService.js';
import { profileSnapshot } from '../services/profileSnapshotService.js';

export async function academicReferences(req, res) {
  const departmentId = req.query.department_id && uuid(req.query.department_id, 'department_id');
  const courseId = req.query.course_id && uuid(req.query.course_id, 'course_id');
  const departmentRows = await db.select({ id: departments.id, name: departments.name }).from(departments).where(eq(departments.is_active, true)).orderBy(departments.name);
  const courseRows = departmentId ? await db.select({ id: courses.id, name: courses.name, department_id: courses.department_id }).from(courses).where(and(eq(courses.department_id, departmentId), eq(courses.is_active, true))).orderBy(courses.name) : [];
  if (courseId && (!departmentId || !courseRows.some(c => c.id === courseId))) fail('Select the department that contains this course.');
  const specializationRows = courseId ? await db.select({ id: specializations.id, name: specializations.name, course_id: specializations.course_id }).from(specializations).where(and(eq(specializations.course_id, courseId), eq(specializations.is_active, true))).orderBy(specializations.name) : [];
  res.json({ success: true, departments: departmentRows, courses: courseRows, specializations: specializationRows });
}
export async function me(req, res) {
  const [user] = await db.select({ id: usersTable.id, name: usersTable.name, email: usersTable.email, role: usersTable.role, admin_scope: usersTable.admin_scope }).from(usersTable).where(eq(usersTable.id, req.user.id));
  if (!user) fail('Account not found.', 401);
  res.json({ success: true, user });
}
export async function readProfile(req, res) {
  const profile = await getProfile(req.user.id);
  res.json({ success: true, profile, summary: await profileSnapshot(req.user.id, db, profile), completion: profileCompletion(profile) });
}
export async function saveProfile(req, res) {
  const body = object(req.body);
  const academic = await validateAcademics(body, true);
  const phone = string(body.phone, 'phone', 20);
  if (phone && !/^[+\d ()-]{7,20}$/.test(phone)) fail('Enter a valid phone number.');
  const year = !['string', 'number'].includes(typeof body.graduation_year) || body.graduation_year === '' ? null : Number(body.graduation_year);
  if (year === null || !Number.isInteger(year) || year < 1950 || year > new Date().getUTCFullYear() + 15) fail('Graduation year is required and must be a valid year.');
  const studentRollNo = string(body.student_roll_no, 'Student Roll No.', 100, true);
  const studentId = string(body.student_id, 'Student ID', 100, true);
  const githubUrl = url(body.github_url, 'GitHub URL');
  if (githubUrl) {
    const parsed = new URL(githubUrl);
    if (parsed.protocol !== 'https:' || !['github.com', 'www.github.com'].includes(parsed.hostname) || parsed.username || parsed.password || parsed.port) fail('GitHub URL must be an HTTPS URL on github.com.');
  }
  const previous = await getProfile(req.user.id);
  const identityChanged = !previous || previous.student_roll_no !== studentRollNo || previous.student_id !== studentId || previous.graduation_year !== year || Object.entries(academic).some(([k, v]) => previous[k] !== v);
  const values = { ...academic, phone, graduation_year: year, student_roll_no: studentRollNo, student_id: studentId, github_url: githubUrl, linkedin_url: url(body.linkedin_url, 'linkedin_url'), portfolio_url: url(body.portfolio_url, 'portfolio_url'), job_email_opt_in: body.job_email_opt_in ?? previous?.job_email_opt_in ?? true, ...(identityChanged ? { verification_status: 'pending', verified_by: null, verified_at: null } : {}), updated_at: new Date() };
  if (typeof values.job_email_opt_in !== 'boolean') fail('Preferences must be true or false.');
  const [profile] = await db.insert(studentProfiles).values({ user_id: req.user.id, ...values }).onConflictDoUpdate({ target: studentProfiles.user_id, set: values }).returning();
  res.json({ success: true, message: 'Profile saved.', profile, completion: profileCompletion(profile) });
}
