import { getDb } from './index';

await getDb();
console.log('Migrations applied');
process.exit(0);
