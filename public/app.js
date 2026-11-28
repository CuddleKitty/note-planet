'use strict';

/* ==========================================================
   便签星球 · 前端逻辑
   ========================================================== */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const noteDialog = document.getElementById('noteDialog');
const shareDialog = document.getElementById('shareDialog');

const SCENES = [
  { id: 'cafe', name: '咖啡馆木桌', desc: '一杯热咖啡，慢慢写下今天', surface: 'surface-cafe' },
  { id: 'cork', name: '房间软木板', desc: '暖黄的灯，钉住所有小心愿', surface: 'surface-cork' },
  { id: 'blackboard', name: '教室黑板', desc: '粉笔字的悄悄话，会保存很久', surface: 'surface-blackboard' },
  { id: 'fridge', name: '冰箱门', desc: '贴在家人都看得见的地方', surface: 'surface-fridge' },
  { id: 'window', name: '窗边阳光墙', desc: '有光的地方，便签也会发光', surface: 'surface-window' },
];

const NOTE_COLORS = [
  { id: 'yellow', label: '奶油黄', hex: '#fff3b0' },
  { id: 'pink', label: '草莓粉', hex: '#ffd9e4' },
  { id: 'mint', label: '薄荷绿', hex: '#d5f4e5' },
  { id: 'sky', label: '天空蓝', hex: '#d7ecff' },
  { id: 'cream', label: '米白', hex: '#fff8e6' },
  { id: 'lilac', label: '薰衣草', hex: '#e6ddff' },
];

const FONTS = [
  { id: 'hand', label: '手写体', cls: 'fh' },
  { id: 'round', label: '圆体', cls: 'fr' },
  { id: 'plain', label: '电子体', cls: 'fp' },
  { id: 'marker', label: '马克笔', cls: 'fm' },
];

const STICKERS = ['', '🌼', '🍓', '🐻', '☁️', '⭐', '🌿', '🍋', '🐣'];

const LS_MINE = 'tietie.spaces.v1';
const LS_AUTHOR = 'tietie.author.v1';
const LS_NOTE_COLOR = 'tietie.last-color.v1';

const state = {
  view: 'home',
  id: null,
  token: null,
  role: null,
  space: null,
  scene: 'cafe',
  author: '',
  noteMode: 'type',
  draft: { color: 'yellow', font: 'hand', sticker: '' },
  formReady: false,
  padReady: false,
};

const pad = {
  canvas: null,
  ctx: null,
  strokes: [],
  current: null,
};

/* ---------- 基础工具 ---------- */

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}

