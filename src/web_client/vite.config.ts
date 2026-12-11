import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Dev server proxies /api and /media to the gateway (override with GATEWAY_URL).
const gateway_url = process.env.GATEWAY_URL ?? 'http://localhost:3000';
const proxy = {
  '/api': { target: gateway_url, changeOrigin: true },
  '/media': { target: gateway_url, changeOrigin: true },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173, proxy },
  preview: { proxy },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    // The Koala UI shell (Radix, Tippy, charts) lands in the entry chunk; pages are lazy.
    chunkSizeWarningLimit: 900,
    // Two entries: the modern React site and the retro MonoBook game window (iframe).
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        game: fileURLToPath(new URL('./game.html', import.meta.url)),
      },
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*_test.ts', 'tests/**/*_test.tsx'],
    setupFiles: ['tests/setup_tests.ts'],
  },
});
