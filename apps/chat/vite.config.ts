/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5177,
    proxy: {
      '/api': 'http://localhost:4000',
      // Calls: LiveKit, when it runs locally.
      '/rtc': { target: 'ws://localhost:7880', ws: true },
    },
  },
  test: {
    environment: 'jsdom',
  },
});
