import { attachRooms } from './rooms.js';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT ?? 3001);

app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'arcade-chess-server', milestone: 1 });
});

// Single-origin production hosting: serve built Vite client when present
const clientDistDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

const server = app.listen(PORT, () => {
  console.log(`[arcade-chess] server listening on http://localhost:${PORT}`);
});
attachRooms(server);
