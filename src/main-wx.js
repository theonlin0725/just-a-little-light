// 微信小游戏入口。
// 复用同一套 Game / render / geometry / 关卡数据，只替换平台能力。
// 坐标只有一份真值：viewport.js 算出的 layout。

import { plat, initWxPlatform, refreshWxEnvironment } from './platform.js';
import { Game } from './game.js';
import { draw, drawSceneOnly } from './render.js';
import { VIEW } from './levels-live.js';
import { ads } from './ads.js';
import { sfx } from './audio.js';
import { contentStamp } from './content.js';
import { installQa } from './qa-wx.js';
import { createTestAccessController, isTestAccessAllowed } from './test-access.js';
import { createShareController, parseLaunchLevel } from './share.js';
import { createFrameRunner } from './frame.js';
import { createCtxGuard } from './ctxguard.js';
import { createVisualClock } from './clock.js';
import { quality } from './quality.js';
import { computeLayout, toLogical, drawTransform, contentRectInBacking, WORLD } from './viewport.js';
import { createTouchTracker } from './input-wx.js';
import { planFrame, STEP } from './loop.js';

/* 构建时由 scripts/build-wechat.mjs 注入（直接引用，打包器才能常量折叠） */
const AD_UNIT_ID = __WX_AD_UNIT_ID__;
const AD_UNIT_IDS = __WX_AD_UNIT_IDS__;
const BUILD_ID = __WX_BUILD_ID__;
const QA = __WX_QA__;
const TEST_ACCESS = typeof __WX_TEST_ACCESS__ !== 'undefined' ? __WX_TEST_ACCESS__ : false;
const CHANNEL = typeof __WX_CHANNEL__ !== 'undefined' ? __WX_CHANNEL__ : 'release';

initWxPlatform(wx);

// 真实广告：provider 固定 wx。支持单 adUnitId 与独立 adUnitIds（hint/skin）；均为空时各激励点按 noAdPolicy 处理
ads.configure({ provider: 'wx', adUnitId: AD_UNIT_ID, adUnitIds: AD_UNIT_IDS });
if (!ads.available) {
  console.warn('[ads] 未配置广告位 ID：各激励点按 noAdPolicy 策略处理');
}

const canvas = plat.canvas;
const ctx = canvas.getContext('2d');
const guard = createCtxGuard(ctx);

const normalGame = new Game({
  saveKey: CHANNEL === 'qa' ? 'projection.save.dev.v1' : CHANNEL === 'trial' ? 'projection.save.trial.v1' : 'projection.save.v3',
});
let game = normalGame;

// 微信端默认标准画质（DPR 上限 2），失败会继续降级到 safe
quality.set('standard');

/* ---------------- 视口 ---------------- */
let layout = computeLayout(plat.env);
let transform = drawTransform(layout, canvas.width, canvas.height);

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
});

normalGame.onForward = (g) => shareController.forward(g);
normalGame.onShareReward = (g) => shareController.forward(g);
normalGame.onWinPrewarm = (g) => shareController.prewarmWin(g);

/* ---------------- 管理员测试视角（正式与镜像编译期 stub 剔除） ---------------- */
const testAccess = TEST_ACCESS
  ? createTestAccessController({
      normalGame,
      createGame: (opts) => new Game(opts),
      allowed: isTestAccessAllowed({ platform: 'wx', channel: CHANNEL, wxApi: wx }),
      onSwap: (nextGame) => {
        game = nextGame;
      },
      onToast: () => {},
    })
  : null;

/* ---------------- 热启来路提示条（游玩中不丢当前局） ---------------- */
let inviteBanner = null; // { index, until }
const INVITE_RECT = { x: 180, y: 214, w: 360, h: 58 };

function drawInviteBanner() {
  if (!inviteBanner || inviteBanner.until <= Date.now()) {
    inviteBanner = null;
    return;
  }
  const r = INVITE_RECT;
  ctx.save();
  ctx.fillStyle = 'rgba(14, 22, 36, 0.94)';
  ctx.strokeStyle = 'rgba(239, 204, 134, 0.58)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const rad = 29;
  ctx.moveTo(r.x + rad, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rad);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, rad);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y, rad);
  ctx.arcTo(r.x, r.y, r.x + r.w, r.y, rad);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F4ECE0';
  ctx.font = '600 21px sans-serif';
  ctx.fillText(`前往第 ${inviteBanner.index + 1} 关`, r.x + r.w / 2, r.y + r.h / 2 + 1);
  ctx.restore();
}

