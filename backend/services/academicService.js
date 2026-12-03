import { and, eq } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { departments, courses, specializations, studentProfiles } from '../models/schema.js';
import { fail, uuid } from '../utils/validation.js';

export async function validateAcademics(input, required = false, connection = db) {
  const department_id = uuid(input.department_id, 'department_id', !required);
  const course_id = uuid(input.course_id, 'course_id', !required);
  const specialization_id = uuid(input.specialization_id, 'specialization_id', true);
  const [department] = department_id ? await connection.select().from(departments).where(and(eq(departments.id, department_id), eq(departments.is_active, true))) : [];
  const [course] = course_id ? await connection.select().from(courses).where(and(eq(courses.id, course_id), eq(courses.is_active, true))) : [];
  const [specialization] = specialization_id ? await connection.select().from(specializations).where(and(eq(specializations.id, specialization_id), eq(specializations.is_active, true))) : [];
  if (department_id && !department) fail('Department is unavailable.');
  if (course_id && !course) fail('Course is unavailable.');
  if (specialization_id && !specialization) fail('Specialization is unavailable.');
  if (department && course && course.department_id !== department.id) fail('Course must belong to the selected department.');
  if (specialization && course && specialization.course_id !== course.id) fail('Specialization must belong to the selected course.');
  if (specialization && !course) {
    const [parent] = await connection.select().from(courses).where(eq(courses.id, specialization.course_id));
    if (!parent?.is_active || (department && parent.department_id !== department.id)) fail('Specialization must belong to the selected department.');
  }
  if (!required && !department_id && !course_id && !specialization_id) fail('An eligibility row needs at least one academic criterion.');
  return { department_id, course_id, specialization_id };
}
export async function getProfile(userId, connection = db) {
  const [profile] = await connection.select().from(studentProfiles).where(eq(studentProfiles.user_id, userId));
  return profile ?? null;
}
export function profileCompletion(profile) {
  const labels = { department_id: 'Department', course_id: 'Course', graduation_year: 'Graduation year', student_roll_no: 'Student Roll No.', student_id: 'Student ID' };
  const missing = Object.keys(labels).filter(key => !profile?.[key] || (typeof profile[key] === 'string' && !profile[key].trim()));
  return { complete: missing.length === 0, missing, missingLabels: missing.map(key => labels[key]) };
}
