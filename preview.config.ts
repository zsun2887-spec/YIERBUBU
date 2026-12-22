import { defineConfig } from 'vite';
export default defineConfig({
  build: {
    outDir: '/tmp/preview/dist', emptyOutDir: true,
    assetsInlineLimit: 100000000,
    lib: { entry: 'scripts/preview-entry.ts', formats: ['es'], fileName: 'entry' },
    rollupOptions: { external: ['@napi-rs/canvas', 'node:fs'] },
  },
});