/* ---------------- 启动参数解析与去重（冷启/热启严格校验不越权） ---------------- */
let lastLaunchFp = '';
let coldConsumed = false;

function fingerprintQuery(query) {
  if (!query || typeof query !== 'object') return '';
  const lv = query.level !== undefined ? String(query.level) : '';
  const bm = query.beam !== undefined ? String(query.beam) : '';
  const adm = query.admin !== undefined ? String(query.admin) : '';
  if (!lv && !bm && !adm) return '';
  return `l=${lv}|b=${bm}|a=${adm}`;
}

function handleLaunchQuery(query, { isCold = false } = {}) {
  const fp = fingerprintQuery(query);
  if (!fp) return;
  if (!isCold && fp === lastLaunchFp) return;
  lastLaunchFp = fp;

  const targetIdx = parseLaunchLevel(query);
  // 1. 启动参数 admin=1 仅冷启且环境允许时触发
  if (isCold && testAccess && testAccess.allowed && String(query.admin || '') === '1') {
    testAccess.enter({ openLevels: targetIdx === null, levelIndex: targetIdx });
    return;
  }
  if (targetIdx === null) return;

  if (isCold) {
    game.tryEnterLevel(targetIdx);
  } else if (game.phase === 'play' && game.levelIndex !== targetIdx) {
    // 游玩中收到新分享卡片：展示 5s 可点轻条，未点不丢当前局
    inviteBanner = { index: targetIdx, until: Date.now() + 5000 };
  } else if (game.phase !== 'play') {
    game.tryEnterLevel(targetIdx);
  }
}

try {
  const bootOpts = wx.getLaunchOptionsSync ? wx.getLaunchOptionsSync() : null;
  if (bootOpts && bootOpts.scene !== 1155) {
    coldConsumed = true;
    handleLaunchQuery(bootOpts.query, { isCold: true });
  }
} catch {
  /* 低版本忽略 */
}

function refreshViewport(reason) {
  refreshWxEnvironment(wx);
  layout = computeLayout(plat.env);
  transform = drawTransform(layout, canvas.width, canvas.height);
  const wantW = Math.round(plat.env.winW * plat.env.dpr);
  const wantH = Math.round(plat.env.winH * plat.env.dpr);
  if ((canvas.width !== wantW || canvas.height !== wantH) && !refreshViewport.retried) {
    refreshViewport.retried = true;
    console.warn(`[viewport] canvas backing 未被接受：want ${wantW}x${wantH} got ${canvas.width}x${canvas.height}，下一帧重试`);
    setTimeout(() => {
      canvas.width = wantW;
      canvas.height = wantH;
      layout = computeLayout(plat.env);
      transform = drawTransform(layout, canvas.width, canvas.height);
    }, 80);
  }
  if (QA) {
    const r = contentRectInBacking(layout, canvas.width, canvas.height);
    console.log(
      `[viewport:${reason}] win=${plat.env.winW}x${plat.env.winH} dpr=${plat.env.dpr} ` +
        `safeTop=${plat.env.safeTop} safeBottom=${plat.env.safeBottom} capsuleBottom=${plat.env.capsuleBottom} ` +
        `canvas=${canvas.width}x${canvas.height} scale=${layout.scale.toFixed(4)} ` +
        `off=(${layout.offX.toFixed(1)},${layout.offY.toFixed(1)}) ` +
        `content=(${r.x.toFixed(1)},${r.y.toFixed(1)},${r.w.toFixed(1)},${r.h.toFixed(1)}) ` +
        `backingRatio=${transform.bx.toFixed(3)}/${transform.by.toFixed(3)}`
    );
  }
}

