import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { and, eq } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { departments, courses, specializations } from '../models/schema.js';
import { object, string, fail } from '../utils/validation.js';

// Explicit operator input; no invented university catalogue is installed automatically.
export async function importAcademics(input) {
  if (!Array.isArray(input) || !input.length) fail('Expected a nonempty array of departments.');
  await db.transaction(async tx => {
    for (const entry of input) {
      object(entry);
      const name = string(entry.name, 'department name', 150, true);
      if (!Array.isArray(entry.courses)) fail('Each department needs a courses array.');
      await tx.insert(departments).values({ name }).onConflictDoNothing();
      const [department] = await tx.select().from(departments).where(eq(departments.name, name));
      for (const courseInput of entry.courses) {
        object(courseInput);
        const courseName = string(courseInput.name, 'course name', 150, true);
        const degree = string(courseInput.degree_level, 'degree_level', 50, true);
        await tx.insert(courses).values({ name: courseName, degree_level: degree, department_id: department.id }).onConflictDoNothing();
        const [course] = await tx.select().from(courses).where(and(eq(courses.department_id, department.id), eq(courses.name, courseName)));
        if (!Array.isArray(courseInput.specializations ?? [])) fail('Specializations must be an array of names.');
        for (const specialization of courseInput.specializations ?? []) await tx.insert(specializations).values({ course_id: course.id, name: string(specialization, 'specialization name', 150, true) }).onConflictDoNothing();
      }
    }
  });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (!process.argv[2]) throw new Error('Usage: pnpm import:academics <catalogue.json>');
    await importAcademics(JSON.parse(await readFile(process.argv[2], 'utf8')));
    console.log('Academic catalogue imported. Existing records were preserved.');
  } finally { await db.$client.end(); }
}
