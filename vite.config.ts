import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the same build runs at any address (our Worker, or the OpenGame jam's static hosting).
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
