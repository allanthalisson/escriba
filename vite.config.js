import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
  server: { host: true, port: 5173 },
});
