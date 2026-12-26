// 原生转发、朋友圈参数、5:4 纯净封面图生成与严格来路参数解析。
// 跨端共用：不直接静态依赖 render.js，避免与 Game / render 形成环依赖。

import { plat } from './platform.js';
import { LEVELS } from './levels-live.js';

const COVER_W = 500;
const COVER_H = 400;
const BOARD_RECT = { x: 18, y: 24, w: 294, h: 352 };
const TEXT_X = 330;
const TEXT_W = 154;

const FONT_UI =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';
const FONT_TITLE = '"Songti SC", "STSong", "Noto Serif SC", "SimSun", serif';

/**
 * 严格解析启动参数中的目标关卡索引（0-based）。
 * - level 优先：仅接受纯十进制整数 1..60
 * - 旧参数 beam：仅接受纯十进制整数 0..40，映射到 20..60（索引 19..59）
 * - 非法、NaN、小数、越界一律返回 null，绝不越权或跳到默认关
 */
export function parseLaunchLevel(query) {
  if (!query || typeof query !== 'object') return null;
  if (query.level !== undefined && query.level !== null && query.level !== '') {
    const raw = String(query.level).trim();
    if (!/^\d+$/.test(raw)) return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > LEVELS.length) return null;
    return n - 1;
  }
  if (query.beam !== undefined && query.beam !== null && query.beam !== '') {
    const raw = String(query.beam).trim();
    if (raw === 'menu') return null;
    if (!/^\d+$/.test(raw)) return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0 || n > 40) return null;
    const idx = 19 + n;
    return idx >= 0 && idx < LEVELS.length ? idx : null;
  }
  return null;
}

/** 构造安全的白名单转发参数（永不含 admin / qa / win / 答案 / 存档） */
export function buildSharePayload(game, channel = 'friend', imageUrl = '') {
  let title = '就差一点光 · 你能让水晶一起亮吗？';
  let query = 'from=menu';

  if (game && game.phase === 'win' && game.result) {
    const no = game.result.levelNo;
    const name = game.result.levelName || '';
    title = `我刚刚点亮了第 ${no} 关《${name}》，你也来试试！`;
    query = `level=${no}`;
  } else if (
    game &&
    game.phase !== 'title' &&
    game.phase !== 'levels' &&
    game.level &&
    Number.isInteger(game.level.id)
  ) {
    const no = game.level.id;
    const name = game.level.name || '';
    title = `第 ${no} 关《${name}》，你能点亮所有水晶吗？`;
    query = `level=${no}`;
  }

  const out = { title, query };
  if (imageUrl) {
    out.imageUrl = imageUrl;
    if (channel === 'timeline') out.imagePreviewUrl = imageUrl;
  }
  return out;
}