/* ---------------- 触摸 ---------------- */
const touch = createTouchTracker({
  onStart(cx, cy) {
    if (fatalInfo) {
      const p = toLogical(layout, cx, cy);
      if (p.x >= retryRect.x && p.x <= retryRect.x + retryRect.w && p.y >= retryRect.y && p.y <= retryRect.y + retryRect.h) {
        retryFromFatal();
      }
      return;
    }
    sfx.unlock();
    const p = toLogical(layout, cx, cy);
    if (inviteBanner && inviteBanner.until > Date.now()) {
      if (p.x >= INVITE_RECT.x && p.x <= INVITE_RECT.x + INVITE_RECT.w && p.y >= INVITE_RECT.y && p.y <= INVITE_RECT.y + INVITE_RECT.h) {
        const idx = inviteBanner.index;
        inviteBanner = null;
        game.tryEnterLevel(idx);
        return;
      }
    }
    if (testAccess) {
      if (testAccess.handleBadgeDown(p.x, p.y)) return;
      testAccess.tap.down(game, p.x, p.y);
    }
    game.pointerDown(p.x, p.y);
  },
  onMove(cx, cy) {
    const p = toLogical(layout, cx, cy);
    // 5 连击采样必须在早退之前
    if (testAccess) testAccess.tap.move(p.x, p.y);
    if (!game.dragging && game.mode !== 'beam') return;
    game.pointerMove(p.x, p.y);
  },
  onEnd(info) {
    if (testAccess) {
      const cancelled = !!(info && info.cancelled);
      if (!cancelled && info && info.x !== null && info.y !== null) {
        const p = toLogical(layout, info.x, info.y);
        testAccess.tap.up(game, p.x, p.y, false);
      } else {
        testAccess.tap.up(game, null, null, true);
      }
    }
    game.pointerUp();
  },
});

wx.onTouchStart((e) => touch.touchStart(e));
wx.onTouchMove((e) => touch.touchMove(e));
wx.onTouchEnd((e) => touch.touchEnd(e));
wx.onTouchCancel(() => touch.touchCancel());

/* ---------------- 生命周期（唯一注册，含 shareTrial 墙钟判定） ---------------- */
let last = Date.now();
let acc = 0;

wx.onHide(() => {
  const nowMs = Date.now();
  game.onAppHide(nowMs);
  game.setHidden(true);
  touch.reset();
  if (testAccess) testAccess.tap.reset();
  sfx.suspend();
});

wx.onShow((res) => {
  const nowMs = Date.now();
  refreshViewport('show');
  last = nowMs;
  acc = 0;
  game.setHidden(false);
  const settledShare = game.onAppShow(nowMs);
  if (game.modal !== 'ad') sfx.resume();
  // 若刚刚是 shareTrial 返回或刚完成冷启，不再重放旧 query
  if (!settledShare && res && res.query && res.scene !== 1155) {
    if (!coldConsumed) {
      coldConsumed = true;
      handleLaunchQuery(res.query, { isCold: true });
    } else {
      handleLaunchQuery(res.query, { isCold: false });
    }
  }
});

if (wx.onWindowResize) {
  wx.onWindowResize(() => refreshViewport('resize'));
}

/* ---------------- 全局异常 ---------------- */
const bootErrors = [];
function noteError(kind, msg) {
  if (bootErrors.length < 20) bootErrors.push({ kind, msg: String(msg).slice(0, 300), at: Date.now() });
}
try {
  if (wx.onError) wx.onError((e) => noteError('wx.onError', (e && (e.message || e.stack)) || e));
  if (wx.onUnhandledRejection) wx.onUnhandledRejection((e) => noteError('unhandledRejection', (e && e.reason) || e));
} catch {
  /* 低版本没有这些钩子 */
}

/* ---------------- 微信原生双菜单转发（一次性注册，带单次降级） ---------------- */
try {
  if (typeof wx.onShareAppMessage === 'function') {
    wx.onShareAppMessage(() => shareController.payload(game, 'friend'));
  }
} catch {
  /* 忽略缺失能力 */
}
try {
  if (typeof wx.onShareTimeline === 'function') {
    wx.onShareTimeline(() => shareController.payload(game, 'timeline'));
  }
} catch {
  /* 忽略缺失能力 */
}
try {
  if (typeof wx.showShareMenu === 'function') {
    let fellBack = false;
    wx.showShareMenu({
      withShareTicket: true,
      menus: ['shareAppMessage', 'shareTimeline'],
      fail() {
        if (fellBack) return;
        fellBack = true;
        try {
          wx.showShareMenu({ withShareTicket: true });
        } catch {
          /* 忽略降级失败 */
        }
      },
    });
  }
} catch {
  /* 忽略缺失能力 */
}

/* ---------------- 主循环：唯一定时器 + 帧级错误边界 ---------------- */
refreshViewport('boot');
let fatalInfo = null;
const retryRect = { x: 0, y: 0, w: 0, h: 0 };

