// Bundles the Electron main process and preload scripts with esbuild.
import { build, context } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

const watch = process.argv.includes('--watch');
const production = process.argv.includes('--production') || process.env.NODE_ENV === 'production';

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: production ? false : 'inline',
  minify: production,
  logLevel: 'info',
  outExtension: { '.js': '.cjs' },
};

const builds = [
  {
    ...common,
    entryPoints: { index: 'src/main/index.ts' },
    outdir: 'dist/main',
    // Loaded from node_modules at runtime: they resolve their own preload scripts.
    external: ['electron', 'electron-chrome-extensions', 'electron-chrome-web-store'],
  },
  {
    ...common,
    entryPoints: {
      ui: 'src/preload/ui.ts',
      tab: 'src/preload/tab.ts',
      'extension-compat': 'src/preload/extension-compat.ts',
    },
    outdir: 'dist/preload',
    // Sandboxed preloads can only require 'electron', so everything else is bundled in.
    external: ['electron'],
  },
];

mkdirSync('dist', { recursive: true });
if (existsSync('build/icon.ico')) copyFileSync('build/icon.ico', 'dist/icon.ico');

if (watch) {
  for (const options of builds) {
    const ctx = await context(options);
    await ctx.watch();
  }
} else {
  await Promise.all(builds.map((options) => build(options)));
}
