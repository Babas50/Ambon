import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/renderer',
  base: './',
  publicDir: '../../public',
  build: { outDir: '../../dist', emptyOutDir: true },
});
