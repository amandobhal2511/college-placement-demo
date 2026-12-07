import express from 'express';
import { fileURLToPath } from 'node:url';
const app = express();
app.use(express.static(fileURLToPath(new URL('../../frontend/', import.meta.url))));
app.listen(5500, () => console.log('Frontend: http://localhost:5500/pages/index.html'));
