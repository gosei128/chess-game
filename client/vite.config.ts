import fs from 'node:fs';
import { Server as HttpServer } from 'node:http';
import { attachRooms, type AttachedRoomsHandle } from '../server/src/rooms';
import { AccountStore } from '../server/src/store';
import { handleApiRequest } from '../server/src/api';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function openDevStore() {
  return new AccountStore(path.resolve(__dirname, '../server/data/crown-duel.db'));
}

function syncStockfishEngine() {
  const srcDir = path.resolve(__dirname, '../node_modules/stockfish/bin');
  const dstDir = path.resolve(__dirname, 'public/engine');
  const files = ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm'];
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(dstDir, { recursive: true });
  for (const file of files) {
    const src = path.join(srcDir, file);
    const dst = path.join(dstDir, file);
    if (fs.existsSync(src) && (!fs.existsSync(dst) || fs.statSync(src).size !== fs.statSync(dst).size)) {
      fs.copyFileSync(src, dst);
    }
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'stockfish-engine-assets',
      buildStart() {
        syncStockfishEngine();
      },
      configureServer() {
        syncStockfishEngine();
      },
    },
    {
      name: 'crown-duel-rooms',
      configureServer(server) {
        const devStore = openDevStore();
        let rooms: AttachedRoomsHandle | null = null;
        if (server.httpServer instanceof HttpServer) {
          rooms = attachRooms(server.httpServer, devStore);
          server.httpServer.once('close', () => {
            rooms?.io.close();
            devStore.close();
            rooms = null;
          });
        }
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith('/api/')) {
            void handleApiRequest(req, res, devStore, () => rooms).then((handled) => {
              if (!handled) next();
            });
            return;
          }
          next();
        });
      },
      configurePreviewServer(server) {
        const devStore = openDevStore();
        let rooms: AttachedRoomsHandle | null = null;
        if (server.httpServer instanceof HttpServer) {
          rooms = attachRooms(server.httpServer, devStore);
          server.httpServer.once('close', () => {
            rooms?.io.close();
            devStore.close();
            rooms = null;
          });
        }
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith('/api/')) {
            void handleApiRequest(req, res, devStore, () => rooms).then((handled) => {
              if (!handled) next();
            });
            return;
          }
          next();
        });
      },
    },
  ],
  resolve: {
    alias: {
      '@arcade-chess/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/@rive-app/')) {
            return 'vendor-rive';
          }
          if (id.includes('node_modules/chess.js')) {
            return 'vendor-chess';
          }
          if (id.includes('node_modules/socket.io-client') || id.includes('node_modules/engine.io-client')) {
            return 'vendor-socket';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
  },
});