function hashOf(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function tiltOf(id) {
  return ((hashOf(String(id)) % 9) - 4) * 0.9;
}

function shiftOf(id) {
  return ((hashOf(`${id}s`) % 7) - 3) * 2;
}

function timeAgo(iso) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Math.max(0, Date.now() - t);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} 天前`;
  const d = new Date(t);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

let toastTimer = null;
function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || `请求失败（${res.status}）`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function absoluteUrl(url) {
  try {
    return new URL(url, location.origin).href;
  } catch {
    return url;
  }
}

function sceneName(id) {
  const found = SCENES.find((s) => s.id === id);
  return found ? found.name : '便签墙';
}

function sceneSurface(id) {
  const found = SCENES.find((s) => s.id === id);
  return found ? found.surface : 'surface-cafe';
}

/* ---------- 本地存储 ---------- */

function lsGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function lsSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 隐私模式下忽略 */
  }
}

function loadMine() {
  const list = lsGet(LS_MINE, []);
  if (!Array.isArray(list)) return [];
  return list.filter((item) => item && item.id && item.ownerUrl);
}

function saveMine(entry) {
  const list = loadMine().filter((item) => item.id !== entry.id);
  list.unshift(entry);
  lsSet(LS_MINE, list.slice(0, 12));
}

function loadAuthor() {
  const name = lsGet(LS_AUTHOR, '');
  return typeof name === 'string' ? name : '';
}

function saveAuthor(name) {
  lsSet(LS_AUTHOR, name || '');
}

/* ---------- 路由 ---------- */

function parseRoute() {
  const m = location.pathname.match(/^\/s\/([A-Za-z0-9_-]+)\/?$/);
  if (!m) return { view: 'home' };
  const params = new URLSearchParams(location.search);
  const owner = params.get('owner');
  const share = params.get('share');
  return { view: 'space', id: m[1], token: owner || share || '' };
}

function boot() {
  bindGlobal();
  const route = parseRoute();
  if (route.view === 'space') {
    renderSpace(route.id, route.token);
  } else {
    document.title = '便签星球 · 把想说的话贴在这里';
    renderHome();
  }
}

/* ==========================================================
   首页
   ========================================================== */

function renderHome() {
  state.view = 'home';
  state.scene = 'cafe';
  state.space = null;
  state.role = null;

  const mine = loadMine();

  app.innerHTML = `
  <div class="home">
    <header class="nav">
      <a class="brand" href="/"><span class="brand-mark">📌</span> 便签星球</a>
      <div class="nav-actions">
        <button type="button" class="ghost-btn" id="demoBtn">🎈 先看看示例</button>
      </div>
    </header>

    <main>
      <section class="hero">
        <p class="eyebrow">治愈系便签留言墙</p>
        <h1>把想说的话，<br /><span class="hl">轻轻贴</span>在这里</h1>
        <p class="hero-sub">
          挑一个喜欢的场景，创建属于你们的便签空间。<br />
          把邀请链接发给想念的人，让他们留一张小纸条，或者一段真实的笔迹。
        </p>
        <div class="hero-notes" aria-hidden="true">
          <div class="hero-note">今天也要<br />好好吃饭呀<small>— 小海豹</small></div>
          <div class="hero-note">见到你的时候，<br />风都是甜的 🍓<small>— 阿栗</small></div>
          <div class="hero-note">慢慢来，<br />也很快 🌿<small>— 小满</small></div>
        </div>
        <a class="hero-cta" href="#create">开始创建 →</a>
      </section>

      <section class="create-section" id="create">
        <div class="section-head">
          <h2>创建你的便签墙</h2>
          <p>先挑一个场景，便签会轻轻贴在上面</p>
        </div>

        <form class="create-card" id="createForm" novalidate>
          <fieldset class="scene-field">
            <legend><span class="step">1</span>选一个场景</legend>
            <div class="scene-grid" id="sceneGrid">
              ${SCENES.map(sceneCardHtml).join('')}
            </div>
          </fieldset>

          <div class="create-fields">
            <label class="field">
              <span class="create-legend"><span class="step">2</span>给这面墙起个名字</span>
              <input class="text-input" id="spaceName" maxlength="30" placeholder="例如：我们的周末咖啡角" autocomplete="off" />
            </label>
            <label class="field">
              <span class="create-legend"><span class="step">3</span>你的昵称</span>
              <input class="text-input" id="ownerName" maxlength="18" placeholder="例如：小鱼" autocomplete="nickname" value="${esc(loadAuthor())}" />
            </label>
          </div>

          <div class="create-foot">
            <p class="hint">创建后会得到两条链接：分享给朋友的邀请链接，以及只有你能用的主人链接。</p>
            <button type="submit" class="primary-btn big" id="createBtn">创建便签墙</button>
          </div>
        </form>
      </section>

      ${mine.length ? mineSectionHtml(mine) : ''}

      <section class="features">
        <article class="feature">
          <div class="feature-icon">🔗</div>
          <h3>有链接才能进</h3>
          <p>没有邀请链接的人，看不到也进不来。链接就是这面墙的小门票。</p>
        </article>
        <article class="feature">
          <div class="feature-icon">✂️</div>
          <h3>主人随时整理</h3>
          <p>只有创建者能撕掉任何一张便签，把墙面留给温柔的话。</p>
        </article>
        <article class="feature">
          <div class="feature-icon">✍️</div>
          <h3>手写或打字</h3>
          <p>可以选可爱字体打字，也可以拿起鼠标、手指直接写下真实笔迹。</p>
        </article>
      </section>
    </main>

    <footer class="foot">便签星球 · 把小小的温柔，贴在一起 🤍</footer>
  </div>`;

  bindHome();
}

function sceneCardHtml(scene) {
  return `<button type="button" class="scene-card" data-scene="${scene.id}" aria-pressed="false">
    <span class="scene-thumb ${scene.surface}"><i class="thumb-note"></i></span>
    <span class="scene-meta"><strong>${esc(scene.name)}</strong><small>${esc(scene.desc)}</small></span>
    <span class="tick" aria-hidden="true">✓</span>
  </button>`;
}

function mineSectionHtml(mine) {
  return `<section class="mine">
    <h2 class="mine-title">🧸 我创建的便签墙</h2>
    <div class="mine-list">
      ${mine
        .map(
          (item) => `<a class="mine-card" href="${esc(item.ownerUrl)}">
            <span class="mine-thumb ${sceneSurface(item.scene)}"><i class="thumb-note"></i></span>
            <span class="mine-name">${esc(item.name)}</span>
            <span class="mine-meta">${esc(sceneName(item.scene))} · 主人模式</span>
          </a>`
        )
        .join('')}
    </div>
  </section>`;
}

function bindHome() {
  const grid = $('#sceneGrid');
  if (grid) {
    grid.addEventListener('click', (e) => {
      const card = e.target.closest('.scene-card');
      if (!card) return;
      $$('.scene-card', grid).forEach((c) => c.setAttribute('aria-pressed', 'false'));
      card.setAttribute('aria-pressed', 'true');
      state.scene = card.dataset.scene;
    });
    const first = $('.scene-card', grid);
    if (first) {
      first.setAttribute('aria-pressed', 'true');
      state.scene = first.dataset.scene;
    }
  }

  const form = $('#createForm');
  if (form) form.addEventListener('submit', onCreateSubmit);

  const demoBtn = $('#demoBtn');
  if (demoBtn) demoBtn.addEventListener('click', () => goDemo(demoBtn));
}

async function onCreateSubmit(event) {
  event.preventDefault();
  const btn = $('#createBtn');
  const name = $('#spaceName').value.trim();
  const ownerName = $('#ownerName').value.trim();
  const scene = state.scene || 'cafe';

  if (!name) {
    toast('先给便签墙起个名字吧');
    $('#spaceName').focus();
    return;
  }

  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = '正在搭建…';

  try {
    const data = await api('/api/spaces', {
      method: 'POST',
      body: JSON.stringify({ name, ownerName, scene }),
    });
    saveMine({
      id: data.id,
      name: data.name,
      scene: data.scene,
      shareUrl: data.shareUrl,
      ownerUrl: data.ownerUrl,
      createdAt: Date.now(),
    });
    if (ownerName) {
      saveAuthor(ownerName);
      state.author = ownerName;
    }
    try {
      sessionStorage.setItem('tietie.shareOnce', data.id);
    } catch {
      /* ignore */
    }
    location.assign(data.ownerUrl);
  } catch (err) {
    toast(err.message || '创建失败了，再试一次吧');
    btn.disabled = false;
    btn.textContent = original;
  }
}

async function goDemo(btn) {
  if (btn) btn.disabled = true;
  try {
    const demo = await api('/api/demo');
    location.assign(demo.shareUrl);
  } catch (err) {
    toast(err.message || '示例暂时打不开');
    if (btn) btn.disabled = false;
  }
}

/* ==========================================================
   空间页
   ========================================================== */

async function renderSpace(id, token) {
  state.view = 'space';
  state.id = id;
  state.token = token;

  if (!token) {
    renderLocked('这面便签墙需要邀请链接才能进入哦。');
    return;
  }

  app.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p>正在把便签墙铺开…</p></div>`;

  try {
    const data = await api(`/api/spaces/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`);
    state.space = data;
    state.role = data.role;
    paintSpace();

    let shareOnce = null;
    try {
      shareOnce = sessionStorage.getItem('tietie.shareOnce');
    } catch {
      shareOnce = null;
    }
    if (shareOnce === id) {
      try {
        sessionStorage.removeItem('tietie.shareOnce');
      } catch {
        /* ignore */
      }
      openShareDialog();
    }
  } catch (err) {
    if (err.status === 403 || err.status === 404) renderLocked(err.message, err.status);
    else renderError(err);
  }
}

