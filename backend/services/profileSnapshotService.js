import { eq } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { usersTable, departments, courses, specializations } from '../models/schema.js';
import { getProfile } from './academicService.js';

export async function profileSnapshot(userId, connection = db, storedProfile) {
  const profile = storedProfile === undefined ? await getProfile(userId, connection) : storedProfile;
  const [user] = await connection.select({ name: usersTable.name, email: usersTable.email }).from(usersTable).where(eq(usersTable.id, userId));
  if (!user) return null;
  const [department] = profile?.department_id ? await connection.select({ name: departments.name }).from(departments).where(eq(departments.id, profile.department_id)) : [];
  const [course] = profile?.course_id ? await connection.select({ name: courses.name }).from(courses).where(eq(courses.id, profile.course_id)) : [];
  const [specialization] = profile?.specialization_id ? await connection.select({ name: specializations.name }).from(specializations).where(eq(specializations.id, profile.specialization_id)) : [];
  return {
    ...user, department: department?.name ?? null, course: course?.name ?? null, specialization: specialization?.name ?? null,
    graduation_year: profile?.graduation_year ?? null, student_roll_no: profile?.student_roll_no ?? null, student_id: profile?.student_id ?? null,
    github_url: profile?.github_url ?? null, phone: profile?.phone ?? null, linkedin_url: profile?.linkedin_url ?? null, portfolio_url: profile?.portfolio_url ?? null,
  };
}
