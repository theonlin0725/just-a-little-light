// 入口：画布尺寸、输入、主循环。游戏逻辑全在 game.js，绘制全在 render.js。
import { Game } from './game.js';
import { draw, drawSceneOnly } from './render.js';
import { VIEW, LEVELS } from './levels-live.js';
import { computeLayout, toLogical as toLogicalIn, drawTransform } from './viewport.js';
import { planFrame } from './loop.js';
import { createVisualClock } from './clock.js';
import { skinById } from './skins.js';
import { createShareController, parseLaunchLevel, handleWebShareReward } from './share.js';
import { createTestAccessController, isTestAccessAllowed } from './test-access.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d', { alpha: false });

const q = new URLSearchParams(location.search);
const isLocal = isTestAccessAllowed({ platform: 'web', hostname: location.hostname });

const normalGame = new Game();
let game = normalGame;

const clock = createVisualClock();
let previewGame = null;
function getPreviewGame() {
  if (!previewGame) {
    previewGame = new Game({ loadSave: () => null, commitSave: () => {}, isTest: true });
    previewGame.startLevel(0);
  }
  return previewGame;
}

const shareController = createShareController({
  drawSceneOnly,
  getTime: () => clock.time,
  getPreviewGame,
  onToast: (msg) => game.toast(msg),
  getWebUrl: (levelNo) => {
    const base = `${location.origin}${location.pathname}`;
    return levelNo ? `${base}?level=${levelNo}` : base;
  },
});

normalGame.onForward = (g) => shareController.forward(g);
normalGame.onShareReward = (g, pending) => {
  const data = shareController.payload(g, 'friend');
  const levelNo =
    g && g.phase === 'win' && g.result
      ? g.result.levelNo
      : g && g.phase !== 'title' && g.phase !== 'levels' && g.level && Number.isInteger(g.level.id)
        ? g.level.id
        : null;
  const base = `${location.origin}${location.pathname}`;
  const url = levelNo ? `${base}?level=${levelNo}` : base;
  return handleWebShareReward(g, pending, { title: data.title, url });
};
normalGame.onWinPrewarm = (g) => shareController.prewarmWin(g);

document.addEventListener('visibilitychange', () => {
  const nowMs = Date.now();
  if (document.hidden) {
    game.onAppHide(nowMs);
    game.setHidden(true);
  } else {
    game.setHidden(false);
    game.onAppShow(nowMs);
  }
});

const testAccess = isLocal
  ? createTestAccessController({
      normalGame,
      createGame: (opts) => new Game(opts),
      allowed: true,
      onSwap: (nextGame) => {
        game = nextGame;
      },
      onToast: () => {},
    })
  : null;

let scale = 1;
let offX = 0;
let offY = 0;
let dpr = 1;
let layout = null;
let view = null;

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  layout = computeLayout({ winW: w, winH: h, pad: 0 });
  scale = layout.scale;
  offX = layout.offX;
  offY = layout.offY;
  view = drawTransform(layout, canvas.width, canvas.height);
}

function toLogical(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  return toLogicalIn(layout, clientX - r.left, clientY - r.top);
}

/* ---------------- 输入 ---------------- */

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  try {
    canvas.setPointerCapture?.(e.pointerId);
  } catch {
    /* 合成事件没有真实 pointerId，忽略 */
  }
  const p = toLogical(e.clientX, e.clientY);
  if (testAccess) {
    if (testAccess.handleBadgeDown(p.x, p.y)) return;
    testAccess.tap.down(game, p.x, p.y);
  }
  game.pointerDown(p.x, p.y);
});

canvas.addEventListener('pointermove', (e) => {
  const p = toLogical(e.clientX, e.clientY);
  // 5 连击采样必须在早退之前
  if (testAccess) testAccess.tap.move(p.x, p.y);
  if (e.pointerType === 'mouse') {
    if (game.phase === 'win' && !game.modal && game.hitShare(p.x, p.y)) game.hoverBtn = 'share';
    else game.hoverBtn = game.buttonAt(p.x, p.y);
  }
  if (!game.dragging && game.mode !== 'beam') return;
  e.preventDefault();
  game.pointerMove(p.x, p.y);
});

