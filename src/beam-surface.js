// V2 光学 Demo 的共享表面与视觉原语：
//   1. 全屏 Cover 背景铺底（A 月夜空气光 / B 离屏星盘底纹 / C 暖烛萤火）
//   2. C 方案离屏暗青石板台面（内凹边缘阴影 + 4 颗黄铜角钉）
//   3. 矢量解剖幽灵手（替代扳手拼接手）与五角星矢量勋章
//   4. 1:6 实时几何关卡缩略图与通关快照绘制（memoize 初态光路，零每帧重算）
//
// 兼容约束：纯 Canvas 2D，禁用 Path2D / ctx.filter / ctx.roundRect / DOM，叠加走 addMode()。

import { VIEW } from './levels-live.js';
import { COLOR, elementRadius, prismShape, toMask, traceScene } from './optics.js';
import { plat } from './platform.js';
import { quality } from './quality.js';
import { FONT_UI, getTheme, themeColorCss } from './beam-themes.js';

const W = VIEW.w;
const H = VIEW.h;
export const addMode = () => (plat.kind === 'wx' ? 'source-over' : 'lighter');

/* ---------------- 基础几何绘制原语（严禁使用原生 ctx.roundRect） ---------------- */

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function cutCornerRect(ctx, x, y, w, h, cut = 14) {
  const c = Math.max(0, Math.min(cut, w / 3, h / 3));
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.closePath();
}

