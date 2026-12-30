import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    // Single-page app served as static files (ADR 0011); SvelteKit 3 takes its config here.
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: adapter({ fallback: 'index.html' }),
    }),
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    // Same-origin API in development. changeOrigin rewrites Host to the backend's; the browser's
    // Origin header (http://localhost:5173) stays, and the backend checks both (conventions 1).
    proxy: { '/api': { target: 'http://127.0.0.1:3000', changeOrigin: true } },
  },
  test: { environment: 'jsdom', include: ['src/**/*.test.ts'] },
});