function renderLocked(message, status) {
  document.title = '需要一张小门票 · 便签星球';
  app.innerHTML = `
  <div class="locked">
    <div class="locked-card">
      <div class="locked-emoji">${status === 404 ? '🫥' : '🔒'}</div>
      <h1>${status === 404 ? '这面墙不在了' : '需要一张小门票'}</h1>
      <p>${esc(message || '这面便签墙需要邀请链接才能进入哦。')}</p>
      <div class="locked-actions">
        <a class="primary-btn" href="/">创建我的便签墙</a>
        <button type="button" class="ghost-btn" id="lockedDemo">看看示例</button>
      </div>
      <p class="locked-tip">小提示：邀请链接里带有类似 <code>?share=…</code> 的字符，向朋友要一下完整链接就可以进来啦。</p>
    </div>
  </div>`;

  const demoBtn = $('#lockedDemo');
  if (demoBtn) demoBtn.addEventListener('click', () => goDemo(demoBtn));
}

function renderError(err) {
  document.title = '便签被风吹乱了 · 便签星球';
  app.innerHTML = `
  <div class="locked">
    <div class="locked-card">
      <div class="locked-emoji">😵‍💫</div>
      <h1>便签被风吹乱了</h1>
      <p>${esc(err.message || '加载失败了，请稍后再试')}</p>
      <div class="locked-actions">
        <button type="button" class="primary-btn" id="retryBtn">重新加载</button>
        <a class="ghost-btn" href="/">回到首页</a>
      </div>
    </div>
  </div>`;

  const retry = $('#retryBtn');
  if (retry) retry.addEventListener('click', () => location.reload());
}

