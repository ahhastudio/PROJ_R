import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  resolve: { alias: { '@pixelfx': fileURLToPath(new URL('./src/vendor/pixelfx', import.meta.url)) } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
