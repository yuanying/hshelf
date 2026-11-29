import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: '../d',
    emptyOutDir: true,
    license: { fileName: 'licenses.md' },
  },
});
