import { Server as HttpServer } from 'node:http';
import { attachRooms } from '../server/src/rooms';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'crown-duel-rooms',
      configureServer(server) {
        if (server.httpServer instanceof HttpServer) attachRooms(server.httpServer);
      },
      configurePreviewServer(server) {
        if (server.httpServer instanceof HttpServer) attachRooms(server.httpServer);
      },
    },
  ],
  resolve: {
    alias: {
      '@arcade-chess/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