canvas.addEventListener('pointerleave', () => {
  game.hoverBtn = null;
  if (testAccess) testAccess.tap.reset();
});

const endDrag = (e) => {
  if (testAccess && e) {
    const p = toLogical(e.clientX, e.clientY);
    testAccess.tap.up(game, p.x, p.y, e.type === 'pointercancel');
  }
  game.pointerUp();
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 4 : 16;
  if (e.key === 'ArrowUp') game.nudge(0, -step);
  else if (e.key === 'ArrowDown') game.nudge(0, step);
  else if (e.key === 'ArrowLeft') game.nudge(-step, 0);
  else if (e.key === 'ArrowRight') game.nudge(step, 0);
  else if (e.key === 'r' || e.key === 'R') game.activate('restart');
  else if (e.key === 'h' || e.key === 'H') game.activate('hint');
  else if (e.key === 'Enter' && game.phase === 'win') game.next();
  else return;
  e.preventDefault();
});

/* ---------------- 主循环 ---------------- */

let last = performance.now();
let acc = 0;

function frame(now) {
  const deltaMs = now - last;
  last = now;
  const delta = deltaMs / 1000;
  clock.tick(deltaMs, document.hidden);
  const plan = planFrame(acc, delta);
  acc = plan.acc;
  for (let i = 0; i < plan.steps.length; i++) game.update(plan.steps[i]);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#05060a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(view.a, 0, 0, view.a, view.e, view.f);
  try {
    draw(ctx, game, clock.time);
    if (testAccess) testAccess.drawBadge(ctx, game);
  } catch (e) {
    if (!frame.__failed) {
      frame.__failed = true;
      console.error('[draw] 渲染异常：', (e && e.stack) || e);
    }
  }

  requestAnimationFrame(frame);
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);
document.addEventListener('visibilitychange', () => {
  last = performance.now();
  if (document.hidden && testAccess) testAccess.tap.reset();
});

resize();
requestAnimationFrame(frame);

/* ---------------- 启动参数：严格白名单 + 本机调试限制 ---------------- */
const queryObj = Object.fromEntries(q.entries());
const launchIdx = parseLaunchLevel(queryObj);

// 1. 允许 admin=1（仅本机开发服务器），先解析身份再消费关号
if (isLocal && testAccess && q.get('admin') === '1') {
  testAccess.enter({ openLevels: launchIdx === null, levelIndex: launchIdx });
} else if (launchIdx !== null) {
  // 本机 QA 或直接 debug 参数可直接进关；非本机严格走解锁校验
  if (isLocal && (q.has('qa') || q.has('win') || q.has('nofade') || q.has('sim') || q.has('modal'))) {
    game.startLevel(launchIdx, { resetTime: true });
  } else {
    game.tryEnterLevel(launchIdx);
  }
}

// 2. 调试参数仅在本机开发服务器生效（且已移除旧 modal=share）
if (isLocal) {
  if (q.has('light')) {
    const [x, y] = q.get('light').split(',').map(Number);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      for (const L of game.lights) {
        L.pos = { x, y };
        L.target = { x, y };
      }
    }
  }
  if (q.has('nofade')) game.fade = 0;
  if (q.has('win')) {
    game.levelTime = Number(q.get('win')) || 37.4;
    game.distance = 412.7;
    game.crystals.forEach((c) => {
      c.lit = true;
      c.glow = 1;
    });
    game.win(false);
    game.winAt = -100;
  }
  if (q.has('sim')) {
    const secs = Number(q.get('sim')) || 0;
    for (let i = 0; i < secs * 60; i++) game.update(1 / 60);
  }
  if (q.has('modal')) {
    const m = q.get('modal');
    if (m === 'ad') game.startAd(() => {});
    else if (m === 'hint' || m === 'skins') game.modal = m;
  }
  if (q.has('phase')) {
    if (q.get('phase') === 'levels') game.openLevels();
    else game.phase = q.get('phase');
  }
  if (q.has('remove')) game.enterRemoveMode();
  if (q.has('hover')) game.hoverBtn = q.get('hover');
  if (q.has('skin')) {
    game.save.skins.equipped = q.get('skin');
    game.skin = skinById(q.get('skin'));
  }
  if (q.has('active')) game.active = Number(q.get('active')) || 0;

  if (q.has('qa') || q.has('selftest')) {
    Object.defineProperty(window, '__game', { configurable: true, get: () => game });
    window.__testAccess = testAccess;
    window.__toScreen = (x, y) => ({ x: offX + x * scale, y: offY + y * scale });
    window.__toLogical = (x, y) => toLogical(x, y);
    window.__viewport = () => ({ scale, offX, offY, dpr });
  }
}

