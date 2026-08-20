import { cpSync, existsSync } from 'node:fs';

/**
 * tsc no copia archivos no-TS. Las migraciones SQL deben quedar
 * disponibles junto al código compilado en dist/.
 */
const assets = [['src/database/migrations', 'dist/database/migrations']];

for (const [from, to] of assets) {
  if (existsSync(from)) {
    cpSync(from, to, { recursive: true });
    console.log(`copied ${from} -> ${to}`);
  }
}
