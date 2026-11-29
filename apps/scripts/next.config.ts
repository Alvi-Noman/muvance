import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  // The app lives in a monorepo: trace server files from the repository root.
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  outputFileTracingIncludes: {
    '/**': ['./drizzle/**/*', './public/fonts/**/*'],
  },
  serverExternalPackages: ['playwright-core', 'pg', '@electric-sql/pglite'],
  poweredByHeader: false,
  typedRoutes: false,
};

export default config;
