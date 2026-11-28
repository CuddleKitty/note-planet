'use strict';

/**
 * 便签星球 —— 零依赖便签留言服务
 * 运行：node server.js
 * 数据：默认存 data/db.json；设置环境变量 DATABASE_URL 时改用 PostgreSQL（云端部署用）
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Neon CLI (`neon init` / `neon deploy`) writes service env vars to .env.local.
// Load them for local runs; on Neon hosting the platform injects env vars directly.
function loadEnvFile(file) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const idx = line.indexOf('=');
      if (idx <= 0) continue;
      const key = line.slice(0, idx).trim();
      let value = line.slice(idx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key && !(key in process.env)) process.env[key] = value;
    }
  } catch {
    /* missing file is fine */
  }
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;
loadEnvFile(path.join(ROOT, '.env.local'));
loadEnvFile(path.join(ROOT, '.env'));
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const DATABASE_URL = process.env.DATABASE_URL || '';

const SCENES = ['cafe', 'cork', 'blackboard', 'fridge', 'window'];
const FONTS = ['plain', 'hand', 'round', 'marker'];
const COLORS = ['yellow', 'pink', 'mint', 'sky', 'cream', 'lilac'];
const STICKERS = ['', '🌼', '🍓', '🐻', '☁️', '⭐', '🌿', '🍋', '🐣'];
const LIMIT = { spaceName: 30, author: 18, text: 600, image: 500000, notes: 300 };

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/* ---------------- 通用工具 ---------------- */

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function randomId(bytes = 5) {
  return crypto.randomBytes(bytes).toString('hex');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readJsonBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, '内容太大啦，换一张小一点的便签吧'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, '请求格式不正确'));
      }
    });
    req.on('error', reject);
  });
}

/* ---------------- 数据层 ---------------- */

// 云端部署时设置 DATABASE_URL（例如 Neon / Supabase 的 PostgreSQL 连接串），
// 数据会存在数据库里，不依赖服务器本地磁盘；本地不设置时用 data/db.json。
let pgPool = null;

function getPool() {
  if (!DATABASE_URL) return null;
  if (!pgPool) {
    const { Pool } = require('pg');
    pgPool = new Pool({
      connectionString: DATABASE_URL,
      ssl: /sslmode=require|neon\.tech|supabase\.co/.test(DATABASE_URL)
        ? { rejectUnauthorized: false }
        : undefined,
      max: 5,
    });
  }
  return pgPool;
}

async function ensureDb() {
  const pool = getPool();
  if (pool) {
    await pool.query('CREATE TABLE IF NOT EXISTS tietie_kv (key text PRIMARY KEY, value jsonb NOT NULL)');
    return;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) await writeDb({ spaces: {} });
}

async function readDb() {
  const pool = getPool();
  if (pool) {
    const result = await pool.query("SELECT value FROM tietie_kv WHERE key = 'db'");
    const value = result.rows[0] && result.rows[0].value;
    if (!value || typeof value !== 'object' || typeof value.spaces !== 'object' || value.spaces === null) {
      return { spaces: {} };
    }
    return value;
  }
  try {
    const db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    if (!db || typeof db !== 'object' || typeof db.spaces !== 'object' || db.spaces === null) {
      return { spaces: {} };
    }
    return db;
  } catch {
    return { spaces: {} };
  }
}