function drawFatal() {
  const winW = VIEW.w;
  const winH = VIEW.h;
  ctx.fillStyle = '#05060a';
  ctx.fillRect(0, 0, winW, winH);
  ctx.fillStyle = 'rgba(248,244,236,0.92)';
  ctx.font = '500 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('画面出错了', winW / 2, winH / 2 - 60);
  ctx.fillStyle = 'rgba(200,212,230,0.7)';
  ctx.font = '400 22px sans-serif';
  ctx.fillText('这一关没有丢，点下面重试', winW / 2, winH / 2 - 16);
  const w = Math.min(300, winW - 80);
  retryRect.w = w;
  retryRect.h = 64;
  retryRect.x = (winW - w) / 2;
  retryRect.y = winH / 2 + 24;
  ctx.fillStyle = 'rgba(255,214,160,0.16)';
  ctx.strokeStyle = 'rgba(255,214,160,0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const r = 16;
  const { x, y } = retryRect;
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + retryRect.h - r);
  ctx.quadraticCurveTo(x + w, y + retryRect.h, x + w - r, y + retryRect.h);
  ctx.lineTo(x + r, y + retryRect.h);
  ctx.quadraticCurveTo(x, y + retryRect.h, x, y + retryRect.h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(248,244,236,0.95)';
  ctx.font = '500 24px sans-serif';
  ctx.fillText('重试本关', winW / 2, y + 42);
  ctx.textAlign = 'left';
}

const runner = createFrameRunner({
  update() {
    const now = Date.now();
    const deltaMs = now - last;
    last = now;
    clock.tick(deltaMs, game.hidden);
    const plan = planFrame(acc, deltaMs / 1000);
    acc = plan.acc;
    for (let i = 0; i < plan.steps.length; i++) game.update(plan.steps[i]);
  },
  draw() {
    guard.reset();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#05060a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(transform.a, 0, 0, transform.a, transform.e, transform.f);
    if (fatalInfo) {
      drawFatal();
      return;
    }
    draw(ctx, game, clock.time);
    drawInviteBanner();
    if (testAccess) testAccess.drawBadge(ctx, game);
  },
  onEvent(kind, info) {
    if (kind === 'error') console.error(`[draw/update] ${info.phase}: ${info.message}`, info.stack || '');
    if (kind === 'degrade') {
      if (quality.degrade()) {
        console.warn('[quality] 连续绘制失败，降级到', quality.tier.name);
        refreshViewport('degrade');
      }
    }
    if (kind === 'fatal') {
      fatalInfo = info;
      console.error('[fatal] 连续渲染失败，已停在这里等用户重试', info);
    }
  },
});

function retryFromFatal() {
  fatalInfo = null;
  guard.reset();
  game.restart();
  runner.retry();
}

runner.start();

/* ---------------- 内部 QA 口（仅 wechat-dev 包含） ---------------- */
if (QA) {
  installQa({
    getGame: () => game,
    testAccess,
    shareController,
    buildId: BUILD_ID,
    adUnitId: ads.available ? (AD_UNIT_ID || 'multi') : '',
    ads,
    layout: () => ({
      scale: layout.scale,
      offX: layout.offX,
      offY: layout.offY,
      content: contentRectInBacking(layout, canvas.width, canvas.height),
      win: { w: plat.env.winW, h: plat.env.winH },
      dpr: plat.env.dpr,
      safeTop: plat.env.safeTop,
      safeBottom: plat.env.safeBottom,
      capsuleBottom: plat.env.capsuleBottom,
      canvas: { w: canvas.width, h: canvas.height },
      backingRatio: { x: transform.bx, y: transform.by },
      step: STEP,
    }),
    extra: {
      refresh: () => refreshViewport('qa'),
      diag: () => ({
        build: BUILD_ID,
        channel: CHANNEL,
        quality: quality.tier.name,
        fatal: runner.fatal,
        consecutive: runner.consecutive,
        lastError: runner.lastError,
        errors: runner.errors,
        bootErrors,
        step: STEP,
      }),
      retry: () => retryFromFatal(),
      setQuality: (name) => {
        const ok = quality.set(name);
        if (ok) refreshViewport('quality');
        return { ok, tier: quality.tier.name, dpr: plat.dpr };
      },
      quality: () => quality.tier.name,
    },
  });
}

console.log(`[boot] ${contentStamp()} build=${BUILD_ID} channel=${CHANNEL} platform=${plat.kind} world=${WORLD.w}x${WORLD.h}`);
