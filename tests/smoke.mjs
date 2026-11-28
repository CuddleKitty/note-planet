import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 3210 + Math.floor(Math.random() * 200);
const base = `http://127.0.0.1:${port}`;
const dataDir = mkdtempSync(path.join(tmpdir(), 'tietie-test-'));

let passed = 0;
let failed = 0;
const failures = [];

function check(name, ok, extra = '') {
  if (ok) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`  FAIL ${name}${extra ? ` -> ${extra}` : ''}`);
  }
}

async function waitForServer(child) {
  for (let i = 0; i < 80; i += 1) {
    if (child.exitCode !== null) throw new Error('server exited early');
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
    } catch {
      /* 还没起来 */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('server did not start in time');
}

const jsonFetch = async (pathname, options = {}) => {
  const res = await fetch(base + pathname, options);
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { res, body };
};

const postJson = (pathname, payload) =>
  jsonFetch(pathname, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

const child = spawn(process.execPath, ['server.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(port), DATA_DIR: dataDir },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverLog = '';
child.stdout.on('data', (d) => {
  serverLog += d.toString();
});
child.stderr.on('data', (d) => {
  serverLog += d.toString();
});

const cleanup = () => {
  if (child.exitCode === null) child.kill();
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
};

try {
  await waitForServer(child);
  console.log('\n便签星球 · 接口与页面冒烟测试\n');

  /* ---------- 页面 ---------- */
  const home = await fetch(`${base}/`);
  const homeHtml = await home.text();
  check('首页可访问', home.status === 200);
  check('首页包含站点标题', homeHtml.includes('便签星球'));
  check('首页引入手写/字体选择脚本', homeHtml.includes('/app.js'));

  const css = await fetch(`${base}/styles.css`);
  check('样式表可访问', css.status === 200);
  const js = await fetch(`${base}/app.js`);
  check('脚本文件可访问', js.status === 200);

  /* ---------- 创建空间 ---------- */
  const created = await postJson('/api/spaces', {
    name: '验收便签墙',
    ownerName: '验收员',
    scene: 'cork',
  });
  check('创建空间返回 201', created.res.status === 201, `status=${created.res.status}`);
  const space = created.body || {};
  check('返回空间 id', typeof space.id === 'string' && space.id.length > 0);
  check('返回邀请链接', /^\/s\/[A-Za-z0-9_-]+\?share=/.test(space.shareUrl || ''));
  check('返回主人链接', /^\/s\/[A-Za-z0-9_-]+\?owner=/.test(space.ownerUrl || ''));
  check('场景被保存', space.scene === 'cork');

  const id = space.id;
  const share = new URL(space.shareUrl, base).searchParams.get('share');
  const owner = new URL(space.ownerUrl, base).searchParams.get('owner');

  /* ---------- 权限：读取 ---------- */
  const noToken = await jsonFetch(`/api/spaces/${id}`);
  check('无 token 读取被拒绝（403）', noToken.res.status === 403, `status=${noToken.res.status}`);
  check('拒绝响应不泄露便签', !noToken.body || !Array.isArray(noToken.body.notes));

  const wrongToken = await jsonFetch(`/api/spaces/${id}?token=deadbeefdeadbeefdeadbeef`);
  check('错误 token 被拒绝（403）', wrongToken.res.status === 403);

  const guestRead = await jsonFetch(`/api/spaces/${id}?token=${encodeURIComponent(share)}`);
  check('邀请链接可读取', guestRead.res.status === 200);
  check('访客角色正确', guestRead.body.role === 'guest');
  check('访客拿不到主人分享链接', guestRead.body.shareUrl === undefined);

  /* ---------- 留言 ---------- */
  const deniedWrite = await postJson(`/api/spaces/${id}/notes`, {
    author: '路人',
    text: '我没有链接',
  });
  check('无 token 不能留言（403）', deniedWrite.res.status === 403, `status=${deniedWrite.res.status}`);

  const added = await postJson(`/api/spaces/${id}/notes?token=${encodeURIComponent(share)}`, {
    author: '访客小鹿',
    text: '今天也要开心呀',
    color: 'mint',
    font: 'hand',
    sticker: '🌼',
  });
  check('访客可以留言（201）', added.res.status === 201, `status=${added.res.status}`);
  check('留言文字正确', added.body && added.body.note.text === '今天也要开心呀');
  check('留言颜色/字体/贴纸生效', added.body && added.body.note.color === 'mint' && added.body.note.font === 'hand' && added.body.note.sticker === '🌼');
  const noteId = added.body && added.body.note.id;

  const emptyNote = await postJson(`/api/spaces/${id}/notes?token=${encodeURIComponent(share)}`, {
    author: '空便签',
    text: '   ',
  });
  check('拒绝空白便签（400）', emptyNote.res.status === 400);

  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const handNote = await postJson(`/api/spaces/${id}/notes?token=${encodeURIComponent(share)}`, {
    author: '手写同学',
    text: '',
    image: png,
    color: 'sky',
    font: 'plain',
  });
  check('支持手写图片便签（201）', handNote.res.status === 201, `status=${handNote.res.status}`);
  check('手写图片被保存', Boolean(handNote.body && handNote.body.note.image.startsWith('data:image/png')));

  const badImage = await postJson(`/api/spaces/${id}/notes?token=${encodeURIComponent(share)}`, {
    text: '',
    image: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
  });
  check('拒绝 SVG 图片（400）', badImage.res.status === 400, `status=${badImage.res.status}`);

  /* ---------- 删除权限 ---------- */
  const guestDelete = await jsonFetch(`/api/spaces/${id}/notes/${noteId}?token=${encodeURIComponent(share)}`, {
    method: 'DELETE',
  });
  check('访客不能删除便签（403）', guestDelete.res.status === 403, `status=${guestDelete.res.status}`);

  const ownerRead = await jsonFetch(`/api/spaces/${id}?token=${encodeURIComponent(owner)}`);
  check('主人链接可读取', ownerRead.res.status === 200);
  check('主人角色正确', ownerRead.body.role === 'owner');
  check('主人能看到邀请链接', /^\/s\/.+\?share=/.test(ownerRead.body.shareUrl || ''));
  check('主人能看到访客的便签', ownerRead.body.notes.length === 2, `notes=${ownerRead.body.notes.length}`);

  const ownerDelete = await jsonFetch(`/api/spaces/${id}/notes/${noteId}?token=${encodeURIComponent(owner)}`, {
    method: 'DELETE',
  });
  check('主人可以删除便签（200）', ownerDelete.res.status === 200);

  const afterDelete = await jsonFetch(`/api/spaces/${id}?token=${encodeURIComponent(owner)}`);
  check('删除后便签数量减少', afterDelete.body.notes.length === 1, `notes=${afterDelete.body.notes.length}`);

  const deleteAgain = await jsonFetch(`/api/spaces/${id}/notes/${noteId}?token=${encodeURIComponent(owner)}`, {
    method: 'DELETE',
  });
  check('重复删除返回 404', deleteAgain.res.status === 404);

  const unknownSpace = await jsonFetch('/api/spaces/notexist?token=whatever');
  check('不存在的空间返回 404', unknownSpace.res.status === 404);

  /* ---------- 示例空间与 SPA ---------- */
  const demo = await jsonFetch('/api/demo');
  check('示例空间接口可用', demo.res.status === 200);
  const demoTokens = new URL(demo.body.shareUrl, base).searchParams;
  const demoRead = await jsonFetch(`/api/spaces/demo?token=${encodeURIComponent(demoTokens.get('share'))}`);
  check('示例墙有初始便签', demoRead.res.status === 200 && demoRead.body.notes.length > 0);

  const spa = await fetch(`${base}/s/${id}`);
  const spaHtml = await spa.text();
  check('空间页可直接刷新访问', spa.status === 200 && spaHtml.includes('便签星球'));

  const notFound = await fetch(`${base}/no-such-page`);
  check('未知静态页面返回 404', notFound.status === 404);

  const traversal = await fetch(`${base}/..%2fserver.js`);
  check('路径穿越被拦截', traversal.status !== 200, `status=${traversal.status}`);
} catch (err) {
  failed += 1;
  failures.push('测试运行异常');
  console.error('\n测试运行异常：', err && err.message);
  if (serverLog) console.error('\n服务端日志：\n' + serverLog);
} finally {
  cleanup();
}

console.log(`\n结果：通过 ${passed} 项，失败 ${failed} 项`);
if (failed > 0) {
  console.log('失败项：' + failures.join('；'));
  process.exitCode = 1;
} else {
  console.log('全部通过 ✨');
}