/* ---------------- 无障碍：五个底栏按钮 + win 专属转发按钮 ---------------- */
const bind = (id, fn) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', fn);
};
bind('btn-levels', () => game.activate('levels'));
bind('btn-restart', () => game.activate('restart'));
bind('btn-hint', () => game.activate('hint'));
bind('btn-skins', () => game.activate('skin'));
bind('btn-home', () => game.activate('home'));
bind('btn-forward', () => {
  if (game.phase === 'win') game.openShare();
});

function syncA11y() {
  const el = document.getElementById('a11y-status');
  const fwd = document.getElementById('btn-forward');
  if (fwd) fwd.hidden = game.phase !== 'win' || !!game.modal;
  if (!el) return;
  el.textContent =
    game.modal === 'skins'
      ? `光源皮肤面板，当前装备 ${game.skin.name}`
      : game.phase === 'levels'
        ? '选关界面'
        : game.phase === 'win' && game.result
          ? `已点亮第 ${game.result.levelNo} 关 ${game.result.levelName}`
          : game.phase === 'play'
            ? `第 ${game.levelIndex + 1} 关 ${game.level.name}`
            : '首页';
}
setInterval(syncA11y, 400);

/* ---------------- 浏览器端自测（仅本机 ?selftest=1） ---------------- */
function runSelfTest() {
  const out = [];
  const ok = (cond, msg) => out.push(`${cond ? 'PASS' : 'FAIL'} ${msg}`);
  const toScreen = (lx, ly) => ({ x: offX + lx * scale, y: offY + ly * scale });
  const tap = (lx, ly, pointerType = 'touch') => {
    const s = toScreen(lx, ly);
    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      clientX: s.x, clientY: s.y, pointerType, bubbles: true, cancelable: true, pointerId: 7,
    }));
  };
  const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const bar = (id) => game.bottomBar.find((b) => b.id === id);
  const tapBtn = (id, type) => tap(bar(id).cx, bar(id).cy, type);

  game.startLevel(0, { resetTime: true });
  const ids = game.bottomBar.map((b) => b.id).join(',');
  ok(ids === 'levels,restart,hint,skin,home', `底栏顺序 ${ids}`);
  ok(LEVELS.length === 60, `主线总关数 ${LEVELS.length}`);
  tapBtn('levels', 'touch');
  ok(game.phase === 'levels', '触摸点"选关"进入选关界面');
  const c0 = center(game.levelCell(0));
  tap(c0.x, c0.y, 'touch');
  ok(game.phase === 'play' && game.levelIndex === 0, '选关里点关卡可以进入');
  tapBtn('hint');
  ok(game.modal === 'hint', '点"提示"打开提示面板');
  tap(center(game.ui.close).x, center(game.ui.close).y);
  ok(game.modal === null, '关闭提示面板');
  tapBtn('home');
  ok(game.phase === 'title', '点"首页"返回首页');

  const pass = out.filter((l) => l.startsWith('PASS')).length;
  const el = document.createElement('div');
  el.id = 'selftest';
  el.textContent = `SELFTEST ${pass}/${out.length}\n${out.join('\n')}`;
  el.style.cssText = 'position:fixed;left:0;top:0;z-index:99;font:12px monospace;color:#0f0;background:#000;padding:4px;white-space:pre;';
  document.body.appendChild(el);
  document.title = `SELFTEST ${pass}/${out.length}`;
  return out;
}

if (isLocal && q.has('selftest')) {
  window.__selftest = runSelfTest();
}