function paintSpace() {
  const space = state.space;
  const isOwner = state.role === 'owner';
  const hasNotes = space.notes.length > 0;
  const tipText = !hasNotes
    ? '点右上角「贴一张」，写下第一张便签吧 ✨'
    : isOwner
      ? '你是这面墙的主人，点便签左上角的 ✕ 可以撕掉便签'
      : '点右上角「贴一张」，留下你的便签 · 手写也可以哦';
  document.title = `${space.name} · 便签星球`;

  app.innerHTML = `
  <div class="space">
    <div class="scene-bg ${sceneSurface(space.scene)}"></div>
    <div class="scene-decor" aria-hidden="true">${decorHtml(space.scene)}</div>

    <header class="space-bar">
      <a class="back icon-btn" href="/" title="回到首页" aria-label="回到首页">←</a>
      <div class="space-title">
        <h1>${esc(space.name)}</h1>
        <p id="metaLine"></p>
      </div>
      <div class="space-actions">
        <button type="button" class="ghost-btn" id="shareBtn" title="邀请朋友">🔗<span class="btn-label">邀请朋友</span></button>
        <button type="button" class="primary-btn" id="addNoteBtn" title="贴一张便签">✏️<span class="btn-label">贴一张</span></button>
      </div>
    </header>

    <main class="board-wrap">
      <div class="board${space.notes.length ? '' : ' is-empty'}" id="board">
        ${space.notes.length ? space.notes.map((n) => noteHtml(n, isOwner)).join('') : emptyBoardHtml()}
      </div>
    </main>

    <div class="board-tip">
      <span>${tipText}</span>
    </div>
  </div>`;

  updateSpaceMeta();
  bindSpace();
}

function updateSpaceMeta() {
  const meta = $('#metaLine');
  if (!meta || !state.space) return;
  const isOwner = state.role === 'owner';
  meta.innerHTML = `${state.space.notes.length} 张便签 · <b>${isOwner ? '主人' : '受邀访客'}</b>${
    isOwner ? ` · 由 ${esc(state.space.ownerName)} 创建` : ''
  }`;
}

