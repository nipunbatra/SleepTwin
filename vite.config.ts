import { defineConfig } from 'vitest/config';
// Relative base so the build works at any GitHub Pages path.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsDir: 'assets', rollupOptions: { input: ['index.html', 'progress.html'] } },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60000 },
});
