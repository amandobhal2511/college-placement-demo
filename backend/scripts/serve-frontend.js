import express from 'express';
import { fileURLToPath } from 'node:url';
const app = express();
const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
app.get('/', (_req, res) => res.sendFile('pages/index.html', { root: frontend }));
app.use(express.static(frontend));
app.listen(5500, () => console.log('Frontend: http://localhost:5500/'));