function emptyBoardHtml() {
  return `<div class="board-empty">
    <div class="empty-emoji">🌱</div>
    <h3>这面墙还空空的</h3>
    <p>贴第一张便签，让这里热闹起来吧</p>
    <button type="button" class="ghost-btn" id="emptyAddBtn">✏️ 写第一张</button>
  </div>`;
}

function noteHtml(note, isOwner, isNew = false) {
  const color = NOTE_COLORS.some((c) => c.id === note.color) ? note.color : 'yellow';
  const font = FONTS.some((f) => f.id === note.font) ? note.font : 'hand';
  const sticker = STICKERS.includes(note.sticker) ? note.sticker : '';
  const tilt = tiltOf(note.id).toFixed(2);
  const shift = shiftOf(note.id);

  return `<article class="note color-${color} font-${font}${isNew ? ' is-new' : ''}" style="--tilt:${tilt}deg; --shift:${shift}px" data-note-id="${esc(note.id)}">
    <span class="note-tape" aria-hidden="true"></span>
    ${sticker ? `<span class="note-sticker" aria-hidden="true">${sticker}</span>` : ''}
    ${note.image ? `<img class="note-image" src="${esc(note.image)}" alt="手写便签" loading="lazy" />` : ''}
    ${note.text ? `<p class="note-text">${esc(note.text)}</p>` : ''}
    <footer class="note-foot">
      <span class="note-author">— ${esc(note.author)}</span>
      <time class="note-time" datetime="${esc(note.createdAt)}">${timeAgo(note.createdAt)}</time>
    </footer>
    ${
      isOwner
        ? `<button type="button" class="note-del" title="撕掉这张便签" aria-label="撕掉这张便签">✕</button>
      <div class="note-confirm">
        <p>要撕掉这张便签吗？</p>
        <div class="row">
          <button type="button" class="danger" data-confirm-delete>撕掉</button>
          <button type="button" class="keep" data-cancel-delete>再想想</button>
        </div>
      </div>`
        : ''
    }
  </article>`;
}

function bindSpace() {
  const shareBtn = $('#shareBtn');
  if (shareBtn) shareBtn.addEventListener('click', openShareDialog);

  const addBtn = $('#addNoteBtn');
  if (addBtn) addBtn.addEventListener('click', openNoteDialog);

  const board = $('#board');
  if (board) {
    board.addEventListener('click', handleBoardClick);
  }
}

async function handleBoardClick(event) {
  const target = event.target;

  if (target.closest('#emptyAddBtn')) {
    openNoteDialog();
    return;
  }

  const delBtn = target.closest('.note-del');
  if (delBtn) {
    const note = delBtn.closest('.note');
    $$('.note.is-confirming').forEach((n) => n !== note && n.classList.remove('is-confirming'));
    note.classList.add('is-confirming');
    return;
  }

  const cancel = target.closest('[data-cancel-delete]');
  if (cancel) {
    cancel.closest('.note').classList.remove('is-confirming');
    return;
  }

  const confirm = target.closest('[data-confirm-delete]');
  if (confirm) {
    await removeNote(confirm.closest('.note'));
  }
}

async function removeNote(noteEl) {
  if (!noteEl) return;
  const noteId = noteEl.dataset.noteId;
  noteEl.classList.remove('is-confirming');
  noteEl.classList.add('is-removing');

  try {
    await api(`/api/spaces/${encodeURIComponent(state.id)}/notes/${encodeURIComponent(noteId)}?token=${encodeURIComponent(state.token)}`, {
      method: 'DELETE',
    });
    state.space.notes = state.space.notes.filter((n) => n.id !== noteId);
    updateSpaceMeta();
    setTimeout(() => {
      noteEl.remove();
      if (!state.space.notes.length) {
        const board = $('#board');
        if (board) {
          board.innerHTML = emptyBoardHtml();
          board.classList.add('is-empty');
        }
      }
    }, 380);
    toast('便签已经轻轻撕下来啦');
  } catch (err) {
    noteEl.classList.remove('is-removing');
    toast(err.message || '撕不下来，再试一次吧');
  }
}

/* ==========================================================
   场景装饰
   ========================================================== */