function wrapLines(ctx, text, maxW, maxLines = 2) {
  const chars = [...String(text || '')];
  const lines = [];
  let cur = '';
  for (const ch of chars) {
    const next = cur + ch;
    if (cur && ctx.measureText(next).width > maxW) {
      lines.push(cur);
      if (lines.length >= maxLines) return lines;
      cur = ch;
    } else {
      cur = next;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function computeClassicBounds(g) {
  const box = (g.level && g.level.fitBox) || { x0: 40, y0: 210, x1: 680, y1: 1090 };
  const L = g.sceneLayout;
  const dir = g.sceneDir || 'cw';
  if (!L) return { x: box.x0, y: box.y0, w: Math.max(100, box.x1 - box.x0), h: Math.max(100, box.y1 - box.y0) };
  // 简化映射：fitBox 四角在 sceneMatrix 下取包围盒，并外扩 16px 边距
  const M = L;
  void M;
  // 若提供了 sceneToScreen 所需参数则按真实矩阵算
  if (typeof L.cx === 'number' && typeof L.sx === 'number') {
    const pad = 16;
    const pts = [
      { x: box.x0, y: box.y0 },
      { x: box.x1, y: box.y0 },
      { x: box.x1, y: box.y1 },
      { x: box.x0, y: box.y1 },
    ];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      const rx = dir === 'ccw' ? p.y - L.cy : -(p.y - L.cy);
      const ry = dir === 'ccw' ? -(p.x - L.cx) : p.x - L.cx;
      const sx = L.tx + rx * L.sx;
      const sy = L.ty + ry * L.sy;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
    return {
      x: minX - pad,
      y: minY - pad,
      w: Math.max(120, maxX - minX + pad * 2),
      h: Math.max(120, maxY - minY + pad * 2),
    };
  }
  return { x: 24, y: 196, w: 672, h: 910 };
}

function drawCoverCanvas(coverCtx, g, drawSceneOnly, time, previewGame) {
  const ctx = coverCtx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, COVER_W, COVER_H);

  // 深蓝月影渐变底
  const bg = ctx.createLinearGradient(0, 0, COVER_W, COVER_H);
  bg.addColorStop(0, '#0c1526');
  bg.addColorStop(0.55, '#070b14');
  bg.addColorStop(1, '#04060b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, COVER_W, COVER_H);

  // 左侧棋盘容器底色与 1px 细框
  ctx.save();
  ctx.fillStyle = 'rgba(10, 16, 28, 0.72)';
  ctx.fillRect(BOARD_RECT.x, BOARD_RECT.y, BOARD_RECT.w, BOARD_RECT.h);
  ctx.strokeStyle = 'rgba(232, 205, 155, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(BOARD_RECT.x + 0.5, BOARD_RECT.y + 0.5, BOARD_RECT.w - 1, BOARD_RECT.h - 1);
  ctx.restore();

  const hasLiveLevel =
    g && g.phase !== 'title' && g.phase !== 'levels' && g.level && Number.isInteger(g.level.id);
  const sceneGame = hasLiveLevel ? g : previewGame;

  if (sceneGame && typeof drawSceneOnly === 'function') {
    const srcRect =
      sceneGame.mode === 'beam'
        ? { x: 18, y: 196, w: 684, h: 910 }
        : computeClassicBounds(sceneGame);
    const s = Math.min(BOARD_RECT.w / srcRect.w, BOARD_RECT.h / srcRect.h);
    const ox = BOARD_RECT.x + (BOARD_RECT.w - srcRect.w * s) / 2 - srcRect.x * s;
    const oy = BOARD_RECT.y + (BOARD_RECT.h - srcRect.h * s) / 2 - srcRect.y * s;

    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(BOARD_RECT.x, BOARD_RECT.y, BOARD_RECT.w, BOARD_RECT.h);
      ctx.clip();
      ctx.setTransform(s, 0, 0, s, ox, oy);
      drawSceneOnly(ctx, sceneGame, time, { clean: true });
    } finally {
      ctx.restore();
    }
  }

  // 右侧标题栏
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  ctx.fillStyle = '#F4ECE0';
  ctx.font = `600 22px ${FONT_TITLE}`;
  ctx.fillText('就差一点光', TEXT_X, 96);

  ctx.fillStyle = '#EFCC86';
  ctx.fillRect(TEXT_X, 134, 42, 1.5);

  if (hasLiveLevel) {
    const no = g.phase === 'win' && g.result ? g.result.levelNo : g.level.id;
    const name = g.phase === 'win' && g.result ? g.result.levelName : g.level.name;
    ctx.fillStyle = 'rgba(239, 204, 134, 0.85)';
    ctx.font = `500 18px ${FONT_UI}`;
    ctx.fillText(`第 ${no} 关`, TEXT_X, 166);

    ctx.fillStyle = '#F4ECE0';
    ctx.font = `600 22px ${FONT_TITLE}`;
    const lines = wrapLines(ctx, name, TEXT_W, 2);
    lines.forEach((line, i) => ctx.fillText(line, TEXT_X, 204 + i * 32));
  } else {
    ctx.fillStyle = 'rgba(158, 176, 199, 0.85)';
    ctx.font = `400 15px ${FONT_UI}`;
    ctx.fillText('光影与折反之旅', TEXT_X, 166);
  }
  ctx.restore();
}

/**
 * 共享控制器：一次构造，主动转发箭头 / 右上胶囊好友 / 朋友圈统一走这里。
 */
export function createShareController({ drawSceneOnly, onToast, getTime, getPreviewGame, getWebUrl } = {}) {
  let coverCanvas = null;
  let coverCtx = null;
  let coverFailed = false;
  let cacheKey = '';
  let cachedPath = '';

  function ensureCover() {
    if (coverFailed) return null;
    if (coverCanvas && coverCtx) return { canvas: coverCanvas, ctx: coverCtx };
    try {
      const c = plat.createCanvas(COVER_W, COVER_H);
      const ctx = c && c.getContext ? c.getContext('2d') : null;
      if (!c || !ctx) {
        coverFailed = true;
        return null;
      }
      coverCanvas = c;
      coverCtx = ctx;
      return { canvas: c, ctx };
    } catch {
      coverFailed = true;
      return null;
    }
  }

  function makeCacheKey(game) {
    if (!game) return 'empty';
    const id = game.result ? game.result.levelNo : (game.level && game.level.id) || 0;
    const runId = game.runId || 0;
    const ver = game.mode === 'beam' && game.beam ? Math.round((game.beam.t || 0) * 10) : Math.round((game.sceneT || 0) * 10);
    return `${runId}|${id}|${game.phase}|${ver}`;
  }

  function renderCover(game, { force = false } = {}) {
    if (plat.kind !== 'wx') return '';
    const pair = ensureCover();
    if (!pair) return '';
    if (typeof pair.canvas.toTempFilePathSync !== 'function') return '';

    const key = makeCacheKey(game);
    if (!force && game && game.phase === 'win' && cacheKey === key && cachedPath) {
      return cachedPath;
    }

    try {
      const preview = !game || game.phase === 'title' || game.phase === 'levels'
        ? (typeof getPreviewGame === 'function' ? getPreviewGame() : null)
        : null;
      const t = typeof getTime === 'function' ? getTime() : (game && game.t) || 0;
      drawCoverCanvas(pair.ctx, game, drawSceneOnly, t, preview);
      const res = pair.canvas.toTempFilePathSync({
        x: 0,
        y: 0,
        width: COVER_W,
        height: COVER_H,
        destWidth: COVER_W,
        destHeight: COVER_H,
        fileType: 'png',
      });
      const filePath = typeof res === 'string' ? res : (res && res.tempFilePath) || '';
      if (!filePath) return '';
      if (game && game.phase === 'win') {
        cacheKey = key;
        cachedPath = filePath;
      }
      return filePath;
    } catch {
      cacheKey = '';
      cachedPath = '';
      return '';
    }
  }

  function invalidate() {
    cacheKey = '';
    cachedPath = '';
  }

  function payload(game, channel = 'friend') {
    const img = renderCover(game);
    return buildSharePayload(game, channel, img);
  }

  function prewarmWin(game) {
    if (game && game.phase === 'win') renderCover(game);
  }

  function forward(game) {
    if (plat.kind === 'wx') {
      const data = payload(game, 'friend');
      const res = plat.shareAppMessage(data);
      if (!res || !res.ok) {
        if (onToast) onToast('暂时无法转发');
      }
      return res;
    }

    // 浏览器端：优先 Web Share API，取消静默；不支持则复制白名单 URL
    const data = buildSharePayload(game, 'friend', '');
    const levelNo =
      game && game.phase === 'win' && game.result
        ? game.result.levelNo
        : game && game.phase !== 'title' && game.phase !== 'levels' && game.level && Number.isInteger(game.level.id)
          ? game.level.id
          : null;
    const url = typeof getWebUrl === 'function' ? getWebUrl(levelNo) : '';

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const shareData = url ? { title: data.title, url } : { title: data.title };
      navigator.share(shareData).catch((e) => {
        if (e && e.name === 'AbortError') return;
        if (onToast) onToast('暂时无法分享');
      });
      return { ok: true };
    }

    if (url && typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(url).then(
        () => { if (onToast) onToast('已复制关卡链接'); },
        () => { if (onToast) onToast('请手动复制当前链接分享'); }
      );
      return { ok: true };
    }

    if (onToast) onToast(url ? '已准备好分享链接' : '请在微信中转发给朋友');
    return { ok: false, reason: 'no_web_share' };
  }

  return {
    payload,
    forward,
    prewarmWin,
    invalidate,
    renderCover,
    _drawCoverCanvas: drawCoverCanvas,
  };
}

/**
 * Web 端激励转发结算（纯函数可单测，不直接触碰 window/document/localStorage）。
 * 严格遵循：
 *  - 仅当 navigator.share Promise 真实 resolve，或 clipboard.writeText Promise 真实 resolve 时发奖；
 *  - AbortError 取消不发奖并温和提示「请转发给好友后返回领取」；
 *  - NotAllowedError / 其他异常 / clipboard 拒绝或缺失一律不发奖并提示「暂时无法转发，请重试」；
 *  - 全程携带精确 token，绝不误取消或误结算其他单据。
 */
export function handleWebShareReward(g, pending, { title, url, nav } = {}) {
  if (!g || !pending || typeof pending.token !== 'number') return { ok: false };
  const token = pending.token;
  const n = nav !== undefined ? nav : (typeof navigator !== 'undefined' ? navigator : null);

  if (n && typeof n.share === 'function') {
    try {
      Promise.resolve(n.share({ title, url })).then(
        () => g.completePendingReward(token, 'shareTrial'),
        (e) => {
          if (e && e.name === 'AbortError') {
            g.cancelPendingReward(token, '请转发给好友后返回领取');
          } else {
            g.cancelPendingReward(token, '暂时无法转发，请重试');
          }
        }
      );
      return { ok: true, channel: 'web-share' };
    } catch (e) {
      if (e && e.name === 'AbortError') {
        g.cancelPendingReward(token, '请转发给好友后返回领取');
      } else {
        g.cancelPendingReward(token, '暂时无法转发，请重试');
      }
      return { ok: true, channel: 'web-share-sync-error' };
    }
  }

  if (n && n.clipboard && typeof n.clipboard.writeText === 'function') {
    try {
      Promise.resolve(n.clipboard.writeText(url)).then(
        () => {
          const doneMsg = pending.action === 'unlockSkin'
            ? '已复制分享链接，已解锁皮肤'
            : '已复制分享链接，已解锁提示';
          g.completePendingReward(token, 'shareTrial', doneMsg);
        },
        () => g.cancelPendingReward(token, '暂时无法转发，请重试')
      );
      return { ok: true, channel: 'clipboard' };
    } catch {
      g.cancelPendingReward(token, '暂时无法转发，请重试');
      return { ok: true, channel: 'clipboard-sync-error' };
    }
  }

  g.cancelPendingReward(token, '暂时无法转发，请重试');
  return { ok: true, channel: 'unavailable' };
}