async function writeDb(db) {
  const pool = getPool();
  if (pool) {
    await pool.query(
      `INSERT INTO tietie_kv (key, value) VALUES ('db', $1::jsonb)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [JSON.stringify(db)]
    );
    return;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

const demoNote = (author, text, color, font, sticker, minutesAgo, extra = {}) => ({
  id: randomId(6),
  author,
  text,
  image: '',
  color,
  font,
  sticker,
  createdAt: new Date(Date.now() - minutesAgo * 60 * 1000).toISOString(),
  ...extra,
});

async function seedDemo(db) {
  if (db.spaces.demo) return db.spaces.demo;
  const space = {
    id: 'demo',
    name: '周末咖啡角',
    ownerName: '店长小贴',
    scene: 'cafe',
    shareToken: 'demo-share-2026',
    ownerToken: 'demo-owner-2026',
    createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    notes: [
      demoNote('拿铁不加糖', '今天的云像棉花糖，愿你也有甜甜的一天 ☁️', 'sky', 'hand', '☁️', 12),
      demoNote('前排小橘', '咖啡馆靠窗的位置留给你，下次一起写便签呀。', 'pink', 'round', '🍓', 47),
      demoNote('阿栗', '如果今天有点累，就先把肩膀放下来，慢慢来也很快。', 'yellow', 'hand', '🌼', 96),
      demoNote('小满', '本周的小确幸：热拿铁、好天气、还有你读到这里。', 'mint', 'marker', '🌿', 180),
      demoNote('糯米团', '记得多喝水！(๑•̀ㅂ•́)و✧', 'lilac', 'round', '🐻', 300),
    ],
  };
  db.spaces.demo = space;
  await writeDb(db);
  return space;
}

/* ---------------- 权限 ---------------- */

function tokenRole(space, token) {
  if (!token) return null;
  if (safeEqual(token, space.ownerToken)) return 'owner';
  if (safeEqual(token, space.shareToken)) return 'guest';
  return null;
}

function publicSpace(space, role) {
  const notes = (space.notes || []).map((n) => ({
    id: n.id,
    author: n.author,
    text: n.text,
    image: n.image,
    color: n.color,
    font: n.font,
    sticker: n.sticker,
    createdAt: n.createdAt,
  }));
  const payload = {
    id: space.id,
    name: space.name,
    ownerName: space.ownerName,
    scene: space.scene,
    createdAt: space.createdAt,
    role,
    notes,
  };
  if (role === 'owner') {
    payload.shareUrl = `/s/${space.id}?share=${space.shareToken}`;
  }
  return payload;
}

/* ---------------- API ---------------- */

async function handleApi(req, res, url, pathname) {
  const method = req.method || 'GET';

  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'GET' && pathname === '/api/demo') {
    const db = await readDb();
    const space = await seedDemo(db);
    return sendJson(res, 200, {
      id: space.id,
      name: space.name,
      scene: space.scene,
      shareUrl: `/s/${space.id}?share=${space.shareToken}`,
      ownerUrl: `/s/${space.id}?owner=${space.ownerToken}`,
    });
  }

  if (method === 'POST' && pathname === '/api/spaces') {
    const body = await readJsonBody(req);
    const db = await readDb();
    const name = String(body.name || '').trim();
    const ownerName = String(body.ownerName || '').trim() || '墙的主人';
    const scene = SCENES.includes(body.scene) ? body.scene : 'cafe';

    if (!name) throw new HttpError(400, '先给便签墙起个名字吧');
    if (Array.from(name).length > LIMIT.spaceName) throw new HttpError(400, '名字太长啦');
    if (Array.from(ownerName).length > LIMIT.author) throw new HttpError(400, '昵称太长啦');

    let id;
    do {
      id = randomId(4);
    } while (db.spaces[id] || id === 'demo');

    const space = {
      id,
      name,
      ownerName,
      scene,
      shareToken: randomId(12),
      ownerToken: randomId(12),
      createdAt: new Date().toISOString(),
      notes: [],
    };
    db.spaces[id] = space;
    await writeDb(db);

    return sendJson(res, 201, {
      id,
      name,
      scene,
      shareUrl: `/s/${id}?share=${space.shareToken}`,
      ownerUrl: `/s/${id}?owner=${space.ownerToken}`,
    });
  }

  const match = pathname.match(/^\/api\/spaces\/([A-Za-z0-9_-]+)(?:\/notes(?:\/([A-Za-z0-9_-]+))?)?$/);
  if (match) {
    const id = match[1];
    const noteId = match[2];
    const isNotes = /\/notes/.test(pathname);
    const token = url.searchParams.get('token') || '';
    const db = await readDb();
    const space = db.spaces[id];
    if (!space) throw new HttpError(404, '这面便签墙不存在，或者已经被收起来啦');

    const role = tokenRole(space, token);

    if (method === 'GET' && !isNotes) {
      if (!role) throw new HttpError(403, '这面便签墙需要邀请链接才能进入哦');
      return sendJson(res, 200, publicSpace(space, role));
    }

    if (method === 'POST' && isNotes && !noteId) {
      if (!role) throw new HttpError(403, '没有邀请链接的话，不能在这里留言哦');
      const body = await readJsonBody(req);
      const notes = space.notes || [];
      if (notes.length >= LIMIT.notes) throw new HttpError(429, '这面墙贴满啦，先撕掉几张再贴吧');

      const text = Array.from(String(body.text || '').trim()).slice(0, LIMIT.text).join('');
      const note = {
        id: randomId(6),
        author: Array.from(String(body.author || '').trim()).slice(0, LIMIT.author).join('') || '匿名小可爱',
        text,
        image: '',
        color: COLORS.includes(body.color) ? body.color : 'yellow',
        font: FONTS.includes(body.font) ? body.font : 'hand',
        sticker: STICKERS.includes(body.sticker) ? body.sticker : '',
        createdAt: new Date().toISOString(),
      };

      if (typeof body.image === 'string' && body.image) {
        if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(body.image)) {
          throw new HttpError(400, '手写图片格式不正确');
        }
        if (body.image.length > LIMIT.image) {
          throw new HttpError(413, '手写便签太大啦，画小一点试试');
        }
        note.image = body.image;
      }

      if (!note.text && !note.image) throw new HttpError(400, '便签还是空白的呢，写点什么吧');

      db.spaces[id] = { ...space, notes: [...notes, note] };
      await writeDb(db);
      return sendJson(res, 201, { note, role });
    }

    if (method === 'DELETE' && isNotes && noteId) {
      if (role !== 'owner') throw new HttpError(403, '只有便签墙的主人才能撕掉别人的便签哦');
      const notes = space.notes || [];
      const next = notes.filter((n) => n.id !== noteId);
      if (next.length === notes.length) throw new HttpError(404, '这张便签已经不在啦');
      db.spaces[id] = { ...space, notes: next };
      await writeDb(db);
      return sendJson(res, 200, { ok: true, removed: noteId });
    }
  }

  throw new HttpError(404, '接口不存在');
}

/* ---------------- 静态文件 ---------------- */

function sendNotFound(res) {
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
  <title>走丢啦 · 便签星球</title>
  <body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#fff7f2;font-family:'PingFang SC','Microsoft YaHei',sans-serif;color:#6b5a4e">
  <div style="text-align:center;padding:40px">
    <div style="font-size:64px">🧸</div>
    <h1 style="font-size:22px">这页便签走丢啦</h1>
    <p style="opacity:.7">要不回到墙上看看？</p>
    <a href="/" style="display:inline-block;margin-top:12px;padding:12px 22px;border-radius:999px;background:#ff8fa3;color:#fff;text-decoration:none">回到首页</a>
  </div></body></html>`;
  const body = Buffer.from(html, 'utf8');
  res.writeHead(404, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end('Method Not Allowed');
  }

  let rel = pathname;
  if (rel === '/') rel = '/index.html';
  if (/^\/s\/[A-Za-z0-9_-]+\/?$/.test(rel)) rel = '/index.html';

  const safeRel = path.normalize(rel).replace(/^([/\\])+/, '');
  const filePath = path.resolve(PUBLIC_DIR, safeRel);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Forbidden');
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) return sendNotFound(res);
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

/* ---------------- 服务入口 ---------------- */

const server = http.createServer(async (req, res) => {
  const startedAt = Date.now();
  let pathname = '/';
  try {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');

    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    pathname = decodeURIComponent(url.pathname);

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, url, pathname);
      console.log(`${req.method} ${pathname} ${res.statusCode} ${Date.now() - startedAt}ms`);
      return;
    }

    serveStatic(req, res, pathname);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (!(err instanceof HttpError)) console.error('[server]', err);
    if (!res.headersSent) {
      sendJson(res, status, { error: err.message || '服务器开小差了，请稍后再试' });
    } else {
      res.end();
    }
    console.log(`${req.method} ${pathname} ${status} ${Date.now() - startedAt}ms`);
  }
});

async function start() {
  await ensureDb();
  await seedDemo(await readDb());

  server.listen(PORT, HOST, () => {
    console.log('');
    console.log('  🧸  便签星球已开启');
    console.log(`      本地访问：http://localhost:${PORT}`);
    console.log(`      示例便签墙：http://localhost:${PORT}/s/demo?share=demo-share-2026`);
    if (DATABASE_URL) console.log('      数据存储：PostgreSQL（DATABASE_URL）');
    console.log('');
  });
}

start().catch((err) => {
  console.error('[startup]', err);
  process.exit(1);
});