function decorHtml(scene) {
  switch (scene) {
    case 'cafe':
      return `<div class="cup">
        <span class="steam s1"></span><span class="steam s2"></span><span class="steam s3"></span>
        <div class="cup-body"></div><div class="cup-handle"></div><div class="cup-saucer"></div>
      </div>`;
    case 'cork':
      return `<div class="cork-frame"></div>
        <span class="pin" style="left:6%;top:15%"></span>
        <span class="pin" style="left:90%;top:9%"></span>
        <span class="pin" style="left:84%;top:77%"></span>
        <span class="pin" style="left:9%;top:83%"></span>`;
    case 'blackboard':
      return `<div class="chalk-text">今天也要<br />开开心心呀 ☺</div><div class="chalk-tray"></div>`;
    case 'fridge':
      return `<div class="fridge-line"></div><div class="fridge-handle"></div>
        <span class="magnet" style="left:4%;top:17%">🧲</span>
        <span class="magnet" style="left:87%;top:7%;transform:rotate(8deg)">⭐</span>
        <span class="magnet" style="left:79%;top:87%;font-size:34px">🍓</span>`;
    case 'window':
      return `${buntingSvg()}
        <div class="sunbeam" style="width:360px;height:360px;left:-90px;top:-120px"></div>
        <div class="sunbeam" style="width:260px;height:260px;left:58%;top:5%"></div>
        <div class="plant">🪴</div>`;
    default:
      return '';
  }
}

function buntingSvg() {
  const colors = ['#ff9eb5', '#ffd166', '#8fd6c2', '#9ecfff', '#c9b8f5'];
  let flags = '';
  for (let i = 0; i < 14; i += 1) {
    const x = 18 + i * 54;
    flags += `<polygon points="${x},24 ${x + 34},24 ${x + 17},52" fill="${colors[i % colors.length]}" opacity="0.8" />`;
  }
  return `<svg class="bunting" viewBox="0 0 780 60" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0,22 Q195,42 390,24 T780,26" fill="none" stroke="rgba(120,90,65,.32)" stroke-width="2" />
    ${flags}
  </svg>`;
}

/* ==========================================================
   写便签弹层
   ========================================================== */

function openNoteDialog() {
  if (!state.role) return;
  initNoteForm();
  resetNoteForm();
  noteDialog.showModal();
  setTimeout(() => {
    const input = state.noteMode === 'draw' ? $('#pad') : $('#textInput');
    if (input) input.focus();
  }, 80);
}

function initNoteForm() {
  if (state.formReady) return;
  state.formReady = true;

  const swatches = $('#colorSwatches');
  swatches.innerHTML = NOTE_COLORS.map(
    (c) =>
      `<button type="button" class="swatch" role="radio" aria-checked="false" data-color="${c.id}" style="--sw:${c.hex}" title="${c.label}" aria-label="${c.label}"></button>`
  ).join('');

  const fontPicker = $('#fontPicker');
  fontPicker.innerHTML = FONTS.map(
    (f) => `<button type="button" class="font-opt ${f.cls}" role="radio" aria-checked="false" data-font="${f.id}">${f.label}</button>`
  ).join('');

  const stickerPicker = $('#stickerPicker');
  stickerPicker.innerHTML = STICKERS.map(
    (s) =>
      `<button type="button" class="sticker-opt" role="radio" aria-checked="false" data-sticker="${s}" aria-label="${s || '不贴贴纸'}">${s || '无'}</button>`
  ).join('');

  bindPicker(swatches, 'color', (value) => {
    state.draft.color = value;
  });
  bindPicker(fontPicker, 'font', (value) => {
    state.draft.font = value;
  });
  bindPicker(stickerPicker, 'sticker', (value) => {
    state.draft.sticker = value;
  });

  $$('.seg', noteDialog).forEach((seg) => {
    seg.addEventListener('click', () => setNoteMode(seg.dataset.mode));
  });

  const textInput = $('#textInput');
  textInput.addEventListener('input', updateTextCount);

  initPad();

  $$('[data-pad]', noteDialog).forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.pad;
      if (action === 'undo') undoPad();
      if (action === 'clear') resetPadInk();
    });
  });

  $('#noteForm').addEventListener('submit', submitNote);
}

