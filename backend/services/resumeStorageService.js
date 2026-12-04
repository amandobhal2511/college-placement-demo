import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { fail } from '../utils/validation.js';
import { maxResumeBytes } from '../middlewares/resumeUpload.js';

const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
export function resumeDirectory() {
  const directory = path.resolve(process.env.RESUME_STORAGE_DIR || fileURLToPath(new URL('../private/resumes', import.meta.url)));
  const relative = path.relative(frontend, directory);
  if (!relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))) throw new Error('RESUME_STORAGE_DIR must be outside the public frontend.');
  return directory;
}
export function resumePath(key) {
  if (!/^[0-9a-f-]{36}\.pdf$/.test(key)) throw new Error('Invalid private resume key.');
  return path.join(resumeDirectory(), key);
}
export async function validateResume(file) {
  if (!file || !file.size) fail('A nonempty PDF resume is required.');
  if (file.size > maxResumeBytes) fail(`Resume exceeds ${maxResumeBytes / 1024 / 1024} MB. Choose a smaller PDF.`, 413);
  if (file.mimetype !== 'application/pdf' || !file.buffer.subarray(0, 8).toString('ascii').match(/^%PDF-\d\.\d/) || !file.buffer.subarray(-1024).toString('latin1').includes('%%EOF')) fail('The file is not a valid PDF. Export your resume as PDF and try again.');
  try {
    const pdf = await PDFDocument.load(file.buffer, { updateMetadata: false, throwOnInvalidObject: true });
    if (pdf.isEncrypted || pdf.getPageCount() < 1) throw new Error('Empty or encrypted PDF');
  } catch { fail('The PDF is damaged, empty, or password-protected. Export an unprotected PDF and try again.'); }
  return { filename: path.basename(file.originalname.replaceAll('\\', '/')).replace(/[\x00-\x1f\x7f]/g, '').slice(-255) || 'resume.pdf', size: file.size };
}
export async function saveResume(buffer, key) {
  try {
    await mkdir(resumeDirectory(), { recursive: true, mode: 0o700 });
    await writeFile(resumePath(key), buffer, { flag: 'wx', mode: 0o600 });
  }
  catch (error) {
    if (!['EEXIST', 'ENOTDIR'].includes(error.code)) await removeResume(key);
    throw Object.assign(new Error('Resume could not be stored. Please try again.'), { status: 503 });
  }
}
export async function removeResume(key) {
  try { await unlink(resumePath(key)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
export const newResumeKey = () => randomUUID() + '.pdf';
