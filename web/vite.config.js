import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    target: 'es2022',
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html'), app: resolve(__dirname, 'app.html') },
    },
  },
  worker: { format: 'es' },
  server: {
    // `npm run dev` here + `npx wrangler dev` in /worker → AI scripts work locally.
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