function bindPicker(container, attr, onPick) {
  container.addEventListener('click', (event) => {
    const btn = event.target.closest(`[data-${attr}]`);
    if (!btn) return;
    $$(`[data-${attr}]`, container).forEach((b) => b.setAttribute('aria-checked', 'false'));
    btn.setAttribute('aria-checked', 'true');
    onPick(btn.dataset[attr]);
  });
}

function setPicker(container, attr, value) {
  $$(`[data-${attr}]`, container).forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset[attr] === value));
  });
}

function resetNoteForm() {
  state.noteMode = 'type';
  setNoteMode('type');

  const authorInput = $('#authorInput');
  authorInput.value = state.author || loadAuthor() || '';

  const textInput = $('#textInput');
  textInput.value = '';
  updateTextCount();

  const color = NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)].id;
  state.draft = { color, font: 'hand', sticker: '' };
  setPicker($('#colorSwatches'), 'color', color);
  setPicker($('#fontPicker'), 'font', 'hand');
  setPicker($('#stickerPicker'), 'sticker', '');

  resetPadInk();
  const hint = $('#noteHint');
  if (hint) hint.textContent = '便签会轻轻贴到墙上 ✨';
  const submit = $('#submitNote');
  if (submit) {
    submit.disabled = false;
    submit.textContent = '贴上去';
  }
}

function setNoteMode(mode) {
  state.noteMode = mode;
  $$('.seg', noteDialog).forEach((seg) => {
    const active = seg.dataset.mode === mode;
    seg.classList.toggle('is-active', active);
    seg.setAttribute('aria-selected', String(active));
  });
  $$('[data-panel]', noteDialog).forEach((panel) => {
    panel.hidden = panel.dataset.panel !== mode;
  });
  const hint = $('#noteHint');
  if (hint) hint.textContent = mode === 'draw' ? '手写笔迹会原样保存成一张便签 ✨' : '便签会轻轻贴到墙上 ✨';
}

function updateTextCount() {
  const textInput = $('#textInput');
  const count = $('#textCount');
  if (!textInput || !count) return;
  const length = Array.from(textInput.value).length;
  count.textContent = `${length} / 600`;
}

