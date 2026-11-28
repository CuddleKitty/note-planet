import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 3102;
const base = `http://127.0.0.1:${port}`;
const share = 'demo-share-2026';
const owner = 'demo-owner-2026';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function startApp() {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', () => {});
  child.stderr.on('data', () => {});
  return child;
}

async function stopApp(child) {
  if (!child || child.exitCode !== null) return;
  child.kill();
  for (let i = 0; i < 30 && child.exitCode === null; i += 1) await wait(100);
  if (child.exitCode === null) child.kill('SIGKILL');
}

async function waitHealth() {
  for (let i = 0; i < 90; i += 1) {
    try {
      const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) return;
    } catch {
      /* starting */
    }
    await wait(500);
  }
  throw new Error('server did not become healthy');
}

async function json(pathname, options = {}) {
  const res = await fetch(base + pathname, {
    ...options,
    headers: { 'Content-Type': 'application/json' },
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { res, body };
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
}

let app;

try {
  console.log('\nNeon end-to-end test (Postgres service)\n');

  app = startApp();
  await waitHealth();

  // First DB access creates the table and seeds the demo space in Neon.
  const demo1 = await json(`/api/spaces/demo?token=${share}`);
  check('read demo space from Neon', demo1.res.status === 200, `status=${demo1.res.status}`);
  check('demo notes seeded', Array.isArray(demo1.body?.notes) && demo1.body.notes.length >= 5, `notes=${demo1.body?.notes?.length}`);

  const marker = `neon-e2e-${Date.now()}`;
  const added = await json(`/api/spaces/demo/notes?token=${share}`, {
    method: 'POST',
    body: JSON.stringify({ author: 'Neon E2E', text: marker, color: 'mint', font: 'plain', sticker: '' }),
  });
  check('write note to Neon', added.res.status === 201, `status=${added.res.status}`);
  const noteId = added.body?.note?.id;

  const demo2 = await json(`/api/spaces/demo?token=${share}`);
  check('read back written note', demo2.body?.notes?.some((n) => n.id === noteId), `notes=${demo2.body?.notes?.length}`);

  const deleted = await json(`/api/spaces/demo/notes/${noteId}?token=${owner}`, { method: 'DELETE' });
  check('delete note from Neon', deleted.res.status === 200, `status=${deleted.res.status}`);

  await stopApp(app);
  app = startApp();
  await waitHealth();

  const demo3 = await json(`/api/spaces/demo?token=${share}`);
  check('data persisted after restart', demo3.res.status === 200 && !demo3.body.notes.some((n) => n.id === noteId), `notes=${demo3.body?.notes?.length}`);
} catch (err) {
  check('e2e run', false, err?.message || String(err));
} finally {
  await stopApp(app);
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exitCode = 1;