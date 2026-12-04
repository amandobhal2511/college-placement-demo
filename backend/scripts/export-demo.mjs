import { mkdir, cp, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';

const root = new URL('../../', import.meta.url);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const destination = new URL(`.local-test/publish-${stamp}/`, root);
await mkdir(destination, { recursive: true });
const files = ['package.json', 'pnpm-lock.yaml', 'index.js', 'vercel.json', '.vercelignore', '.gitignore', '.env.demo.example', 'README.md', 'DEPLOYMENT.md', 'PRODUCT_VISION.md', 'MVP_HANDOFF.md', 'AGENTS.md'];
const directories = ['frontend/pages', 'frontend/js', 'frontend/css', 'frontend/assets', 'backend/certs', 'backend/server', 'backend/controllers', 'backend/routes', 'backend/middlewares', 'backend/models', 'backend/services', 'backend/utils', 'backend/jobs', 'backend/drizzle', 'backend/scripts', 'backend/tests', '.github', 'docs'];
for (const name of files) await cp(new URL(name, root), new URL(name, destination));
for (const name of directories) await cp(new URL(name, root), new URL(name, destination), { recursive: true });
for (const name of ['app.js', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'drizzle.config.js', 'docker-compose.yml', 'docker-compose.test.yml', '.env.example']) await cp(new URL('backend/' + name, root), new URL('backend/' + name, destination));
const forbidden = /^(?:\.git|node_modules|private|backups|test-results|\.vercel|\.local-test|catalogue\.json)$/i;
const knownSecrets = [];
for (const name of ['backend/.env', '.env.demo.local']) {
  const contents = await readFile(new URL(name, root), 'utf8').catch(() => '');
  for (const [key, value] of Object.entries(parse(contents))) {
    if (key.endsWith('_URL')) { try { if (!new URL(value).password) continue; } catch { continue; } }
    if (/(?:PASSWORD|PASS|SECRET|TOKEN|DATABASE_URL|REDIS_URL)/.test(key) && value.length >= 12) knownSecrets.push(value);
  }
}
let count = 0;
async function inspect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (forbidden.test(entry.name) || (entry.name.startsWith('.env') && !entry.name.endsWith('.example'))) throw new Error('Private content found in export.');
    if (entry.isDirectory()) await inspect(new URL(entry.name + '/', directory));
    else {
      count++;
      if (/\.(js|mjs|json|md|html|yml|yaml|sql)$/.test(entry.name)) {
        const contents = await readFile(new URL(entry.name, directory), 'utf8');
        if (knownSecrets.some(value => contents.includes(value))) throw new Error('A local credential occurs in exported source. Review the source before publishing.');
        if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/.test(contents)) throw new Error('Potential secret found; export needs review.');
      }
    }
  }
}
await inspect(destination);
await writeFile(new URL('.local-test/latest-publish-path.txt', root), fileURLToPath(destination));
console.log(`Clean source export: ${fileURLToPath(destination)} (${count} files; no original Git history)`);
