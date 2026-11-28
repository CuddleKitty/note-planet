import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

function loadEnv(file) {
  try {
    const text = readFileSync(file, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const idx = line.indexOf('=');
      if (idx <= 0 || line.trim().startsWith('#')) continue;
      const key = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch {
    /* ignore */
  }
}

loadEnv('.env.local');
loadEnv('.env');

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is missing (run neon init/deploy first).');
  process.exit(1);
}

const localDb = JSON.parse(readFileSync(path.join(root, 'data', 'db.json'), 'utf8'));
const spaces = Object.keys(localDb.spaces || {});
console.log('local spaces:', spaces.join(', '));

const client = new pg.Client({
  connectionString: databaseUrl,
  ssl: /neon\.tech|sslmode=require/.test(databaseUrl) ? { rejectUnauthorized: false } : undefined,
});

await client.connect();
await client.query('CREATE TABLE IF NOT EXISTS tietie_kv (key text PRIMARY KEY, value jsonb NOT NULL)');
await client.query(
  `INSERT INTO tietie_kv (key, value) VALUES ('db', $1::jsonb)
   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
  [JSON.stringify(localDb)]
);

const result = await client.query("SELECT value FROM tietie_kv WHERE key = 'db'");
const remote = result.rows[0].value;
console.log('neon spaces:', Object.keys(remote.spaces || {}).join(', '));
console.log('neon notes in 5c4082f5:', remote.spaces['5c4082f5']?.notes?.length ?? 0);
await client.end();