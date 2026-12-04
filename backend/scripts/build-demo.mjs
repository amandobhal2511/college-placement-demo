import { mkdir, cp, writeFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const root = new URL('../../', import.meta.url);
const pdf = await PDFDocument.create();
pdf.setTitle('Fictional sample resume - Placement Portal Demo');
pdf.setAuthor('Placement Portal Demo');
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
line('Demo Student', 19, true);
line('student@example.invalid | No real contact details');
y -= 16;
line('Education', 15, true);
line('Demo B.Tech Computer Science - Fictional University');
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
line('No personal resume was uploaded or stored by this demo.');
await writeFile(new URL('frontend/assets/sample-resume.pdf', root), await pdf.save());
const destination = new URL('public/', root);
await mkdir(destination, { recursive: true });
// Copy only the frontend. No environment files, backend data or uploads.
for (const folder of ['pages', 'js', 'css', 'assets']) await cp(new URL(`frontend/${folder}/`, root), new URL(folder + '/', destination), { recursive: true });
async function inspect(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || /\.(env|sql|dump|backup)$/i.test(entry.name)) throw new Error('Unexpected private file in static build.');
    if (entry.isDirectory()) await inspect(new URL(entry.name + '/', dir));
  }
}
await inspect(destination);
console.log('Portal static build ready: ' + fileURLToPath(destination));
