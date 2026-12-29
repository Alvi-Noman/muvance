// The portfolio is plain HTML, images and fonts: building it is copying public/ to dist/.
import { cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const app = join(import.meta.dirname, '..');

rmSync(join(app, 'dist'), { recursive: true, force: true });
cpSync(join(app, 'public'), join(app, 'dist'), { recursive: true });