export function polyPath(ctx, poly) {
  if (!poly || poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
  ctx.closePath();
}

export function drawStar(ctx, cx, cy, rOuter, rInner, fill, stroke = null, lineWidth = 1.2) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? rOuter : rInner;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawText(ctx, str, x, y, size, color, align = 'center', weight = 500, font = FONT_UI) {
  const safeSize = Math.max(20, size);
  ctx.save();
  ctx.font = `${weight} ${safeSize}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
  ctx.restore();
}

export function fitText(
  ctx,
  str,
  x,
  y,
  size,
  maxWidth,
  color,
  align = 'center',
  weight = 600,
  font = FONT_UI,
  minSize = 20
) {
  let s = Math.max(minSize, size);
  ctx.save();
  ctx.font = `${weight} ${s}px ${font}`;
  while (maxWidth > 0 && ctx.measureText(str).width > maxWidth && s > minSize) {
    s = Math.max(minSize, s - 1);
    ctx.font = `${weight} ${s}px ${font}`;
  }
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
  ctx.restore();
  return s;
}

/* ---------------- 确定性微粒与离屏缓存（带失败回退保护） ---------------- */

const DUST_A = Array.from({ length: 64 }, (_, i) => ({
  x: ((i * 173.1 + 41) % (W - 60)) + 30,
  y: (i * 297.7 + 80) % H,
  ax: 8 + (i % 7) * 3.5,
  ay: 10 + ((i * 3) % 9) * 3.2,
  s: 0.08 + (i % 5) * 0.04,
  p: i * 0.85,
  r: 0.9 + (i % 4) * 0.45,
}));

const FIREFLIES_C = Array.from({ length: 16 }, (_, i) => ({
  x: ((i * 197.3 + 50) % (W - 80)) + 40,
  y: ((i * 263.9 + 110) % (H - 120)) + 60,
  ax: 10 + (i % 5) * 4,
  ay: 12 + (i % 4) * 5,
  s: 0.14 + (i % 3) * 0.05,
  p: i * 1.15,
  r: 1.6 + (i % 3) * 0.6,
}));

const STARS_B = Array.from({ length: 56 }, (_, i) => ({
  x: (i * 137.5 + 19) % W,
  y: (i * 251.3 + 31) % H,
  r: i % 9 === 0 ? 1.8 : 1.0 + (i % 3) * 0.25,
  phase: i * 0.73,
}));

let noiseState = 0; // 0=未试 1=可用 2=停用
let noisePattern = null;
function ensureNoisePattern(ctx) {
  if (noiseState === 1) return noisePattern;
  if (noiseState === 2) return null;
  noiseState = 2;
  try {
    const c = plat.createCanvas(128, 128);
    const g = c.getContext('2d');
    const img = g.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 120 + ((i * 13) % 135);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const p = ctx.createPattern ? ctx.createPattern(c, 'repeat') : null;
    if (!p) return null;
    noisePattern = p;
    noiseState = 1;
    return p;
  } catch {
    return null;
  }
}

let astrolabeState = 0;
let astrolabeCanvas = null;
function drawAstrolabeVector(g) {
  const cx = W / 2;
  const cy = 650;
  g.save();
  g.strokeStyle = 'rgba(74, 200, 217, 0.065)';
  g.lineWidth = 1;

  // 极淡坐标细网格
  for (let gx = 40; gx < W; gx += 80) {
    g.beginPath();
    g.moveTo(gx, 0);
    g.lineTo(gx, H);
    g.stroke();
  }
  for (let gy = 80; gy < H; gy += 80) {
    g.beginPath();
    g.moveTo(0, gy);
    g.lineTo(W, gy);
    g.stroke();
  }

  // 同心度数环与放射刻度
  const radii = [140, 240, 340, 440];
  for (let idx = 0; idx < radii.length; idx++) {
    const rad = radii[idx];
    g.beginPath();
    g.arc(cx, cy, rad, 0, Math.PI * 2);
    g.strokeStyle = idx % 2 === 0 ? 'rgba(143, 245, 223, 0.075)' : 'rgba(74, 200, 217, 0.05)';
    g.lineWidth = idx === 1 ? 1.4 : 1;
    g.stroke();
  }

  for (let deg = 0; deg < 360; deg += 5) {
    const a = (deg * Math.PI) / 180;
    const major = deg % 30 === 0;
    const r0 = major ? 326 : 334;
    const r1 = 340;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    g.strokeStyle = major ? 'rgba(143, 245, 223, 0.11)' : 'rgba(74, 200, 217, 0.05)';
    g.stroke();
  }

  // 十字准星与对角星轨线
  g.strokeStyle = 'rgba(74, 200, 217, 0.055)';
  g.beginPath();
  g.moveTo(cx - 460, cy);
  g.lineTo(cx + 460, cy);
  g.moveTo(cx, cy - 480);
  g.lineTo(cx, cy + 480);
  g.stroke();
  g.restore();
}

function ensureAstrolabeCanvas() {
  if (astrolabeState === 1) return astrolabeCanvas;
  if (astrolabeState === 2) return null;
  astrolabeState = 2;
  try {
    const c = plat.createCanvas(W, H);
    const g = c.getContext('2d');
    if (!g) return null;
    drawAstrolabeVector(g);
    astrolabeCanvas = c;
    astrolabeState = 1;
    return c;
  } catch {
    return null;
  }
}

let slateState = 0;
let slateCanvas = null;
let slateDim = '';

function drawSlateVector(g, x, y, w, h) {
  // 外层微阴影底托
  g.save();
  roundRect(g, x + 2, y + 6, w, h, 26);
  g.fillStyle = 'rgba(4, 8, 14, 0.62)';
  g.fill();

  // 石板主体（#13202E）
  roundRect(g, x, y, w, h, 26);
  const bg = g.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, '#162535');
  bg.addColorStop(0.55, '#13202E');
  bg.addColorStop(1, '#0F1A26');
  g.fillStyle = bg;
  g.fill();

  // 极低对比度石板砖格（明度差 ~2%，glyph-garden 秩序）
  g.save();
  roundRect(g, x + 4, y + 4, w - 8, h - 8, 22);
  g.clip();
  const cell = 76;
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 2 === 0) {
        g.fillStyle = 'rgba(255, 255, 255, 0.016)';
        g.fillRect(x + c * cell, y + r * cell, cell - 1, cell - 1);
      }
    }
  }
  // 内凹边缘暗影（#080F17）
  roundRect(g, x + 1, y + 1, w - 2, h - 2, 25);
  g.strokeStyle = 'rgba(8, 15, 23, 0.85)';
  g.lineWidth = 4;
  g.stroke();
  g.restore();

  // 外缘微妙玻璃冷棱与铜边
  roundRect(g, x, y, w, h, 26);
  g.strokeStyle = 'rgba(212, 180, 124, 0.24)';
  g.lineWidth = 1.4;
  g.stroke();

  // 四角黄铜角钉（#D4B47C）
  const inset = 22;
  const corners = [
    [x + inset, y + inset],
    [x + w - inset, y + inset],
    [x + inset, y + h - inset],
    [x + w - inset, y + h - inset],
  ];
  for (const [rx, ry] of corners) {
    g.beginPath();
    g.arc(rx + 1, ry + 1.5, 6.2, 0, Math.PI * 2);
    g.fillStyle = 'rgba(5, 9, 14, 0.72)';
    g.fill();

    const rg = g.createRadialGradient(rx - 2, ry - 2, 1, rx, ry, 6.2);
    rg.addColorStop(0, '#FFF0D0');
    rg.addColorStop(0.55, '#D4B47C');
    rg.addColorStop(1, '#7D633A');
    g.beginPath();
    g.arc(rx, ry, 5.8, 0, Math.PI * 2);
    g.fillStyle = rg;
    g.fill();

    g.strokeStyle = 'rgba(20, 16, 10, 0.55)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(rx - 2.8, ry - 1.4);
    g.lineTo(rx + 2.8, ry + 1.4);
    g.stroke();
  }
  g.restore();
}

export function drawSlateTable(ctx, x, y, w, h) {
  const key = `${w}x${h}`;
  if (slateState === 1 && slateCanvas && slateDim === key) {
    ctx.drawImage(slateCanvas, x - 4, y - 4);
    return;
  }
  if (slateState !== 2) {
    try {
      const c = plat.createCanvas(w + 12, h + 16);
      const g = c.getContext('2d');
      if (g) {
        drawSlateVector(g, 4, 4, w, h);
        slateCanvas = c;
        slateDim = key;
        slateState = 1;
        ctx.drawImage(slateCanvas, x - 4, y - 4);
        return;
      }
    } catch {
      slateState = 2;
    }
  }
  drawSlateVector(ctx, x, y, w, h);
}

/* ---------------- 全屏 Cover 背景铺底（彻底消灭上下黑条） ---------------- */

export function drawFullBleedBg(ctx, themeId, time, lights = null) {
  const theme = getTheme(themeId);
  const cw = (ctx.canvas && ctx.canvas.width) || W;
  const ch = (ctx.canvas && ctx.canvas.height) || H;
  const s = Math.max(cw / W, ch / H);
  const ox = (cw - W * s) / 2;
  const oy = (ch - H * s) / 2;

  ctx.save();
  ctx.setTransform(s, 0, 0, s, ox, oy);

  if (theme.id === 'a') {
    const bg = ctx.createLinearGradient(0, 0, W * 0.35, H);
    bg.addColorStop(0, theme.bgStops[0]);
    bg.addColorStop(0.56, theme.bgStops[1]);
    bg.addColorStop(1, theme.bgStops[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 暖琥珀空气光
    const airLights = lights && lights.length ? lights : [{ x: 240, y: 420 }];
    ctx.save();
    ctx.globalCompositeOperation = addMode();
    for (const L of airLights) {
      const grad = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, 480);
      grad.addColorStop(0, 'rgba(239, 204, 134, 0.14)');
      grad.addColorStop(0.38, 'rgba(142, 232, 248, 0.045)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();

    // 低频浮尘
    const dustLimit = Math.min(DUST_A.length, quality.tier ? quality.tier.dust : 40);
    if (dustLimit > 0) {
      ctx.save();
      ctx.globalCompositeOperation = addMode();
      for (let i = 0; i < dustLimit; i++) {
        const d = DUST_A[i];
        const dx = d.x + Math.sin(time * d.s + d.p) * d.ax;
        const dy = ((d.y - time * d.ay) % H + H) % H;
        const a = 0.06 + 0.05 * Math.sin(time * 0.9 + d.p);
        ctx.fillStyle = `rgba(244, 236, 224, ${a})`;
        ctx.beginPath();
        ctx.arc(dx, dy, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 电影暗角
    const vig = ctx.createRadialGradient(W * 0.48, H * 0.46, 150, W * 0.48, H * 0.46, H * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.65, 'rgba(0,0,0,0.22)');
    vig.addColorStop(1, 'rgba(0,0,0,0.68)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // 胶片细噪点
    if (!quality.tier || quality.tier.noise) {
      const pat = ensureNoisePattern(ctx);
      if (pat) {
        ctx.save();
        ctx.globalAlpha = 0.022;
        ctx.globalCompositeOperation = addMode() === 'lighter' ? 'screen' : 'source-over';
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }
  } else if (theme.id === 'b') {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, theme.bgStops[0]);
    bg.addColorStop(0.52, theme.bgStops[1]);
    bg.addColorStop(1, theme.bgStops[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 离屏星盘底纹
    const dial = ensureAstrolabeCanvas();
    if (dial) {
      ctx.drawImage(dial, 0, 0);
    } else {
      drawAstrolabeVector(ctx);
    }

    // 极淡星云光晕
    ctx.save();
    ctx.globalCompositeOperation = addMode();
    const neb = ctx.createRadialGradient(W * 0.5, H * 0.42, 40, W * 0.5, H * 0.42, 520);
    neb.addColorStop(0, 'rgba(143, 245, 223, 0.08)');
    neb.addColorStop(0.5, 'rgba(199, 139, 255, 0.035)');
    neb.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, W, H);

    for (const st of STARS_B) {
      const tw = 0.24 + 0.22 * Math.sin(time * 1.8 + st.phase);
      ctx.fillStyle = `rgba(218, 250, 245, ${tw})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else {
    // 方案 C：温润深沉工坊台面外底 + 柔和暗角 + 萤火微光
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 120, W * 0.5, H * 0.48, H * 0.8);
    bg.addColorStop(0, '#101C28');
    bg.addColorStop(0.62, theme.bgOuter);
    bg.addColorStop(1, theme.bgVignette);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const warm = ctx.createRadialGradient(W * 0.5, 420, 20, W * 0.5, 420, 500);
    warm.addColorStop(0, 'rgba(243, 212, 176, 0.075)');
    warm.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalCompositeOperation = addMode();
    for (const f of FIREFLIES_C) {
      const fx = f.x + Math.sin(time * f.s + f.p) * f.ax;
      const fy = f.y + Math.cos(time * f.s * 0.8 + f.p) * f.ay;
      const alpha = 0.09 + 0.07 * Math.sin(time * 1.4 + f.p);
      ctx.fillStyle = `rgba(251, 226, 160, ${alpha})`;
      ctx.beginPath();
      ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

/* ---------------- 矢量解剖幽灵手（替代扳手拼接） ---------------- */

export function drawVectorHand(ctx, x, y, angle, alpha, themeId) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  // 轻微侧倾保持人手直观形态，同时食指大致朝向滑动方向
  const tilt = Math.max(-0.48, Math.min(0.48, Math.sin(angle) * 0.28 - 0.18));
  ctx.rotate(tilt);

  const fill = themeId === 'b' ? '#E8FFFF' : themeId === 'c' ? '#FFF6E5' : '#FFF8E4';
  const stroke = themeId === 'b' ? 'rgba(143, 245, 223, 0.92)' : 'rgba(20, 24, 34, 0.45)';

  // 软投影（C 方案尤其突出实体离地感）
  ctx.save();
  ctx.translate(themeId === 'c' ? 4 : 2, themeId === 'c' ? 7 : 4);
  ctx.fillStyle = 'rgba(4, 8, 14, 0.45)';
  roundRect(ctx, -11, -3, 28, 30, 9);
  ctx.fill();
  roundRect(ctx, -11, -27, 10, 32, 5);
  ctx.fill();
  ctx.restore();

  // 指尖光环指示点
  if (themeId === 'b') {
    ctx.beginPath();
    ctx.arc(-6, -24, 11, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(143, 245, 223, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.2;

  // 掌心
  roundRect(ctx, -11, -3, 28, 30, 9);
  ctx.fill();
  ctx.stroke();
  // 伸出的食指
  roundRect(ctx, -11, -27, 10, 32, 5);
  ctx.fill();
  ctx.stroke();
  // 弯曲的中指、无名指
  roundRect(ctx, -1, -10, 9, 21, 4.5);
  ctx.fill();
  ctx.stroke();
  roundRect(ctx, 8, -6, 9, 19, 4.5);
  ctx.fill();
  ctx.stroke();
  // 拇指斜展
  ctx.beginPath();
  ctx.moveTo(-9, 18);
  ctx.lineTo(-20, 7);
  ctx.lineWidth = 9.5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = fill;
  ctx.stroke();

  ctx.restore();
}

/* ---------------- 1:6 微缩关卡拓扑与通关快照缩略图 ---------------- */

const thumbRayCache = new Map();

function getInitialThumbRays(level) {
  if (!level) return [];
  const key = level.id || level.name;
  if (thumbRayCache.has(key)) return thumbRayCache.get(key);
  let rays = [];
  try {
    rays = (traceScene(level).rays || [])
      .filter((r) => r.kind === 'beam' && r.from && r.to)
      .slice(0, 18);
  } catch {
    rays = [];
  }
  thumbRayCache.set(key, rays);
  return rays;
}

function normalizeRays(raw) {
  if (!raw || !raw.length) return [];
  return raw.map((r) => {
    if (Array.isArray(r)) {
      return { from: { x: r[0], y: r[1] }, to: { x: r[2], y: r[3] }, color: r[4] || COLOR.WHITE };
    }
    return r;
  });
}

export function drawLevelThumb(ctx, level, rect, opts = {}) {
  const {
    cleared = false,
    solvedRays = null,
    activeScene = null,
    activeRays = null,
    themeId = 'c',
  } = opts;
  const scene = activeScene || level;
  if (!scene) return;

  const { x, y, w, h } = rect;
  const srcX0 = 40;
  const srcY0 = 230;
  const srcW = 640;
  const srcH = 880;
  const pad = 10;
  const s = Math.min((w - pad * 2) / srcW, (h - pad * 2) / srcH);
  const ox = x + (w - srcW * s) / 2 - srcX0 * s;
  const oy = y + (h - srcH * s) / 2 - srcY0 * s;

  ctx.save();
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = cleared || activeRays ? '#0E1B27' : '#0B151F';
  ctx.fill();
  ctx.strokeStyle = cleared || activeRays ? 'rgba(139, 227, 208, 0.34)' : 'rgba(212, 180, 124, 0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  roundRect(ctx, x + 2, y + 2, w - 4, h - 4, 10);
  ctx.clip();

  // 微缩石板底格线
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
  ctx.lineWidth = 1;
  for (let gx = x + 24; gx < x + w; gx += 24) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }

  const mapX = (px) => ox + px * s;
  const mapY = (py) => oy + py * s;

  // 挡板与门
  for (const b of scene.blocks || []) {
    const poly = b.poly || b;
    if (!poly || poly.length < 3) continue;
    const isDoor = !!(b.isDoor || b.id === 'door');
    ctx.beginPath();
    ctx.moveTo(mapX(poly[0].x), mapY(poly[0].y));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(mapX(poly[i].x), mapY(poly[i].y));
    ctx.closePath();
    ctx.fillStyle = isDoor ? 'rgba(130, 86, 52, 0.85)' : 'rgba(44, 65, 86, 0.92)';
    ctx.fill();
    ctx.strokeStyle = isDoor ? 'rgba(242, 181, 107, 0.55)' : 'rgba(120, 155, 185, 0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // 光路缩略：已通关或通关快照高亮光路，未通显示淡雅初态轮廓
  const raysToDraw = activeRays
    ? normalizeRays(activeRays.filter((r) => r.kind === 'beam' && r.from && r.to))
    : cleared && solvedRays && solvedRays.length
    ? normalizeRays(solvedRays)
    : getInitialThumbRays(level);

  ctx.save();
  ctx.lineCap = 'round';
  for (const seg of raysToDraw) {
    const col = toMask(seg.color, COLOR.WHITE);
    const bright = !!(activeRays || (cleared && solvedRays && solvedRays.length));
    ctx.strokeStyle = themeColorCss(themeId, col, bright ? 0.30 : 0.14);
    ctx.lineWidth = bright ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(mapX(seg.from.x), mapY(seg.from.y));
    ctx.lineTo(mapX(seg.to.x), mapY(seg.to.y));
    ctx.stroke();

    ctx.strokeStyle = themeColorCss(themeId, col, bright ? 0.92 : 0.42);
    ctx.lineWidth = bright ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.moveTo(mapX(seg.from.x), mapY(seg.from.y));
    ctx.lineTo(mapX(seg.to.x), mapY(seg.to.y));
    ctx.stroke();
  }
  ctx.restore();

  // 棱镜微缩
  for (const p of scene.prisms || []) {
    const poly = prismShape(p);
    ctx.beginPath();
    ctx.moveTo(mapX(poly[0].x), mapY(poly[0].y));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(mapX(poly[i].x), mapY(poly[i].y));
    ctx.closePath();
    ctx.fillStyle = 'rgba(145, 225, 245, 0.24)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 238, 250, 0.72)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // 滤镜与合光微缩
  for (const f of scene.filters || []) {
    ctx.beginPath();
    ctx.arc(mapX(f.x), mapY(f.y), Math.max(3.5, elementRadius(f) * s), 0, Math.PI * 2);
    ctx.fillStyle = themeColorCss(themeId, toMask(f.color), 0.35);
    ctx.fill();
    ctx.strokeStyle = themeColorCss(themeId, toMask(f.color), 0.85);
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  for (const m of scene.combiners || []) {
    const mr = Math.max(4, elementRadius(m) * s);
    ctx.beginPath();
    ctx.arc(mapX(m.x), mapY(m.y), mr, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(180, 220, 245, 0.75)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // 机关
  for (const g of scene.gates || []) {
    const req = toMask(g.requiredColor, COLOR.WHITE);
    ctx.beginPath();
    ctx.arc(mapX(g.x), mapY(g.y), Math.max(3.5, elementRadius(g) * s), 0, Math.PI * 2);
    ctx.strokeStyle = themeColorCss(themeId, req, 0.85);
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // 光源
  for (const l of scene.lights || []) {
    ctx.beginPath();
    ctx.arc(mapX(l.x), mapY(l.y), 4.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 242, 200, 0.95)';
    ctx.fill();
  }

  // 水晶
  for (const c of scene.crystals || []) {
    const cx = mapX(c.x);
    const cy = mapY(c.y);
    const cr = Math.max(3.6, elementRadius(c) * s * 0.85);
    const col = toMask(c.requiredColor, COLOR.WHITE);
    ctx.beginPath();
    ctx.moveTo(cx, cy - cr);
    ctx.lineTo(cx + cr, cy);
    ctx.lineTo(cx, cy + cr);
    ctx.lineTo(cx - cr, cy);
    ctx.closePath();
    ctx.fillStyle = cleared || activeRays ? themeColorCss(themeId, col, 0.92) : 'rgba(18, 30, 44, 0.9)';
    ctx.fill();
    ctx.strokeStyle = themeColorCss(themeId, col, 0.9);
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  ctx.restore();
}
