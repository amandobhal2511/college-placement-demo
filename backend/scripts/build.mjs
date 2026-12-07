import { mkdir, cp, writeFile, readdir, lstat, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const root = new URL('../../', import.meta.url);
const pdf = await PDFDocument.create();
// Fixed metadata keeps the fictional fixture byte-identical across builds.
const fixtureDate = new Date('2026-12-02T00:00:00.000Z');
pdf.setCreationDate(fixtureDate);
pdf.setModificationDate(fixtureDate);
pdf.setTitle('Fictional sample resume - Placement Portal');
pdf.setAuthor('Placement Portal');
const page = pdf.addPage([595, 842]);
const regular = await pdf.embedFont(StandardFonts.Helvetica);
const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
let y = 780;
function line(text, size = 12, strong = false) {
  page.drawText(text, { x: 48, y, size, font: strong ? bold : regular, color: rgb(.07, .25, .24) });
  y -= size + 17;
}
line('SAMPLE RESUME', 24, true);
line('Fictional document for demonstration only', 13, true);
line('Fictional Applicant', 19, true);
line('student@example.invalid | No real contact details');
y -= 16;
line('Education', 15, true);
line('Sample B.Tech Computer Science - Fictional University');
line('Sample coursework: programming, databases and web development');
y -= 16;
line('Skills', 15, true);
line('JavaScript, HTML, CSS, SQL, Git');
y -= 16;
line('Sample project', 15, true);
line('Campus Opportunities - a fictional placement workflow');
line('Built accessible forms, job filters and an application tracker.');
y -= 32;
line('This PDF does not represent a real applicant.', 12, true);
line('In simulated storage, the uploaded PDF is validated, then discarded.');
await writeFile(new URL('frontend/assets/sample-resume.pdf', root), await pdf.save());
const destination = new URL('public/', root);
const rootPath = await realpath(fileURLToPath(root));
const outputPath = path.resolve(fileURLToPath(destination));
// Only the repository's generated public directory may be removed. Refuse
// symlinks/junctions instead of following them to an unrelated directory.
if (path.dirname(outputPath) !== rootPath || path.basename(outputPath) !== 'public') throw new Error('Unsafe static output path.');
try {
  const output = await lstat(outputPath);
  if (output.isSymbolicLink() || !output.isDirectory() || await realpath(outputPath) !== outputPath) throw new Error('Static output must be a real directory inside the repository.');
} catch (error) { if (error.code !== 'ENOENT') throw error; }
await rm(outputPath, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
// Copy only the frontend. No environment files, backend data or uploads.
for (const folder of ['pages', 'js', 'css', 'assets']) await cp(new URL(`frontend/${folder}/`, root), new URL(folder + '/', destination), { recursive: true });
await cp(new URL('pages/index.html', destination), new URL('index.html', destination));
async function inspect(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || /\.(env|sql|dump|backup)$/i.test(entry.name)) throw new Error('Unexpected private file in static build.');
    if (entry.isDirectory()) await inspect(new URL(entry.name + '/', dir));
  }
}
await inspect(destination);
console.log('Portal static build ready: ' + fileURLToPath(destination));