async function submitNote(event) {
  event.preventDefault();
  const btn = $('#submitNote');
  const author = $('#authorInput').value.trim();

  let text = '';
  let image = '';

  if (state.noteMode === 'type') {
    text = $('#textInput').value.trim();
    if (!text) {
      toast('便签还是空白的呢，写点什么吧');
      $('#textInput').focus();
      return;
    }
  } else {
    if (!padHasInk()) {
      toast('先在手写板上写点什么吧 ✎');
      $('#pad').focus();
      return;
    }
    image = exportPadImage();
  }

  const payload = {
    author,
    text,
    image,
    color: state.draft.color,
    font: state.draft.font,
    sticker: state.draft.sticker,
  };

  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = '正在贴…';

  try {
    const data = await api(`/api/spaces/${encodeURIComponent(state.id)}/notes?token=${encodeURIComponent(state.token)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    if (author) {
      saveAuthor(author);
      state.author = author;
    }

    const board = $('#board');
    if (board) {
      if (!state.space.notes.length) board.innerHTML = '';
      board.classList.remove('is-empty');
      board.insertAdjacentHTML('beforeend', noteHtml(data.note, state.role === 'owner', true));
    }
    state.space.notes.push(data.note);
    updateSpaceMeta();

    noteDialog.close();
    toast('便签贴好啦 ✨');

    const el = board && board.querySelector(`[data-note-id="${data.note.id}"]`);
    if (el) {
      setTimeout(() => el.classList.remove('is-new'), 900);
      setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
    }
  } catch (err) {
    toast(err.message || '没贴上去，再试一次吧');
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}

/* ==========================================================
   分享弹层
   ========================================================== */

function openShareDialog() {
  if (!state.space) return;
  const shareUrl = state.space.shareUrl ? absoluteUrl(state.space.shareUrl) : location.href;
  const shareInput = $('#shareLink');
  shareInput.value = shareUrl;

  const ownerBlock = $('#ownerLinkBlock');
  const ownerInput = $('#ownerLink');
  if (state.role === 'owner') {
    ownerBlock.hidden = false;
    ownerInput.value = `${location.origin}/s/${state.id}?owner=${encodeURIComponent(state.token)}`;
  } else {
    ownerBlock.hidden = true;
    ownerInput.value = '';
  }

  shareDialog.showModal();
}

async function copyValue(inputId) {
  const input = document.getElementById(inputId);
  if (!input || !input.value) return;
  const value = input.value;

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
    } else {
      throw new Error('clipboard unavailable');
    }
    toast('链接复制好啦，去邀请朋友吧 ✨');
  } catch {
    input.focus();
    input.select();
    try {
      document.execCommand('copy');
      toast('链接复制好啦');
    } catch {
      toast('复制失败，请手动选中链接复制');
    }
  }
}

/* ==========================================================
   手写画板
   ========================================================== */

function initPad() {
  if (pad.ready) return;
  pad.canvas = $('#pad');
  pad.ctx = pad.canvas.getContext('2d');
  pad.ready = true;

  const canvas = pad.canvas;
  const ctx = pad.ctx;

  const toPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  let last = null;

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    const point = toPoint(event);
    pad.current = { color: '#4b3a2e', width: 3.8, points: [point] };
    pad.strokes.push(pad.current);
    last = point;

    ctx.fillStyle = pad.current.color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, pad.current.width / 2, 0, Math.PI * 2);
    ctx.fill();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!pad.current) return;
    event.preventDefault();
    const point = toPoint(event);
    const prev = last || point;
    ctx.strokeStyle = pad.current.color;
    ctx.lineWidth = pad.current.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    pad.current.points.push(point);
    last = point;
  });

  const finish = () => {
    if (!pad.current) return;
    pad.current = null;
    last = null;
    updatePadHint();
  };

  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
}

function redrawPad() {
  if (!pad.ready) return;
  const { ctx, canvas } = pad;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  pad.strokes.forEach((stroke) => {
    const pts = stroke.points;
    if (!pts.length) return;
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, stroke.width / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  });
}

function padHasInk() {
  return pad.strokes.length > 0;
}

function undoPad() {
  if (!pad.strokes.length) return;
  pad.strokes.pop();
  pad.current = null;
  redrawPad();
  updatePadHint();
  if (!padHasInk()) toast('手写板已经空啦');
}

function resetPadInk() {
  pad.strokes = [];
  pad.current = null;
  redrawPad();
  updatePadHint();
}

function updatePadHint() {
  const hint = $('#padHint');
  if (!hint) return;
  const count = pad.strokes.length;
  hint.textContent = count ? `已经写了 ${count} 笔，点「贴上去」保存` : '笔迹会原样贴到墙上';
}

function exportPadImage() {
  const canvas = pad.canvas;
  const png = canvas.toDataURL('image/png');
  if (png.length <= 420000) return png;

  const ratio = Math.sqrt(420000 / png.length);
  const small = document.createElement('canvas');
  small.width = Math.max(240, Math.round(canvas.width * ratio));
  small.height = Math.max(150, Math.round(canvas.height * ratio));
  const ctx = small.getContext('2d');
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, small.width, small.height);
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL('image/jpeg', 0.82);
}

/* ==========================================================
   全局事件
   ========================================================== */

let globalBound = false;

function bindGlobal() {
  if (globalBound) return;
  globalBound = true;

  document.addEventListener('click', (event) => {
    const closeBtn = event.target.closest('[data-close]');
    if (closeBtn) {
      const dialog = document.getElementById(closeBtn.dataset.close);
      if (dialog && dialog.open) dialog.close();
      return;
    }

    const copyBtn = event.target.closest('[data-copy]');
    if (copyBtn) {
      copyValue(copyBtn.dataset.copy);
    }
  });

  [noteDialog, shareDialog].forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  });
}

boot();