/// <reference types="vitest/config" />
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const pdfjs = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const pdfFolders = ['cmaps', 'standard_fonts', 'wasm'];

/**
 * What PDF.js fetches while reading: fonts and character maps for PDFs that don't embed theirs,
 * and the decoders that scanned PDFs need. Served under /pdfjs/.
 */
function pdfAssets(): Plugin {
  return {
    name: 'pdf-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const [folder = '', name = ''] = (req.url ?? '').split('?')[0]!.slice(1).split('/');
        if (!pdfFolders.includes(folder) || !readdirSync(path.join(pdfjs, folder)).includes(name))
          return next();
        if (name.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
        if (name.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript');
        res.end(readFileSync(path.join(pdfjs, folder, name)));
      });
    },
    generateBundle() {
      for (const folder of pdfFolders) {
        for (const name of readdirSync(path.join(pdfjs, folder))) {
          this.emitFile({
            type: 'asset',
            fileName: `pdfjs/${folder}/${name}`,
            source: readFileSync(path.join(pdfjs, folder, name)),
          });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfAssets()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5180, proxy: { '/api': 'http://localhost:4000' } },
  preview: { port: 5180, proxy: { '/api': 'http://localhost:4000' } },
  test: { environment: 'jsdom' },
});
