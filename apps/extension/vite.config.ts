/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Builds dist/, the folder Chrome loads ("Load unpacked"). manifest.json comes from public/.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    target: 'chrome120',
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        newtab: path('./newtab.html'),
        popup: path('./popup.html'),
        signin: path('./signin.html'),
        offscreen: path('./offscreen.html'),
        background: path('./src/background/index.ts'),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
      },
    },
  },
  test: { include: ['src/**/*.test.ts'] },
});
