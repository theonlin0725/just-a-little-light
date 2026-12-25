// 定向光束关卡的三套差异化主题渲染器（方案 A 月影 / 方案 B 星曜 / 方案 C 琉璃）。
// 与游戏逻辑共用同一套 optics / gates / joystick 结果，不重复算光路。
//
// 兼容与体验红线：
//   * 遵守 tests/compat.test.mjs（纯 Canvas 2D，无 Path2D/ctx.filter/ctx.roundRect/DOM，叠加走 addMode）；
//   * 全部三套界面先调用 drawFullBleedBg，彻底消灭 390×844 上下 75px 死黑边；
//   * 全界面有效字号 >= 20px 逻辑 px（>= 10.8 CSS px）；
//   * 局内彻底去除 9–10px 常驻中文元件标签，改用图形语言与瞬态轻气泡。

import { VIEW } from './levels-live.js';
import { BEAM_FRAME } from './beam-view.js';
import {
  COLOR,
  angleToDir,
  colorGlyph,
  elementRadius,
  prismShape,
  toMask,
} from './optics.js';
import { gateChargeRatio } from './gates.js';
import { JOYSTICK, handleArc, handlePoint, wrapAngle } from './joystick.js';
import { tutorialView } from './tutorial-flow.js';
import {
  BEAM_THEMES,
  CHAPTER_META,
  FONT_TITLE,
  FONT_UI,
  THEME_ORDER,
  getTheme,
  themeColorCss,
} from './beam-themes.js';
import {
  addMode,
  cutCornerRect,
  drawFullBleedBg,
  drawLevelThumb,
  drawSlateTable,
  drawStar,
  drawText,
  drawVectorHand,
  fitText,
  polyPath,
  roundRect,
} from './beam-surface.js';

const W = VIEW.w;
const H = VIEW.h;

function fmt(t) {
  const v = Math.max(0, Number(t) || 0);
  if (v < 60) return `${v.toFixed(1)}s`;
  const m = Math.floor(v / 60);
  const s = v - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function dot(ctx, x, y, r, color) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function glowDot(ctx, x, y, r, color, blur = 14) {
  ctx.save();
  ctx.shadowBlur = blur;
  ctx.shadowColor = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function polyBounds(poly) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

function sceneColorMode(scene) {
  const hasCombiner = (scene.combiners || []).length > 0;
  const hasDispersion = (scene.prisms || []).some((p) => p.kind === 'dispersion');
  if (hasCombiner || hasDispersion) return 'spectrum';
  const hasFilter = (scene.filters || []).length > 0;
  const hasColoredTarget =
    (scene.crystals || []).some((c) => !c.acceptAny && toMask(c.requiredColor, COLOR.WHITE) !== COLOR.WHITE) ||
    (scene.gates || []).some((g) => !g.acceptAny && toMask(g.requiredColor, COLOR.WHITE) !== COLOR.WHITE);
  return hasFilter || hasColoredTarget ? 'color' : 'none';
}

/* ---------------- 通用按钮原语（含按压缩放 / 3px 物理厚底） ---------------- */

function drawThemeButton(ctx, rect, label, opts = {}) {
  const {
    themeId = 'a',
    variant = 'secondary', // primary | secondary | icon
    press = 0,
    fontSize = 24,
    font = FONT_UI,
    weight = 700,
    radius = 18,
  } = opts;
  const theme = getTheme(themeId);
  const { x, y, w, h } = rect;
  const isPrimary = variant === 'primary';

  ctx.save();
  if (themeId === 'c') {
    const shift = press * 2;
    const baseThick = isPrimary ? 4 - press * 2.5 : 3 - press * 2;
    // 物理底座阴影与厚底
    roundRect(ctx, x, y + baseThick + 1, w, h, radius);
    ctx.fillStyle = isPrimary ? '#9E7948' : '#0B141D';
    ctx.fill();

    roundRect(ctx, x, y + shift, w, h, radius);
    if (isPrimary) {
      const g = ctx.createLinearGradient(x, y + shift, x, y + shift + h);
      g.addColorStop(0, theme.ctaTop);
      g.addColorStop(1, theme.ctaBot);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = theme.secondary;
    }
    ctx.fill();
    ctx.strokeStyle = isPrimary ? 'rgba(255, 245, 224, 0.72)' : theme.secondaryBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 顶边 1px 玻璃反光
    ctx.beginPath();
    ctx.moveTo(x + radius, y + shift + 1.5);
    ctx.lineTo(x + w - radius, y + shift + 1.5);
    ctx.strokeStyle = isPrimary ? 'rgba(255, 255, 255, 0.5)' : 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (label) {
      fitText(
        ctx,
        label,
        x + w / 2,
        y + shift + h / 2 + 1,
        fontSize,
        w - 24,
        isPrimary ? theme.ctaText : theme.text,
        'center',
        weight,
        font
      );
    }
    ctx.restore();
    return;
  }

  const sc = 1 - press * 0.05;
  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.translate(cx, cy);
  ctx.scale(sc, sc);
  ctx.translate(-cx, -cy);

  if (themeId === 'b') {
    cutCornerRect(ctx, x, y, w, h, isPrimary ? 14 : 10);
    ctx.fillStyle = isPrimary ? theme.cta : theme.secondary;
    if (isPrimary) {
      ctx.shadowBlur = 16;
      ctx.shadowColor = 'rgba(143, 245, 223, 0.35)';
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = isPrimary ? 'rgba(232, 255, 255, 0.75)' : theme.secondaryBorder;
    ctx.lineWidth = isPrimary ? 1.5 : 1.2;
    ctx.stroke();
  } else {
    roundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = isPrimary ? theme.cta : theme.secondary;
    ctx.fill();
    if (!isPrimary) {
      ctx.strokeStyle = theme.secondaryBorder;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(255, 238, 198, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  if (label) {
    fitText(
      ctx,
      label,
      cx,
      cy + 1,
      fontSize,
      w - 24,
      isPrimary ? theme.ctaText : theme.text,
      'center',
      weight,
      font
    );
  }
  ctx.restore();
}

/* ---------------- 画板边界、挡板与激光力场门 ---------------- */

function drawPlayboardFrame(ctx, s, themeId) {
  const bx = 18;
  const by = 196;
  const bw = W - 36;
  const bh = 910;

  if (themeId === 'c') {
    drawSlateTable(ctx, bx, by, bw, bh);
    // 顶部居中嵌入式黄铜关卡铭牌
    const pw = 292;
    const ph = 46;
    const px = W / 2 - pw / 2;
    const py = by - 18;
    ctx.save();
    roundRect(ctx, px, py + 3, pw, ph, 14);
    ctx.fillStyle = 'rgba(4, 8, 14, 0.65)';
    ctx.fill();
    roundRect(ctx, px, py, pw, ph, 14);
    const bg = ctx.createLinearGradient(px, py, px, py + ph);
    bg.addColorStop(0, '#3D2F20');
    bg.addColorStop(0.5, '#2A2117');
    bg.addColorStop(1, '#1A140E');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 180, 124, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    dot(ctx, px + 14, py + ph / 2, 2.5, '#D4B47C');
    dot(ctx, px + pw - 14, py + ph / 2, 2.5, '#D4B47C');
    fitText(
      ctx,
      `${String(s.index + 1).padStart(2, '0')} · ${s.level.name}`,
      W / 2,
      py + ph / 2 + 1,
      22,
      pw - 44,
      '#F3D4B0',
      'center',
      700,
      FONT_TITLE
    );
    ctx.restore();
    return;
  }

  if (themeId === 'b') {
    // 取消边框，改为四角 24px 光学取景框直角标
    const arm = 24;
    ctx.save();
    ctx.strokeStyle = 'rgba(143, 245, 223, 0.55)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'square';
    const corners = [
      [bx + 4, by + 4, 1, 1],
      [bx + bw - 4, by + 4, -1, 1],
      [bx + 4, by + bh - 4, 1, -1],
      [bx + bw - 4, by + bh - 4, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * arm, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * arm);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // 方案 A：极淡 1px 圆角实线
  ctx.save();
  roundRect(ctx, bx, by, bw, bh, 26);
  ctx.strokeStyle = 'rgba(165, 205, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawBlock(ctx, block, themeId, time) {
  const poly = block.poly || block;
  if (!poly || poly.length < 3) return;
  const isMover = !!block.isMover;
  const isDoor = !isMover && !!(block.isDoor || block.id === 'door' || block.id === 'door2' || block.id === 'shield');
  const box = polyBounds(poly);

  if (themeId === 'b' && isDoor) {
    // 星曜方案：激光拦截力场栅格
    ctx.save();
    polyPath(ctx, poly);
    ctx.fillStyle = 'rgba(255, 90, 120, 0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 130, 150, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    polyPath(ctx, poly);
    ctx.clip();
    const horiz = box.w >= box.h;
    const count = 4;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const pulse = 0.55 + 0.35 * Math.sin(time * 6 + i * 1.4);
      ctx.strokeStyle = `rgba(255, 190, 150, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (horiz) {
        const y = box.minY + box.h * u;
        ctx.moveTo(box.minX, y);
        ctx.lineTo(box.maxX, y);
      } else {
        const x = box.minX + box.w * u;
        ctx.moveTo(x, box.minY);
        ctx.lineTo(x, box.maxY);
      }
      ctx.stroke();
    }
    ctx.restore();

    // 两端激光发射帽
    if (box.w >= box.h) {
      dot(ctx, box.minX + 5, (box.minY + box.maxY) / 2, 4, '#FFD88A');
      dot(ctx, box.maxX - 5, (box.minY + box.maxY) / 2, 4, '#FFD88A');
    } else {
      dot(ctx, (box.minX + box.maxX) / 2, box.minY + 5, 4, '#FFD88A');
      dot(ctx, (box.minX + box.maxX) / 2, box.maxY - 5, 4, '#FFD88A');
    }
    return;
  }

  if (themeId === 'c') {
    // 方案 C：向右下 (+4,+6) 软投影 + 渐变石面/暖铜门体 + 2px 顶倒角高光棱
    ctx.save();
    ctx.translate(4, 6);
    polyPath(ctx, poly);
    ctx.fillStyle = 'rgba(4, 8, 14, 0.65)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    polyPath(ctx, poly);
    const g = ctx.createLinearGradient(0, box.minY, 0, box.maxY);
    if (isDoor) {
      g.addColorStop(0, '#724C30');
      g.addColorStop(1, '#4B301D');
    } else {
      g.addColorStop(0, '#253749');
      g.addColorStop(1, '#16222E');
    }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = isDoor ? 'rgba(242, 181, 107, 0.72)' : 'rgba(92, 126, 158, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 修复后的局部纹理刻线 + 2px 顶棱高光
    ctx.clip();
    ctx.fillStyle = isDoor ? 'rgba(242, 181, 107, 0.42)' : '#4C6882';
    ctx.fillRect(box.minX, box.minY, box.w, 2.5);
    ctx.strokeStyle = isDoor ? 'rgba(242, 181, 107, 0.14)' : 'rgba(130, 165, 200, 0.10)';
    ctx.lineWidth = 2;
    const span = box.h;
    for (let x = box.minX - span; x < box.maxX + span; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, box.minY);
      ctx.lineTo(x + span * 0.45, box.maxY);
      ctx.stroke();
    }
    ctx.restore();

    if (isDoor) {
      // 琥珀锁芯几何徽记（绝不用汉字「门」）
      const cx = (box.minX + box.maxX) / 2;
      const cy = (box.minY + box.maxY) / 2;
      dot(ctx, cx, cy, 6.5, '#2A190F');
      dot(ctx, cx, cy, 4.2, '#F2B56B');
    }
    return;
  }

  // 方案 A / 方案 B 通用石墙：修复局部坐标系斜纹 + 顶部 2px 受光棱
  ctx.save();
  polyPath(ctx, poly);
  if (isDoor) {
    ctx.fillStyle = 'rgba(54, 34, 24, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(239, 204, 134, 0.68)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else {
    const wg = ctx.createLinearGradient(0, box.minY, 0, box.maxY);
    if (themeId === 'b') {
      wg.addColorStop(0, 'rgba(20, 44, 62, 0.96)');
      wg.addColorStop(1, 'rgba(10, 24, 36, 0.96)');
    } else {
      wg.addColorStop(0, 'rgba(28, 38, 54, 0.96)');
      wg.addColorStop(1, 'rgba(17, 24, 36, 0.96)');
    }
    ctx.fillStyle = wg;
    ctx.fill();
    ctx.strokeStyle = isMover
      ? 'rgba(140, 224, 245, 0.72)'
      : themeId === 'b'
      ? 'rgba(74, 200, 217, 0.48)'
      : 'rgba(142, 184, 224, 0.34)';
    ctx.lineWidth = isMover ? 2 : 1.4;
    ctx.stroke();
  }

  ctx.clip();
  ctx.strokeStyle = isDoor
    ? 'rgba(239, 204, 134, 0.14)'
    : isMover
    ? 'rgba(140, 224, 245, 0.22)'
    : themeId === 'b'
    ? 'rgba(143, 245, 223, 0.08)'
    : 'rgba(165, 205, 245, 0.09)';
  ctx.lineWidth = isMover ? 2 : 4;
  for (let x = box.minX - box.h; x < box.maxX + box.h; x += isMover ? 12 : 22) {
    ctx.beginPath();
    ctx.moveTo(x, box.minY);
    ctx.lineTo(x + box.h, box.maxY);
    ctx.stroke();
  }
  ctx.fillStyle = isDoor
    ? 'rgba(255, 222, 165, 0.48)'
    : themeId === 'b'
    ? 'rgba(143, 245, 223, 0.55)'
    : 'rgba(200, 231, 245, 0.42)';
  ctx.fillRect(box.minX, box.minY, box.w, 2.2);
  ctx.restore();

  if (isDoor) {
    // 简约几何门闩图标（无汉字）
    const cx = (box.minX + box.maxX) / 2;
    const cy = (box.minY + box.maxY) / 2;
    ctx.save();
    roundRect(ctx, cx - 8, cy - 6, 16, 12, 3);
    ctx.fillStyle = 'rgba(239, 204, 134, 0.85)';
    ctx.fill();
    dot(ctx, cx, cy, 2.2, '#1A130C');
    ctx.restore();
  }
}

/* ---------------- 三层光束 + B 方案光子脉冲流 ---------------- */

function drawRay(ctx, seg, preview, themeId, time) {
  if (!seg) return;
  if (seg.kind === 'absorb') {
    ctx.save();
    ctx.beginPath();
    ctx.arc(seg.from.x, seg.from.y, 9, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 115, 100, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(seg.from.x - 4, seg.from.y - 4);
    ctx.lineTo(seg.from.x + 4, seg.from.y + 4);
    ctx.moveTo(seg.from.x + 4, seg.from.y - 4);
    ctx.lineTo(seg.from.x - 4, seg.from.y + 4);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const color = toMask(seg.color);
  if (!color) return;
  const inside = seg.kind === 'inside';

  ctx.save();
  ctx.globalCompositeOperation = addMode();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(seg.from.x, seg.from.y);
  ctx.lineTo(seg.to.x, seg.to.y);

  // 第 1 层：外宽晕
  ctx.strokeStyle = themeColorCss(themeId, color, inside ? 0.10 : 0.14);
  ctx.lineWidth = inside ? 16 : 14;
  ctx.stroke();

  // 第 2 层：中色带
  ctx.strokeStyle = themeColorCss(themeId, color, inside ? 0.24 : 0.44);
  ctx.lineWidth = inside ? 7 : 5.5;
  ctx.stroke();

  // 第 3 层：亮白能量芯
  ctx.strokeStyle =
    color === COLOR.WHITE
      ? themeColorCss(themeId, color, inside ? 0.46 : 0.96)
      : `rgba(255, 252, 245, ${inside ? 0.28 : 0.88})`;
  ctx.lineWidth = inside ? 2.4 : 2.1;
  ctx.stroke();

  if (preview && !inside) {
    ctx.strokeStyle = themeColorCss(themeId, color, 0.42);
    ctx.lineWidth = 1.1;
    ctx.setLineDash([6, 8]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();

  // 方案 B 专属：沿每条光束实时流动的光子脉冲珠（180 px/s，间距 64px）
  if (themeId === 'b' && !inside) {
    const dx = seg.to.x - seg.from.x;
    const dy = seg.to.y - seg.from.y;
    const len = Math.hypot(dx, dy);
    if (len > 22) {
      const ux = dx / len;
      const uy = dy / len;
      const step = 64;
      const offset = (time * 180) % step;
      ctx.save();
      ctx.globalCompositeOperation = addMode();
      for (let d = offset; d < len - 6; d += step) {
        const px = seg.from.x + ux * d;
        const py = seg.from.y + uy * d;
        ctx.fillStyle = themeColorCss(themeId, color, 0.45);
        ctx.beginPath();
        ctx.arc(px, py, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(240, 255, 255, 0.96)';
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  if (!inside) {
    glowDot(ctx, seg.to.x, seg.to.y, 2.6, themeColorCss(themeId, color, 0.92), 10);
  }
}

/* ---------------- 底座区分（A 光环 / B 星标 / C 凸起铜托盘 vs 凹槽底座） ---------------- */

function drawElementBase(ctx, el, time, isDragging, isSnapped, themeId, anim) {
  const r = elementRadius(el);

  if (themeId === 'c') {
    if (el.draggable === false) {
      // 嵌入式凹槽底座
      ctx.save();
      ctx.beginPath();
      ctx.arc(el.x, el.y, r + 9, 0, Math.PI * 2);
      ctx.fillStyle = '#0A131C';
      ctx.fill();
      ctx.strokeStyle = 'rgba(212, 180, 124, 0.25)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        dot(ctx, el.x + Math.cos(a) * (r + 5), el.y + Math.sin(a) * (r + 5), 2, '#9A8258');
      }
      ctx.restore();
      return;
    }

    // 凸起深铜托盘：拿起时阴影向下拉远 +12px 且元件放大
    const lift = anim ? anim.lift : isDragging ? 1 : 0;
    const shadowDy = 5 + lift * 12;
    const shadowDx = 3 + lift * 4;
    const baseScale = 1 + lift * 0.08;

    ctx.save();
    ctx.beginPath();
    ctx.arc(el.x + shadowDx, el.y + shadowDy, (r + 9) * baseScale, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(4, 8, 14, ${0.58 - lift * 0.20})`;
    ctx.fill();

    const trayR = (r + 8) * baseScale;
    const tg = ctx.createLinearGradient(el.x, el.y - trayR, el.x, el.y + trayR);
    tg.addColorStop(0, isSnapped ? '#4C7E76' : '#6A5134');
    tg.addColorStop(1, isSnapped ? '#223E3B' : '#2C2115');
    ctx.beginPath();
    ctx.arc(el.x, el.y, trayR, 0, Math.PI * 2);
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.strokeStyle = isSnapped ? '#8BE3D0' : isDragging ? '#FFF0D6' : 'rgba(212, 180, 124, 0.72)';
    ctx.lineWidth = isSnapped ? 2.2 : 1.5;
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (el.draggable === false) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(el.x, el.y, r + 6, 0, Math.PI * 2);
    ctx.strokeStyle = themeId === 'b' ? 'rgba(74, 200, 217, 0.34)' : 'rgba(130, 155, 185, 0.30)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      dot(
        ctx,
        el.x + Math.cos(a) * (r + 6),
        el.y + Math.sin(a) * (r + 6),
        2.2,
        themeId === 'b' ? 'rgba(143, 245, 223, 0.6)' : 'rgba(170, 195, 220, 0.55)'
      );
    }
    ctx.restore();
    return;
  }

  const pulse = 1 + Math.sin(time * 2.4 + el.x * 0.02) * 0.04;
  const br = (r + 8) * pulse;
  ctx.save();
  if (themeId === 'b') {
    // 四角瞄准星标刻度（告别虚线圆）
    ctx.beginPath();
    ctx.arc(el.x, el.y, br, 0, Math.PI * 2);
    ctx.fillStyle = isDragging ? 'rgba(143, 245, 223, 0.10)' : 'rgba(74, 200, 217, 0.04)';
    ctx.fill();
    ctx.strokeStyle = isSnapped
      ? 'rgba(60, 242, 160, 0.92)'
      : isDragging
      ? 'rgba(143, 245, 223, 0.85)'
      : 'rgba(143, 245, 223, 0.42)';
    ctx.lineWidth = isSnapped ? 2.2 : 1.5;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(el.x, el.y, br, a - 0.28, a + 0.28);
      ctx.stroke();
    }
  } else {
    // 方案 A：柔和光环托盘
    ctx.beginPath();
    ctx.arc(el.x, el.y, br, 0, Math.PI * 2);
    ctx.fillStyle = isDragging ? 'rgba(239, 204, 134, 0.11)' : 'rgba(142, 232, 248, 0.05)';
    ctx.fill();
    ctx.strokeStyle = isSnapped
      ? 'rgba(124, 240, 196, 0.90)'
      : isDragging
      ? 'rgba(239, 204, 134, 0.80)'
      : 'rgba(239, 204, 134, 0.34)';
    ctx.lineWidth = isSnapped ? 2.2 : 1.2;
    ctx.stroke();
  }
  ctx.restore();
}

/* ---------------- 光学元件（完全图形化，彻底去除 9–10px 常驻字） ---------------- */

function elementScale(el, themeId, anim) {
  // 月影主线锁定固定 1：取消吸附振荡与缩放弹跳
  if (themeId === 'a') return 1;
  let sc = 1;
  if (themeId === 'c' && el.draggable !== false && anim) {
    sc *= 1 + anim.lift * 0.08;
  }
  return sc;
}

function drawGlassSheen(ctx, cx, cy, r) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(-r * 1.4, -r * 0.34, r * 2.8, r * 0.24);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fillRect(-r * 1.4, r * 0.02, r * 2.8, r * 0.12);
  ctx.restore();
}

function drawPrism(ctx, p, time, isDragging, isSnapped, themeId, anim) {
  drawElementBase(ctx, p, time, isDragging, isSnapped, themeId, anim);
  const poly = prismShape(p);
  const r = elementRadius(p);
  const angle = p.angle || 0;
  const axis = angleToDir(angle);
  const frontN = angleToDir(angle + 90);
  const sc = elementScale(p, themeId, anim);

  ctx.save();
  if (sc !== 1) {
    ctx.translate(p.x, p.y);
    ctx.scale(sc, sc);
    ctx.translate(-p.x, -p.y);
  }

  polyPath(ctx, poly);
  ctx.fillStyle =
    themeId === 'c'
      ? 'rgba(139, 227, 208, 0.22)'
      : themeId === 'b'
      ? 'rgba(143, 245, 223, 0.14)'
      : 'rgba(120, 215, 250, 0.13)';
  ctx.fill();
  ctx.strokeStyle = isSnapped
    ? themeColorCss(themeId, COLOR.GREEN, 0.95)
    : themeId === 'c'
    ? 'rgba(243, 212, 176, 0.85)'
    : themeId === 'b'
    ? 'rgba(143, 245, 223, 0.88)'
    : 'rgba(165, 235, 255, 0.82)';
  ctx.lineWidth = isDragging ? 2.4 : 1.9;
  ctx.stroke();

  // 内部图形化光学语言（无「90°」「散」「分」小字）
  ctx.save();
  polyPath(ctx, poly);
  ctx.clip();

  if (themeId === 'c') {
    drawGlassSheen(ctx, p.x, p.y, r);
  }

  if (p.kind === 'reflect90') {
    const backX = p.x - frontN.x * 4;
    const backY = p.y - frontN.y * 4;
    ctx.strokeStyle = 'rgba(14, 22, 32, 0.94)';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(backX - axis.x * (r + 4), backY - axis.y * (r + 4));
    ctx.lineTo(backX + axis.x * (r + 4), backY + axis.y * (r + 4));
    ctx.stroke();

    const frontX = p.x + frontN.x * 2;
    const frontY = p.y + frontN.y * 2;
    ctx.strokeStyle = 'rgba(235, 252, 255, 0.96)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(frontX - axis.x * (r + 2), frontY - axis.y * (r + 2));
    ctx.lineTo(frontX + axis.x * (r + 2), frontY + axis.y * (r + 2));
    ctx.stroke();
  } else if (p.kind === 'splitter') {
    ctx.strokeStyle = 'rgba(238, 252, 255, 0.86)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(p.x - axis.x * (r + 2), p.y - axis.y * (r + 2));
    ctx.lineTo(p.x + axis.x * (r + 2), p.y + axis.y * (r + 2));
    ctx.stroke();
    ctx.setLineDash([]);
    // 双向分光小箭标
    dot(ctx, p.x + frontN.x * 7, p.y + frontN.y * 7, 2.2, 'rgba(238, 252, 255, 0.88)');
    dot(ctx, p.x - frontN.x * 7, p.y - frontN.y * 7, 2.2, 'rgba(238, 252, 255, 0.88)');
  } else if (p.kind === 'dispersion') {
    const fanBase = angleToDir(angle);
    [COLOR.RED, COLOR.YELLOW, COLOR.BLUE].forEach((m, i) => {
      const deg = (i - 1) * 24;
      const d = angleToDir(angle + deg);
      ctx.strokeStyle = themeColorCss(themeId, m, 0.88);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(p.x - fanBase.x * 9, p.y - fanBase.y * 9);
      ctx.lineTo(p.x + d.x * (r + 3), p.y + d.y * (r + 3));
      ctx.stroke();
    });
  } else {
    // 45° 左偏 / 右偏：双折弧线 + 箭头指示，清晰传达左转/右转
    const isLeft = p.kind === 'deflect45L';
    ctx.strokeStyle = 'rgba(220, 250, 255, 0.82)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (isLeft) {
      ctx.arc(p.x, p.y + 8, 12, -Math.PI * 0.85, -Math.PI * 0.20);
      ctx.stroke();
      const ax = p.x + Math.cos(-Math.PI * 0.85) * 12;
      const ay = p.y + 8 + Math.sin(-Math.PI * 0.85) * 12;
      dot(ctx, ax, ay, 2.5, 'rgba(225, 252, 255, 0.95)');
    } else {
      ctx.arc(p.x, p.y - 8, 12, Math.PI * 0.20, Math.PI * 0.85);
      ctx.stroke();
      const ax = p.x + Math.cos(Math.PI * 0.20) * 12;
      const ay = p.y - 8 + Math.sin(Math.PI * 0.20) * 12;
      dot(ctx, ax, ay, 2.5, 'rgba(225, 252, 255, 0.95)');
    }
  }
  ctx.restore();

  if (themeId === 'b') {
    for (const pt of poly) dot(ctx, pt.x, pt.y, 2.4, '#8FF5DF');
  }
  ctx.restore();
}

function drawFilter(ctx, f, time, isDragging, isSnapped, themeId, anim) {
  drawElementBase(ctx, f, time, isDragging, isSnapped, themeId, anim);
  const color = toMask(f.color);
  const r = elementRadius(f);
  const sc = elementScale(f, themeId, anim);

  ctx.save();
  ctx.translate(f.x, f.y);
  if (sc !== 1) ctx.scale(sc, sc);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = themeColorCss(themeId, color, themeId === 'c' ? 0.26 : 0.18);
  ctx.fill();
  ctx.strokeStyle = themeColorCss(themeId, color, 0.95);
  ctx.lineWidth = isDragging ? 2.8 : 2.2;
  ctx.stroke();

  if (themeId === 'c') {
    // 细铜外圈 + 45° 斜切白玻璃反光
    ctx.beginPath();
    ctx.arc(0, 0, r + 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(212, 180, 124, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r - 1, 0, Math.PI * 2);
    ctx.clip();
    drawGlassSheen(ctx, 0, 0, r);
    ctx.restore();
  } else {
    // 45° 玻璃高光弧
    ctx.beginPath();
    ctx.arc(0, 0, r - 5, -Math.PI * 0.85, -Math.PI * 0.25);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // 色盲几何符（字号 >= 20px，固定中心零震颤）
  drawText(ctx, colorGlyph(color), f.x, f.y + 1, 22, themeColorCss(themeId, color, 0.98), 'center', 700);
}

function drawCombiner(ctx, m, hit, inputs, time, isDragging, isSnapped, themeId, anim) {
  drawElementBase(ctx, m, time, isDragging, isSnapped, themeId, anim);
  const color = hit ? hit.color : 0;
  const r = elementRadius(m);
  const outDir = angleToDir(m.outAngle ?? 0);

  // 出射方向箭头（立体斜箭）
  ctx.save();
  const ax0 = m.x + outDir.x * (r + 3);
  const ay0 = m.y + outDir.y * (r + 3);
  const ax1 = m.x + outDir.x * (r + 17);
  const ay1 = m.y + outDir.y * (r + 17);
  ctx.strokeStyle = color ? themeColorCss(themeId, color, 0.95) : 'rgba(175, 220, 255, 0.62)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax0, ay0);
  ctx.lineTo(ax1, ay1);
  ctx.stroke();
  const perp = { x: -outDir.y, y: outDir.x };
  ctx.beginPath();
  ctx.moveTo(ax1 - outDir.x * 6 + perp.x * 4, ay1 - outDir.y * 6 + perp.y * 4);
  ctx.lineTo(ax1, ay1);
  ctx.lineTo(ax1 - outDir.x * 6 - perp.x * 4, ay1 - outDir.y * 6 - perp.y * 4);
  ctx.stroke();
  ctx.restore();

  // 六角晶体外壳
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 3;
    const x = m.x + Math.cos(a) * r;
    const y = m.y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color ? themeColorCss(themeId, color, 0.24) : 'rgba(160, 200, 255, 0.09)';
  ctx.fill();
  ctx.strokeStyle = color ? themeColorCss(themeId, color, 0.96) : 'rgba(165, 215, 255, 0.58)';
  ctx.lineWidth = 2.1;
  ctx.stroke();

  // 三叶对称晶体导流槽（替代中心汉字「合」与下方 9px「合光晶格」）
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
    ctx.strokeStyle = color
      ? themeColorCss(themeId, color, 0.86)
      : inputs && inputs[i]
      ? themeColorCss(themeId, inputs[i], 0.9)
      : 'rgba(195, 225, 255, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(m.x, m.y);
    ctx.lineTo(m.x + Math.cos(a) * (r * 0.56), m.y + Math.sin(a) * (r * 0.56));
    ctx.stroke();
  }
  ctx.restore();

  if (color) {
    drawText(ctx, colorGlyph(color), m.x, m.y + 1, 20, themeColorCss(themeId, color, 0.98), 'center', 700);
  } else {
    dot(ctx, m.x, m.y, 4.5, inputs && inputs.length ? themeColorCss(themeId, inputs[0], 0.95) : 'rgba(205, 230, 255, 0.7)');
  }
}

function drawCrystal(ctx, c, hit, time, themeId, holdRatio, anim) {
  const color = toMask(c.requiredColor, COLOR.WHITE);
  const lit = !!(hit && hit.ok);
  const wrong = !!(hit && hit.colors && hit.colors.length && !hit.ok);
  const r = elementRadius(c);
  const pulse = themeId === 'a' ? 1 : lit ? 1 + Math.sin(time * 4 + c.x) * 0.055 : 1;

  if (themeId === 'c') {
    ctx.save();
    ctx.translate(c.x + 3, c.y + 5);
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.rect(-r * 0.72 * pulse, -r * 0.72 * pulse, r * 1.44 * pulse, r * 1.44 * pulse);
    ctx.fillStyle = 'rgba(4, 8, 14, 0.55)';
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(Math.PI / 4);
  ctx.beginPath();
  ctx.rect(-r * 0.72 * pulse, -r * 0.72 * pulse, r * 1.44 * pulse, r * 1.44 * pulse);
  if (lit) {
    ctx.fillStyle = themeColorCss(themeId, color, 0.94);
    ctx.shadowBlur = themeId === 'b' ? 28 : 22;
    ctx.shadowColor = themeColorCss(themeId, color, 0.85);
  } else {
    ctx.fillStyle = themeId === 'c' ? 'rgba(16, 26, 38, 0.94)' : 'rgba(12, 20, 31, 0.92)';
    ctx.shadowBlur = 0;
  }
  ctx.fill();
  ctx.strokeStyle = lit ? themeColorCss(themeId, color, 1) : themeColorCss(themeId, color, 0.58);
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();

  // 通用透明外环（代替「通」9px 汉字）
  if (c.acceptAny && !lit) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(c.x, c.y, r + 5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(220, 238, 255, 0.26)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }

  if (lit) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(c.x, c.y, r + 8 + Math.sin(time * 4) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = themeColorCss(themeId, color, 0.36);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  // 方案 B 专属 Diegetic 3 秒充能闭环：直接环绕在每颗已点亮水晶外围
  if (themeId === 'b' && lit && holdRatio > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(c.x, c.y, r + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * holdRatio);
    ctx.strokeStyle = '#8FF5DF';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.shadowBlur = 12;
    ctx.shadowColor = '#8FF5DF';
    ctx.stroke();
    ctx.restore();
  }

  if (wrong) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(c.x, c.y, r + 8 + Math.sin(time * 8) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 105, 95, 0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  drawText(
    ctx,
    colorGlyph(color),
    c.x,
    c.y + 1,
    20,
    lit ? 'rgba(8, 14, 22, 0.92)' : themeColorCss(themeId, color, 0.90),
    'center',
    700
  );
}

function drawGate(ctx, g, state, scene, themeId, time) {
  const ratio = gateChargeRatio(g, state);
  const open = !!(state && state.open);
  const req = toMask(g.requiredColor, COLOR.WHITE);
  const colored = !g.acceptAny && req !== COLOR.WHITE;
  const ringColor = open
    ? themeColorCss(themeId, COLOR.GREEN, 0.96)
    : colored
    ? themeColorCss(themeId, req, 0.94)
    : 'rgba(243, 212, 176, 0.92)';
  const r = elementRadius(g);

  for (const action of g.actions || []) {
    if (action.type === 'slideTrack' && action.targetPrismId && action.to) {
      const prism = (scene.prisms || []).find((p) => p.id === action.targetPrismId);
      if (prism) {
        // 画出滑轨机械导槽（从当前或起止点延伸至终点）
        ctx.save();
        ctx.strokeStyle = open ? 'rgba(124, 240, 196, 0.55)' : 'rgba(239, 204, 134, 0.36)';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(prism.x, prism.y);
        ctx.lineTo(action.to.x, action.to.y);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(10, 16, 26, 0.72)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(prism.x, prism.y);
        ctx.lineTo(action.to.x, action.to.y);
        ctx.stroke();

        // 目标锚点圆环
        ctx.strokeStyle = open ? 'rgba(124, 240, 196, 0.72)' : 'rgba(239, 204, 134, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.arc(action.to.x, action.to.y, 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // 机关→滑轨终点的虚线信号连线
        ctx.strokeStyle = open
          ? themeColorCss(themeId, COLOR.GREEN, 0.42)
          : colored
          ? themeColorCss(themeId, req, 0.32)
          : 'rgba(239, 204, 134, 0.28)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 7]);
        ctx.beginPath();
        ctx.moveTo(g.x, g.y);
        ctx.lineTo(action.to.x, action.to.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      continue;
    }
    if (!action.targetBlockId) continue;
    const target = (scene.blocks || []).find((b) => b.id === action.targetBlockId);
    if (!target) continue;
    const poly = target.poly || target;
    const cx = poly.reduce((a, p) => a + p.x / poly.length, 0);
    const cy = poly.reduce((a, p) => a + p.y / poly.length, 0);
    ctx.save();
    ctx.strokeStyle = open
      ? themeColorCss(themeId, COLOR.GREEN, 0.42)
      : colored
      ? themeColorCss(themeId, req, 0.36)
      : 'rgba(243, 212, 176, 0.32)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    ctx.lineTo(cx, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    // 方案 B 充能脉冲：充能中沿连线向门体冲刷能量点
    if (themeId === 'b' && ratio > 0 && !open) {
      const u = (time * 2.4) % 1;
      const px = g.x + (cx - g.x) * u;
      const py = g.y + (cy - g.y) * u;
      dot(ctx, px, py, 3.6, ringColor);
    }
    ctx.restore();
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(g.x, g.y, r, 0, Math.PI * 2);
  ctx.fillStyle = open
    ? themeColorCss(themeId, COLOR.GREEN, 0.20)
    : colored
    ? themeColorCss(themeId, req, 0.14)
    : 'rgba(243, 212, 176, 0.10)';
  ctx.fill();
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  if (!open && ratio > 0) {
    ctx.beginPath();
    ctx.arc(g.x, g.y, r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
    ctx.strokeStyle = colored ? themeColorCss(themeId, req, 0.96) : '#F3D4B0';
    ctx.lineWidth = 3.2;
    ctx.stroke();
  }

  // 纯矢量锁图标（彻底替代「锁存门·待照射」9px 字）
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 2;
  if (open) {
    // 敞开光圈对勾
    ctx.beginPath();
    ctx.moveTo(g.x - 7, g.y);
    ctx.lineTo(g.x - 2, g.y + 6);
    ctx.lineTo(g.x + 8, g.y - 6);
    ctx.stroke();
  } else if (g.kind === 'hold') {
    // 保活型双环符（需要持续供电）
    ctx.beginPath();
    ctx.arc(g.x - 5, g.y, 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(g.x + 5, g.y, 4.5, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // 锁存型矢量挂锁
    roundRect(ctx, g.x - 7, g.y - 1, 14, 10, 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(g.x, g.y - 2, 5, Math.PI, 0);
    ctx.stroke();
  }
  ctx.restore();
}

function drawLight(ctx, light, tutorialStep, time, themeId, isDraggingHandle) {
  const isJoy = !!light.joystick;
  const pulse = 1 + Math.sin(time * 2.2) * 0.04;

  if (light.draggable !== false && light.bounds) {
    const b = light.bounds;
    ctx.save();
    roundRect(ctx, b.x0 - 20, b.y0 - 20, b.x1 - b.x0 + 40, b.y1 - b.y0 + 40, 20);
    ctx.strokeStyle = themeId === 'b' ? 'rgba(143, 245, 223, 0.24)' : 'rgba(243, 212, 176, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  const g = ctx.createRadialGradient(light.x, light.y, 2, light.x, light.y, 76);
  g.addColorStop(0, 'rgba(255, 250, 225, 0.95)');
  g.addColorStop(0.20, 'rgba(255, 232, 175, 0.42)');
  g.addColorStop(0.62, 'rgba(255, 210, 130, 0.07)');
  g.addColorStop(1, 'rgba(255, 200, 120, 0)');
  ctx.save();
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(light.x, light.y, 78, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  glowDot(ctx, light.x, light.y, 13 * pulse, 'rgba(255, 248, 225, 0.98)', 20);
  ctx.save();
  ctx.beginPath();
  ctx.arc(light.x, light.y, 24, 0, Math.PI * 2);
  ctx.strokeStyle =
    light.draggable === false
      ? themeId === 'b'
        ? 'rgba(74, 200, 217, 0.55)'
        : 'rgba(180, 205, 230, 0.52)'
      : 'rgba(255, 230, 175, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  if (light.draggable === false) {
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      dot(ctx, light.x + Math.cos(a) * 24, light.y + Math.sin(a) * 24, 2.1, 'rgba(185, 205, 230, 0.6)');
    }
  }

  const dir = angleToDir(light.angle ?? 0);
  dot(ctx, light.x + dir.x * 24, light.y + dir.y * 24, 3.4, 'rgba(255, 245, 215, 0.96)');

  if (isJoy) {
    const arc = handleArc(light, {}, 28);
    const hp = handlePoint(light);

    // 方案 B 拖动时增加星盘扫描扇区光影
    if (themeId === 'b' && isDraggingHandle) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(light.x, light.y);
      for (const pt of arc) ctx.lineTo(pt.x, pt.y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(143, 245, 223, 0.08)';
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(arc[0].x, arc[0].y);
    for (const p of arc) ctx.lineTo(p.x, p.y);
    ctx.strokeStyle =
      themeId === 'c'
        ? 'rgba(8, 15, 23, 0.85)'
        : themeId === 'b'
        ? 'rgba(74, 200, 217, 0.22)'
        : 'rgba(150, 210, 255, 0.18)';
    ctx.lineWidth = themeId === 'c' ? 13 : 11;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.strokeStyle =
      themeId === 'c'
        ? 'rgba(212, 180, 124, 0.55)'
        : themeId === 'b'
        ? 'rgba(143, 245, 223, 0.62)'
        : 'rgba(200, 230, 255, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // 方案 B 量角刻度槽
    if (themeId === 'b') {
      const range = light.angleRange || JOYSTICK.defaultRange;
      ctx.save();
      ctx.strokeStyle = 'rgba(143, 245, 223, 0.42)';
      ctx.lineWidth = 1.1;
      for (let aDeg = range[0]; aDeg <= range[1]; aDeg += 15) {
        const rad = ((-aDeg) * Math.PI) / 180;
        const r0 = JOYSTICK.handleD - 10;
        const r1 = JOYSTICK.handleD + 10;
        ctx.beginPath();
        ctx.moveTo(light.x + Math.cos(rad) * r0, light.y + Math.sin(rad) * r0);
        ctx.lineTo(light.x + Math.cos(rad) * r1, light.y + Math.sin(rad) * r1);
        ctx.stroke();
      }
      ctx.restore();
    }

    dot(ctx, arc[0].x, arc[0].y, 3.4, themeId === 'c' ? '#D4B47C' : 'rgba(190, 225, 255, 0.7)');
    dot(ctx, arc[arc.length - 1].x, arc[arc.length - 1].y, 3.4, themeId === 'c' ? '#D4B47C' : 'rgba(190, 225, 255, 0.7)');
    for (const sa of light.snapAngles || []) {
      const ha = ((-sa) * Math.PI) / 180;
      dot(
        ctx,
        light.x + Math.cos(ha) * JOYSTICK.handleD,
        light.y + Math.sin(ha) * JOYSTICK.handleD,
        3.8,
        themeId === 'b' ? '#8FF5DF' : '#F3D4B0'
      );
    }

    const gest = tutorialStep && tutorialStep.gesture;
    if (gest && gest.id === light.id && gest.fromHandle && gest.targetAngle !== undefined) {
      const ta = ((-gest.targetAngle) * Math.PI) / 180;
      const tx = light.x + Math.cos(ta) * JOYSTICK.handleD;
      const ty = light.y + Math.sin(ta) * JOYSTICK.handleD;
      ctx.save();
      ctx.beginPath();
      ctx.arc(tx, ty, 20 + Math.sin(time * 4) * 2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(120, 255, 215, 0.88)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = themeId === 'c' ? 'rgba(212, 180, 124, 0.45)' : 'rgba(200, 230, 255, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(light.x, light.y);
    ctx.lineTo(hp.x, hp.y);
    ctx.stroke();
    ctx.restore();

    // 摇杆圆润手柄（彻底移除「拨」小字）
    if (themeId === 'c') {
      dot(ctx, hp.x + 2, hp.y + 4, 18, 'rgba(4, 8, 14, 0.65)');
      const kg = ctx.createRadialGradient(hp.x - 5, hp.y - 5, 2, hp.x, hp.y, 18);
      kg.addColorStop(0, '#FFF5E0');
      kg.addColorStop(0.55, '#D4B47C');
      kg.addColorStop(1, '#7D6036');
      dot(ctx, hp.x, hp.y, 17, kg);
      ctx.save();
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, 17, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 240, 208, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    } else {
      glowDot(
        ctx,
        hp.x,
        hp.y,
        15,
        themeId === 'b' ? 'rgba(143, 245, 223, 0.95)' : 'rgba(239, 204, 134, 0.96)',
        16
      );
      ctx.save();
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, 19, 0, Math.PI * 2);
      ctx.strokeStyle = themeId === 'b' ? 'rgba(232, 255, 255, 0.85)' : 'rgba(255, 240, 205, 0.8)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
      dot(ctx, hp.x, hp.y, 5, themeId === 'b' ? '#071A22' : '#141923');
    }

    // 角度读数平时隐藏，仅手指拨动摇杆时亮起浮标胶囊（字号 >= 20px）
    if (isDraggingHandle) {
      const degStr = `${Math.round(wrapAngle(light.angle ?? -90))}°`;
      ctx.save();
      roundRect(ctx, hp.x - 42, hp.y - 58, 84, 34, 17);
      ctx.fillStyle = 'rgba(8, 18, 28, 0.92)';
      ctx.fill();
      ctx.strokeStyle = themeId === 'b' ? '#8FF5DF' : '#EFCC86';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
      drawText(ctx, degStr, hp.x, hp.y - 40, 20, themeId === 'b' ? '#8FF5DF' : '#FFE6B3', 'center', 700);
    }
  }
}

/* ---------------- 粒子、涟漪与瞬态轻气泡 ---------------- */

function drawFx(ctx, s) {
  const fx = s.fx;
  if (!fx) return;

  for (const r of fx.rings) {
    const p = 1 - Math.max(0, r.life / r.maxLife);
    const radius = r.r0 + (r.r1 - r.r0) * p;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p);
    ctx.beginPath();
    ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = r.lineWidth * (1 - p * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  if (fx.particles.length) {
    ctx.save();
    ctx.globalCompositeOperation = addMode();
    for (const pt of fx.particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r * (0.5 + 0.5 * a), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (fx.bubble) {
    const b = fx.bubble;
    const a = Math.min(1, b.life / 0.25);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `600 20px ${FONT_UI}`;
    const bw = Math.min(340, ctx.measureText(b.text).width + 34);
    const bh = 38;
    roundRect(ctx, b.x - bw / 2, b.y - bh / 2, bw, bh, 19);
    ctx.fillStyle = 'rgba(10, 18, 28, 0.92)';
    ctx.fill();
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    drawText(ctx, b.text, b.x, b.y + 1, 20, b.color, 'center', 600);
  }
}

/* ---------------- HUD（安全区 y >= 104，热区 >= 84×84，字号 >= 20px） ---------------- */

function drawBackIcon(ctx, cx, cy, color) {
  ctx.save();
  // 2×2 光学选关宫格图标，直观传达「返回选关」
  const s = 8;
  const g = 4;
  const x0 = cx - s - g / 2;
  const y0 = cy - s - g / 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      roundRect(ctx, x0 + c * (s + g), y0 + r * (s + g), s, s, 2.5);
      if (r === 0 && c === 0) {
        ctx.fillStyle = color;
        ctx.fill();
      } else {
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawRestartIcon(ctx, cx, cy, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, 12, -Math.PI * 0.72, Math.PI * 0.85);
  ctx.stroke();
  const tipX = cx + Math.cos(-Math.PI * 0.72) * 12;
  const tipY = cy + Math.sin(-Math.PI * 0.72) * 12;
  ctx.beginPath();
  ctx.moveTo(tipX - 6, tipY - 2);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(tipX + 2, tipY + 6);
  ctx.stroke();
  ctx.restore();
}

function drawVennBadge(ctx, cx, cy) {
  ctx.save();
  const pts = [
    [cx, cy - 7, 'rgba(255, 77, 109, 0.88)'],
    [cx - 7, cy + 5, 'rgba(255, 228, 94, 0.88)'],
    [cx + 7, cy + 5, 'rgba(66, 184, 255, 0.88)'],
  ];
  for (const [px, py, col] of pts) {
    ctx.beginPath();
    ctx.arc(px, py, 9, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }
  ctx.restore();
}

function drawHud(ctx, s, time, themeId) {
  const ui = s.ui;
  const theme = getTheme(themeId);
  const fx = s.fx;

  // 左上选关钮（88×84 热区）
  drawThemeButton(ctx, ui.back, '', {
    themeId,
    variant: 'icon',
    press: fx ? fx.pressRatio('back', s.t) : 0,
    radius: 24,
  });
  drawBackIcon(ctx, ui.back.x + ui.back.w / 2, ui.back.y + ui.back.h / 2, theme.text);

  // 右上重来钮（88×84 热区）
  drawThemeButton(ctx, ui.restartBtn, '', {
    themeId,
    variant: 'icon',
    press: fx ? fx.pressRatio('restart', s.t) : 0,
    radius: 24,
  });
  drawRestartIcon(ctx, ui.restartBtn.x + ui.restartBtn.w / 2, ui.restartBtn.y + ui.restartBtn.h / 2, theme.text);

  // 中央标题与计时
  const c = s.clock;
  const timeText =
    c.limit > 0
      ? s.frozen
        ? `冻结 ${fmt(c.left)}`
        : `剩余 ${fmt(c.left)}`
      : fmt(c.elapsed);
  const timeCol =
    c.limit > 0
      ? s.frozen
        ? theme.accent
        : c.left <= 5
        ? theme.warn
        : theme.sub
      : theme.sub;

  if (themeId === 'c') {
    // 方案 C：关卡名已刻在石板顶边黄铜铭牌上，顶部中央仅呈现简洁计时胶囊
    ctx.save();
    roundRect(ctx, W / 2 - 110, 120, 220, 40, 20);
    ctx.fillStyle = 'rgba(18, 30, 44, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 180, 124, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    drawText(ctx, timeText, W / 2, 141, 21, timeCol, 'center', 600);
  } else if (themeId === 'b') {
    // 方案 B：悬浮星夜玻璃胶囊
    ctx.save();
    cutCornerRect(ctx, 130, 110, 460, 70, 12);
    ctx.fillStyle = 'rgba(10, 25, 38, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(143, 245, 223, 0.24)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    fitText(
      ctx,
      `${String(s.index + 1).padStart(2, '0')}/${s.levels.length} · ${s.level.name}`,
      W / 2,
      132,
      24,
      430,
      theme.text,
      'center',
      700,
      FONT_UI
    );
    drawText(ctx, timeText, W / 2, 162, 20, timeCol, 'center', 600);
  } else {
    // 方案 A：极简单行标题 + 紧凑计时
    fitText(
      ctx,
      `${String(s.index + 1).padStart(2, '0')} ${s.level.name}`,
      W / 2,
      128,
      28,
      450,
      theme.text,
      'center',
      650,
      FONT_TITLE
    );
    drawText(ctx, timeText, W / 2, 162, 21, timeCol, 'center', 600);
  }

  // 3 秒保持进度条（三套各自位置与视觉语义）
  if (s.hold > 0 || (s.result && s.result.allLit)) {
    const ratio = Math.max(0, Math.min(1, s.hold / s.holdTarget));
    const grace = s.inHoldGrace;
    if (themeId === 'c') {
      // glyph-garden 式盘底 5px 暖金细轨
      const gx = 36;
      const gw = W - 72;
      const gy = 1138;
      ctx.save();
      roundRect(ctx, gx, gy, gw, 6, 3);
      ctx.fillStyle = '#223A44';
      ctx.fill();
      roundRect(ctx, gx, gy, Math.max(6, gw * ratio), 6, 3);
      ctx.fillStyle = grace ? `rgba(255, 162, 77, ${0.55 + Math.sin(time * 16) * 0.35})` : '#F3D4B0';
      ctx.fill();
      ctx.restore();
    } else {
      const fy = 192;
      const fx0 = 24;
      const fw = W - 48;
      const fh = themeId === 'b' ? 3 : 4;
      ctx.save();
      roundRect(ctx, fx0, fy, fw, fh, 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      roundRect(ctx, fx0, fy, Math.max(4, fw * ratio), fh, 2);
      ctx.fillStyle = grace
        ? `rgba(255, 175, 110, ${0.55 + Math.sin(time * 16) * 0.35})`
        : themeId === 'b'
        ? '#8FF5DF'
        : '#EFCC86';
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawBottomBar(ctx, s, themeId) {
  const ui = s.ui;
  const theme = getTheme(themeId);
  const fx = s.fx;

  // 左下极轻量方案切换徽章
  drawThemeButton(ctx, ui.themeCycleBtn, theme.label, {
    themeId,
    variant: 'secondary',
    press: fx ? fx.pressRatio('themeCycle', s.t) : 0,
    fontSize: 20,
    radius: 22,
  });

  // 方案 A 混色/滤镜关在底部中心显示 3 枚极简色点（无长文本公式）
  if (themeId === 'a' && sceneColorMode(s.active || s.scene) !== 'none') {
    const dots = [COLOR.RED, COLOR.YELLOW, COLOR.BLUE];
    for (let i = 0; i < dots.length; i++) {
      glowDot(ctx, W / 2 + (i - 1) * 32, 1198, 6.5, themeColorCss('a', dots[i], 0.92), 10);
    }
  }

  // 右下轻帮助 / 混色图例按钮
  drawThemeButton(ctx, ui.helperBtn, themeId === 'b' ? '' : themeId === 'c' ? 'ⓘ' : '?', {
    themeId,
    variant: 'secondary',
    press: fx ? fx.pressRatio('helper', s.t) : 0,
    fontSize: 26,
    radius: 24,
  });
  if (themeId === 'b') {
    drawVennBadge(ctx, ui.helperBtn.x + ui.helperBtn.w / 2, ui.helperBtn.y + ui.helperBtn.h / 2);
  }

  if (s.helperOpen) {
    const pop = ui.helperPopover;
    ctx.save();
    roundRect(ctx, pop.x, pop.y, pop.w, pop.h, 20);
    ctx.fillStyle = theme.panel;
    ctx.fill();
    ctx.strokeStyle = theme.panelBorder;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    if (themeId === 'b') {
      drawText(ctx, 'RYB 光学混色图谱', W / 2, pop.y + 34, 22, theme.accent, 'center', 700);
      const eqs = [
        [COLOR.RED, COLOR.BLUE, COLOR.PURPLE, '紫'],
        [COLOR.RED, COLOR.YELLOW, COLOR.ORANGE, '橙'],
        [COLOR.YELLOW, COLOR.BLUE, COLOR.GREEN, '绿'],
      ];
      eqs.forEach(([c1, c2, res], i) => {
        const ex = pop.x + 114 + i * 194;
        const ey = pop.y + 92;
        dot(ctx, ex - 42, ey, 11, themeColorCss('b', c1, 0.95));
        drawText(ctx, '+', ex - 20, ey, 20, theme.text, 'center', 700);
        dot(ctx, ex + 2, ey, 11, themeColorCss('b', c2, 0.95));
        drawText(ctx, '=', ex + 24, ey, 20, theme.text, 'center', 700);
        dot(ctx, ex + 46, ey, 12, themeColorCss('b', res, 0.98));
      });
      if (s.level.hint) {
        fitText(ctx, s.level.hint, W / 2, pop.y + 138, 20, pop.w - 44, theme.sub, 'center', 500);
      }
    } else {
      drawText(ctx, '光学手记', W / 2, pop.y + 36, 22, theme.gold, 'center', 700);
      fitText(
        ctx,
        s.level.hint || '拖动光学元件，使光路照亮全部水晶并稳住 3 秒。',
        W / 2,
        pop.y + 102,
        21,
        pop.w - 48,
        theme.text,
        'center',
        500
      );
    }
  }
}

/* ---------------- 教学手势引导（矢量解剖白手 + 20px+ Toast） ---------------- */

function findTarget(s, gesture) {
  if (!gesture || !gesture.id) return null;
  const scene = s.active || s.scene;
  for (const list of [scene.lights, scene.prisms, scene.filters, scene.combiners, scene.gates, scene.crystals]) {
    const hit = (list || []).find((x) => x.id === gesture.id);
    if (hit) {
      if (gesture.fromHandle && hit.joystick) {
        return { light: hit, point: handlePoint(hit) };
      }
      return { light: null, point: { x: hit.x, y: hit.y } };
    }
  }
  return null;
}

function drawToast(ctx, str, isWarn, themeId) {
  if (!str) return;
  const theme = getTheme(themeId);
  ctx.save();
  ctx.font = `600 21px ${FONT_UI}`;
  const maxW = W - 64;
  const tw = Math.min(maxW - 44, ctx.measureText(str).width);
  const w = Math.min(maxW, tw + 48);
  const x = (W - w) / 2;
  const y = 208;
  roundRect(ctx, x, y, w, 46, 23);
  ctx.fillStyle = isWarn ? 'rgba(42, 16, 16, 0.92)' : theme.panel;
  ctx.fill();
  ctx.strokeStyle = isWarn ? 'rgba(255, 135, 115, 0.65)' : theme.panelBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  fitText(
    ctx,
    str,
    W / 2,
    y + 24,
    21,
    maxW - 36,
    isWarn ? '#FFD0C4' : theme.text,
    'center',
    600
  );
}

function drawTutorialAndFeedback(ctx, s, time, themeId) {
  if (s.phase !== 'play') return;

  const hasFeedback = s.t < s.feedbackUntil && s.feedbackToast;
  if (!s.tutorial) {
    if (hasFeedback) drawToast(ctx, s.feedbackToast, true, themeId);
    return;
  }

  const view = tutorialView(s.tutorial);
  if (view.done || (s.result && s.result.allLit && s.embedded)) {
    if (hasFeedback) drawToast(ctx, s.feedbackToast, true, themeId);
    return;
  }

  const hideGuides = !!s.drag || !!(s.result && s.result.allLit);

  if (!hideGuides) {
    for (const zone of view.dashedZones) {
      const r = (zone.r || zone.snapRadius || 30) * (1 + Math.sin(time * 3) * 0.04);
      ctx.save();
      ctx.beginPath();
      ctx.arc(zone.x, zone.y, r, 0, Math.PI * 2);
      ctx.fillStyle = themeId === 'b' ? 'rgba(143, 245, 223, 0.08)' : 'rgba(124, 240, 196, 0.08)';
      ctx.fill();
      ctx.setLineDash([7, 6]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = themeId === 'b' ? 'rgba(143, 245, 223, 0.80)' : 'rgba(124, 240, 196, 0.78)';
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    if (view.gesture) {
      const target = findTarget(s, view.gesture);
      if (target) {
        const cycle = (time * 0.72) % 1;
        let prog = 0;
        let alpha = 0.82;
        if (cycle < 0.14) {
          prog = 0;
          alpha = (cycle / 0.14) * 0.82;
        } else if (cycle < 0.72) {
          const u = (cycle - 0.14) / 0.58;
          prog = u * u * (3 - 2 * u);
        } else if (cycle < 0.9) {
          prog = 1;
        } else {
          prog = 1;
          alpha = (1 - (cycle - 0.9) / 0.1) * 0.82;
        }

        if (view.gesture.fromHandle && target.light && view.gesture.targetAngle !== undefined) {
          const L = target.light;
          const a0 = wrapAngle(-(L.angle ?? -90));
          const a1 = wrapAngle(-view.gesture.targetAngle);
          const diff = wrapAngle(a1 - a0);
          const curDeg = a0 + diff * prog;
          const curRad = (curDeg * Math.PI) / 180;
          const hx = L.x + Math.cos(curRad) * JOYSTICK.handleD;
          const hy = L.y + Math.sin(curRad) * JOYSTICK.handleD;
          const tangent = curRad + (diff >= 0 ? Math.PI / 2 : -Math.PI / 2);
          drawVectorHand(ctx, hx, hy, tangent, alpha, themeId);
        } else if (view.gesture.to) {
          const from = target.point;
          const to = view.gesture.to;
          if (Math.hypot(to.x - from.x, to.y - from.y) > 4) {
            const px = from.x + (to.x - from.x) * prog;
            const py = from.y + (to.y - from.y) * prog;
            const angle = Math.atan2(to.y - from.y, to.x - from.x);

            ctx.save();
            ctx.globalAlpha = 0.52;
            ctx.strokeStyle = themeId === 'b' ? 'rgba(143, 245, 223, 0.72)' : 'rgba(239, 204, 134, 0.65)';
            ctx.lineWidth = themeId === 'b' ? 2.4 : 1.6;
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            if (themeId === 'b') ctx.lineTo(px, py);
            else {
              ctx.setLineDash([4, 7]);
              ctx.lineTo(to.x, to.y);
            }
            ctx.stroke();
            ctx.restore();

            drawVectorHand(ctx, px, py, angle, alpha, themeId);
            if (prog > 0.92) {
              ctx.save();
              ctx.globalAlpha = alpha * 0.7;
              ctx.beginPath();
              ctx.arc(to.x, to.y, 20 + (1 - alpha) * 14, 0, Math.PI * 2);
              ctx.strokeStyle = 'rgba(124, 240, 196, 0.88)';
              ctx.lineWidth = 1.8;
              ctx.stroke();
              ctx.restore();
            }
          }
        }
      }
    }
  }

  if (hasFeedback) drawToast(ctx, s.feedbackToast, true, themeId);
  else if (view.toast) {
    const label = view.total > 1 ? `${view.index + 1}/${view.total} · ${view.toast}` : view.toast;
    drawToast(ctx, label, false, themeId);
  }
}

/* ---------------- 三套差异化 V2 选关中心 ---------------- */

function drawMechanismIcon(ctx, chapterId, cx, cy, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  if (chapterId === 'prism') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx + 13, cy + 10);
    ctx.lineTo(cx - 13, cy + 10);
    ctx.closePath();
    ctx.stroke();
  } else if (chapterId === 'filter') {
    ctx.beginPath();
    ctx.arc(cx - 4, cy, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 5, cy, 9, 0, Math.PI * 2);
    ctx.stroke();
  } else if (chapterId === 'gate') {
    roundRect(ctx, cx - 9, cy - 2, 18, 12, 3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - 4, 6, Math.PI, 0);
    ctx.stroke();
  } else if (chapterId === 'aim') {
    ctx.beginPath();
    ctx.arc(cx, cy - 3, 12, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    dot(ctx, cx, cy + 9, 4, color);
  } else {
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      const px = cx + Math.cos(a) * 12;
      const py = cy + Math.sin(a) * 12;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

function drawThemeSwitcher(ctx, su, s, themeId) {
  const theme = getTheme(themeId);
  const track = su.themeTrack;
  ctx.save();
  roundRect(ctx, track.x, track.y, track.w, track.h, 22);
  ctx.fillStyle = themeId === 'c' ? 'rgba(14, 24, 34, 0.92)' : 'rgba(10, 18, 28, 0.86)';
  ctx.fill();
  ctx.strokeStyle = theme.panelBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  for (const tab of su.themeTabs) {
    const info = BEAM_THEMES[tab.id];
    const active = tab.active;
    ctx.save();
    roundRect(ctx, tab.x, tab.y, tab.w, tab.h, 18);
    if (active) {
      ctx.fillStyle = theme.cta;
      ctx.fill();
    }
    ctx.restore();
    fitText(
      ctx,
      info.label,
      tab.x + tab.w / 2,
      tab.y + tab.h / 2 + 1,
      22,
      tab.w - 16,
      active ? theme.ctaText : theme.sub,
      'center',
      active ? 700 : 500
    );
  }
}

function drawBeamSelect(ctx, s, time, themeId) {
  const su = s.selectUi;
  const theme = getTheme(themeId);
  const fx = s.fx;

  // 顶部栏（避开微信胶囊安全区 y >= 104）
  drawThemeButton(ctx, su.classicHome, '‹ 经典', {
    themeId,
    variant: 'secondary',
    press: fx ? fx.pressRatio('classicHome', s.t) : 0,
    fontSize: 21,
    radius: 22,
  });

  if (themeId === 'a') {
    drawText(ctx, '光学新章', W / 2, 134, 40, theme.text, 'center', 700, FONT_TITLE);
    ctx.fillStyle = theme.gold;
    ctx.fillRect(W / 2 - 32, 166, 64, 1.5);
    drawText(ctx, `${s.clearedCount}/${s.levels.length}`, W - 34, 146, 22, theme.gold, 'right', 600);
  } else if (themeId === 'b') {
    drawText(ctx, '星曜光学局', W / 2, 132, 36, theme.text, 'center', 700, FONT_UI);
    drawText(ctx, `★ ${s.totalStars}/${s.levels.length * 3}`, W - 34, 144, 22, theme.gold, 'right', 700);
    drawText(ctx, `已校准 ${s.clearedCount}/${s.levels.length} 组光路`, W / 2, 170, 20, theme.sub, 'center', 500);
  } else {
    drawText(ctx, '光学图鉴', W / 2, 134, 40, theme.text, 'center', 700, FONT_TITLE);
    drawText(ctx, `${s.clearedCount}/${s.levels.length} 已典藏`, W - 32, 146, 20, theme.brass, 'right', 600);
    ctx.fillStyle = theme.brass;
    ctx.fillRect(W / 2 - 34, 168, 68, 2);
  }

  // 分段式方案切换条 A 月影 | B 星曜 | C 琉璃
  drawThemeSwitcher(ctx, su, s, themeId);

  // 5 章分页控制栏
  if (themeId === 'b') {
    // 方案 B：5 星座发光节点串联进度条
    ctx.save();
    const first = su.chapters[0];
    const last = su.chapters[su.chapters.length - 1];
    ctx.strokeStyle = 'rgba(74, 200, 217, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(first.x + first.w / 2, first.y + 28);
    ctx.lineTo(last.x + last.w / 2, last.y + 28);
    ctx.stroke();
    ctx.restore();

    for (const ch of su.chapters) {
      const cx = ch.x + ch.w / 2;
      const cy = ch.y + 28;
      const done = ch.cleared === ch.count;
      const meta = CHAPTER_META[ch.id] || { short: ch.name };
      ctx.save();
      if (ch.active) {
        ctx.beginPath();
        ctx.arc(cx, cy, 24 + Math.sin(time * 3) * 1.5, 0, Math.PI * 2);
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(cx, cy, ch.active ? 16 : 13, 0, Math.PI * 2);
      ctx.fillStyle = ch.active ? theme.accent : done ? theme.gold : '#0F2536';
      ctx.fill();
      ctx.strokeStyle = ch.active ? '#ECF9F4' : 'rgba(143, 245, 223, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      drawText(
        ctx,
        String(ch.chapterIndex + 1),
        cx,
        cy + 1,
        20,
        ch.active || done ? '#071A22' : theme.text,
        'center',
        700
      );
      drawText(
        ctx,
        meta.short,
        cx,
        ch.y + 70,
        20,
        ch.active ? theme.accent : theme.sub,
        'center',
        ch.active ? 700 : 500
      );
    }
  } else if (themeId === 'c') {
    for (const ch of su.chapters) {
      const meta = CHAPTER_META[ch.id] || { short: ch.name };
      const active = ch.active;
      ctx.save();
      // 物理书签底座厚度
      roundRect(ctx, ch.x, ch.y + (active ? 3 : 2), ch.w, ch.h, 12);
      ctx.fillStyle = '#070E15';
      ctx.fill();
      roundRect(ctx, ch.x, ch.y, ch.w, ch.h, 12);
      ctx.fillStyle = active ? 'rgba(34, 52, 70, 0.96)' : 'rgba(18, 30, 42, 0.92)';
      ctx.fill();
      ctx.strokeStyle = active ? theme.brass : 'rgba(212, 180, 124, 0.22)';
      ctx.lineWidth = active ? 1.8 : 1;
      ctx.stroke();
      // 书签顶部黄铜卡条
      if (active) {
        roundRect(ctx, ch.x + 18, ch.y + 4, ch.w - 36, 4, 2);
        ctx.fillStyle = theme.brass;
        ctx.fill();
      }
      ctx.restore();

      drawText(
        ctx,
        meta.short,
        ch.x + ch.w / 2,
        ch.y + 34,
        22,
        active ? theme.gold : theme.text,
        'center',
        active ? 700 : 600,
        FONT_TITLE
      );
      drawText(
        ctx,
        `${ch.cleared}/${ch.count}`,
        ch.x + ch.w / 2,
        ch.y + 66,
        20,
        ch.cleared === ch.count ? theme.jade : theme.sub,
        'center',
        500
      );
    }
  } else {
    for (const ch of su.chapters) {
      const meta = CHAPTER_META[ch.id] || { short: ch.name };
      const active = ch.active;
      ctx.save();
      roundRect(ctx, ch.x, ch.y, ch.w, ch.h, 20);
      ctx.fillStyle = active ? 'rgba(239, 204, 134, 0.16)' : theme.secondary;
      ctx.fill();
      ctx.strokeStyle = active ? theme.gold : theme.panelBorder;
      ctx.lineWidth = active ? 1.8 : 1;
      ctx.stroke();
      ctx.restore();

      drawText(
        ctx,
        meta.short,
        ch.x + ch.w / 2,
        ch.y + 30,
        22,
        active ? theme.gold : theme.text,
        'center',
        active ? 700 : 600
      );
      drawText(
        ctx,
        `${ch.cleared}/${ch.count}`,
        ch.x + ch.w / 2,
        ch.y + 64,
        20,
        ch.cleared === ch.count ? theme.success : theme.sub,
        'center',
        500
      );
    }
  }

  // 当前章标题行
  const activeCh = su.chapters[s.selectedChapter] || su.chapters[0];
  if (activeCh) {
    fitText(
      ctx,
      `${activeCh.name}  ·  ${activeCh.desc}`,
      W / 2,
      424,
      22,
      W - 64,
      themeId === 'b' ? theme.accent : theme.sub,
      'center',
      600
    );
  }

  // 3–4 张大卡（三套各自结构迥异）
  for (const card of su.cards) {
    const lv = card.level;
    const cleared = s.isCleared(lv.id);
    const best = s.levelBestTime(lv.id);
    const stars = s.levelStars(lv.id);
    const isTut = lv.timeLimit === 0;

    if (themeId === 'a') {
      // 方案 A：1 列宽敞列表大卡（大关号 + 矢量图标 + 宋体/黑体大字 + 金色 ✓）
      ctx.save();
      roundRect(ctx, card.x, card.y, card.w, card.h, 22);
      ctx.fillStyle = cleared ? 'rgba(22, 38, 52, 0.92)' : theme.panel;
      ctx.fill();
      ctx.strokeStyle = cleared ? 'rgba(124, 240, 196, 0.48)' : theme.panelBorder;
      ctx.lineWidth = cleared ? 1.8 : 1.1;
      ctx.stroke();
      ctx.restore();

      // 左侧图标徽章
      const bx = card.x + 22;
      const by = card.y + card.h / 2 - 34;
      ctx.save();
      roundRect(ctx, bx, by, 68, 68, 18);
      ctx.fillStyle = cleared ? 'rgba(239, 204, 134, 0.14)' : 'rgba(142, 232, 248, 0.08)';
      ctx.fill();
      ctx.strokeStyle = cleared ? 'rgba(239, 204, 134, 0.42)' : 'rgba(142, 232, 248, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
      drawMechanismIcon(ctx, lv.chapter, bx + 34, by + 34, cleared ? theme.gold : theme.accent);

      drawText(ctx, `${String(card.index + 1).padStart(2, '0')} · ${lv.name}`, card.x + 112, card.y + card.h / 2 - 18, 28, theme.text, 'left', 700, FONT_TITLE);
      drawText(ctx, lv.tag || (isTut ? '渐进教学' : '进阶挑战'), card.x + 112, card.y + card.h / 2 + 22, 20, theme.sub, 'left', 500);

      if (cleared) {
        drawText(ctx, '✓ 已点亮', card.x + card.w - 28, card.y + card.h / 2 - 16, 22, theme.success, 'right', 700);
        drawText(ctx, fmt(best), card.x + card.w - 28, card.y + card.h / 2 + 20, 20, theme.gold, 'right', 600);
      } else {
        drawText(
          ctx,
          lv.timeLimit > 0 ? `限时 ${lv.timeLimit}s` : '自由探索',
          card.x + card.w - 28,
          card.y + card.h / 2,
          21,
          lv.timeLimit > 0 ? theme.gold : theme.accent,
          'right',
          600
        );
      }
    } else if (themeId === 'b') {
      // 方案 B：2×2 星系编号切角大卡 + parTime 三星勋章
      const meta = CHAPTER_META[lv.chapter] || { code: 'OPTICS' };
      ctx.save();
      cutCornerRect(ctx, card.x, card.y, card.w, card.h, 16);
      ctx.fillStyle = cleared ? 'rgba(14, 38, 54, 0.94)' : theme.panel;
      ctx.fill();
      ctx.strokeStyle = cleared ? 'rgba(143, 245, 223, 0.65)' : theme.panelBorder;
      ctx.lineWidth = cleared ? 1.8 : 1.2;
      ctx.stroke();
      ctx.restore();

      const eyebrow = `${String(card.index + 1).padStart(2, '0')} / ${meta.code}`;
      drawText(ctx, eyebrow, card.x + 22, card.y + 34, 20, theme.accent, 'left', 700);
      drawText(
        ctx,
        lv.timeLimit > 0 ? `${lv.timeLimit}s` : '教学',
        card.x + card.w - 22,
        card.y + 34,
        20,
        lv.timeLimit > 0 ? theme.gold : theme.sub,
        'right',
        600
      );

      fitText(ctx, lv.name, card.x + card.w / 2, card.y + 114, 30, card.w - 36, theme.text, 'center', 700);
      drawText(ctx, lv.tag || '', card.x + card.w / 2, card.y + 158, 20, theme.sub, 'center', 500);

      // 3 颗星章
      const sy = card.y + 208;
      for (let k = 0; k < 3; k++) {
        const sx = card.x + card.w / 2 + (k - 1) * 42;
        const litStar = cleared && k < stars;
        drawStar(
          ctx,
          sx,
          sy,
          14,
          6.5,
          litStar ? theme.gold : 'rgba(14, 34, 50, 0.9)',
          litStar ? '#FFF2CC' : 'rgba(143, 245, 223, 0.32)',
          1.4
        );
      }

      drawText(
        ctx,
        cleared ? `最佳 ${fmt(best)}` : `标准 ${lv.parTime || 20}s`,
        card.x + card.w / 2,
        card.y + 250,
        20,
        cleared ? theme.accent : theme.muted,
        'center',
        600
      );
    } else {
      // 方案 C：2×2 精装立式图鉴大卡 + 上半部 1:6 实时代码微缩石板拓扑与光路预览
      ctx.save();
      roundRect(ctx, card.x + 2, card.y + 5, card.w, card.h, 18);
      ctx.fillStyle = 'rgba(4, 8, 14, 0.58)';
      ctx.fill();
      roundRect(ctx, card.x, card.y, card.w, card.h, 18);
      ctx.fillStyle = theme.panel;
      ctx.fill();
      ctx.strokeStyle = cleared ? 'rgba(139, 227, 208, 0.55)' : theme.panelBorder;
      ctx.lineWidth = cleared ? 1.8 : 1.2;
      ctx.stroke();
      ctx.restore();

      const thumbRect = { x: card.x + 14, y: card.y + 14, w: card.w - 28, h: 174 };
      drawLevelThumb(ctx, lv, thumbRect, {
        cleared,
        solvedRays: s.levelSavedRays(lv.id),
        themeId: 'c',
      });

      fitText(
        ctx,
        `${String(card.index + 1).padStart(2, '0')} ${lv.name}`,
        card.x + card.w / 2,
        card.y + 218,
        25,
        card.w - 28,
        theme.text,
        'center',
        700,
        FONT_TITLE
      );
      drawText(
        ctx,
        cleared ? `✓ ${fmt(best)}` : lv.tag || (isTut ? '教学引导' : `限时 ${lv.timeLimit}s`),
        card.x + card.w / 2,
        card.y + 256,
        20,
        cleared ? theme.jade : theme.sub,
        'center',
        600
      );
    }
  }

  // 底部唯一高对比主 CTA
  const nextIdx = s.nextPlayableIndex();
  const nextLv = s.levels[nextIdx];
  const ctaLabel =
    themeId === 'b'
      ? `启动第 ${nextIdx + 1} 关 · ${nextLv.name}`
      : themeId === 'c'
      ? `翻开第 ${nextIdx + 1} 关 · ${nextLv.name}`
      : `▶ 继续体验 · 第 ${nextIdx + 1} 关 ${nextLv.name}`;
  drawThemeButton(ctx, su.startFirst, ctaLabel, {
    themeId,
    variant: 'primary',
    press: fx ? fx.pressRatio('startFirst', s.t) : 0,
    fontSize: 27,
    radius: themeId === 'c' ? 20 : 28,
  });
}

/* ---------------- 结算弹窗（规范 3 按钮层级 + 各自灵魂特色） ---------------- */

function drawWin(ctx, s, themeId) {
  const theme = getTheme(themeId);
  const fx = s.fx;
  const k = Math.min(1, (s.t - s.winAt) / 0.35);
  const info = s.winInfo || { level: s.level.name, time: s.elapsed, stars: 3, isNewRecord: false };

  ctx.save();
  ctx.fillStyle = `rgba(4, 7, 12, ${0.78 * k})`;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // 方案 B 过关全屏径向光谱冲刷波
  if (themeId === 'b' && fx && fx.winWaveT > 0 && fx.winWaveT < 1.2 && fx.winOrigin) {
    const p = fx.winWaveT / 1.2;
    ctx.save();
    ctx.globalCompositeOperation = addMode();
    ctx.globalAlpha = Math.max(0, 0.32 * (1 - p));
    const grad = ctx.createRadialGradient(
      fx.winOrigin.x,
      fx.winOrigin.y,
      p * 80,
      fx.winOrigin.x,
      fx.winOrigin.y,
      80 + p * 820
    );
    grad.addColorStop(0, 'rgba(143, 245, 223, 0)');
    grad.addColorStop(0.55, 'rgba(143, 245, 223, 0.65)');
    grad.addColorStop(0.8, 'rgba(199, 139, 255, 0.45)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // 弹窗主体卡片
  const cardX = 72;
  const cardY = themeId === 'c' ? 250 : 340;
  const cardW = W - 144;
  const cardH = themeId === 'c' ? 726 : 636;

  ctx.save();
  if (themeId === 'b') {
    cutCornerRect(ctx, cardX, cardY, cardW, cardH, 20);
  } else {
    roundRect(ctx, cardX, cardY, cardW, cardH, 28);
  }
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.strokeStyle = theme.panelBorder;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  if (themeId === 'a') {
    // 方案 A：诗意宋体大标题 + 65px×1px 金线 + 耗时明细
    drawText(ctx, s.hasNext ? '光落成章' : '万象归光', W / 2, 418, 48, theme.text, 'center', 700, FONT_TITLE);
    ctx.fillStyle = theme.gold;
    ctx.fillRect(W / 2 - 32, 456, 64, 1.5);
    drawText(ctx, `第 ${s.index + 1}/${s.levels.length} 关 · ${info.level}`, W / 2, 502, 24, theme.sub, 'center', 600);
    drawText(
      ctx,
      `用时 ${fmt(info.time)}  ·  稳态保持 ${s.holdTarget.toFixed(1)}s`,
      W / 2,
      548,
      22,
      theme.gold,
      'center',
      600
    );
    if (info.isNewRecord) {
      drawText(ctx, '✦ 刷新本关最佳用时', W / 2, 594, 20, theme.success, 'center', 600);
    }
  } else if (themeId === 'b') {
    // 方案 B：三星勋章 + 破纪录提示 + parTime 对比
    drawText(ctx, 'OBSERVATORY LOG', W / 2, 386, 20, theme.accent, 'center', 700);
    drawText(ctx, s.hasNext ? '光路校准完成' : '全星系贯通', W / 2, 434, 42, theme.text, 'center', 700);
    for (let i = 0; i < 3; i++) {
      const sx = W / 2 + (i - 1) * 76;
      const sy = 508;
      const lit = i < (info.stars || 3);
      drawStar(
        ctx,
        sx,
        sy,
        28,
        13,
        lit ? theme.gold : 'rgba(12, 30, 45, 0.9)',
        lit ? '#FFF2CC' : 'rgba(143, 245, 223, 0.35)',
        2
      );
    }
    if (info.isNewRecord) {
      ctx.save();
      roundRect(ctx, W / 2 - 86, 558, 172, 36, 18);
      ctx.fillStyle = 'rgba(255, 216, 138, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 216, 138, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
      drawText(ctx, '★ 破纪录！', W / 2, 577, 20, theme.gold, 'center', 700);
    }
    drawText(
      ctx,
      `耗时 ${fmt(info.time)}  ·  三星标准 ${s.level.parTime || 20}s`,
      W / 2,
      628,
      22,
      theme.sub,
      'center',
      600
    );
  } else {
    // 方案 C：典藏通关卡片 —— 内嵌通关瞬间 1:6 缩略光路快照
    drawText(ctx, '典藏通关卡片', W / 2, 294, 24, theme.brass, 'center', 700, FONT_TITLE);
    const snapRect = { x: 118, y: 332, w: W - 236, h: 256 };
    const snap = s.winSnapshot || {};
    drawLevelThumb(ctx, s.level, snapRect, {
      cleared: true,
      activeScene: snap.scene || s.active,
      activeRays: snap.rays || (s.result && s.result.rays) || [],
      themeId: 'c',
    });
    drawText(
      ctx,
      `${String(s.index + 1).padStart(2, '0')} · ${info.level}`,
      W / 2,
      626,
      30,
      theme.text,
      'center',
      700,
      FONT_TITLE
    );
    drawText(
      ctx,
      `用时 ${fmt(info.time)}  ·  ${info.stars === 3 ? '完美折射' : '优雅通关'}`,
      W / 2,
      670,
      22,
      theme.jade,
      'center',
      600
    );
  }

  // 统一 3 按钮层级：主 CTA + 实框再玩 + 实框选关/首页（绝无无框字或重复入口）
  const ui = s.ui;
  drawThemeButton(ctx, ui.next, s.hasNext ? '下一关' : '全部通关 · V2 选关', {
    themeId,
    variant: 'primary',
    press: fx ? fx.pressRatio('modal:next', s.t) : 0,
    fontSize: s.hasNext ? 26 : 24,
    radius: themeId === 'c' ? 20 : 28,
  });
  drawThemeButton(ctx, ui.retry, '再玩一次', {
    themeId,
    variant: 'secondary',
    press: fx ? fx.pressRatio('modal:retry', s.t) : 0,
    fontSize: 22,
    radius: themeId === 'c' ? 18 : 24,
  });
  drawThemeButton(ctx, ui.secondaryNav, s.hasNext ? 'V2 选关' : '经典首页', {
    themeId,
    variant: 'secondary',
    press: fx ? fx.pressRatio('modal:secondary', s.t) : 0,
    fontSize: 22,
    radius: themeId === 'c' ? 18 : 24,
  });
}

function drawFail(ctx, s, themeId) {
  const theme = getTheme(themeId);
  const fx = s.fx;

  ctx.save();
  ctx.fillStyle = 'rgba(4, 7, 12, 0.78)';
  ctx.fillRect(0, 0, W, H);
  if (themeId === 'b') cutCornerRect(ctx, 72, 420, W - 144, 540, 20);
  else roundRect(ctx, 72, 420, W - 144, 540, 28);
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 130, 110, 0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  drawText(
    ctx,
    '时间到',
    W / 2,
    510,
    44,
    theme.warn,
    'center',
    700,
    themeId === 'b' ? FONT_UI : FONT_TITLE
  );
  drawText(ctx, `${s.level.name} · 再调一次光路`, W / 2, 578, 22, theme.sub, 'center', 500);

  const ui = s.ui;
  drawThemeButton(ctx, ui.failRetry, '再试一次', {
    themeId,
    variant: 'primary',
    press: fx ? fx.pressRatio('modal:next', s.t) : 0,
    fontSize: 26,
    radius: themeId === 'c' ? 20 : 28,
  });
  drawThemeButton(ctx, ui.selectFromModal, 'V2 选关', {
    themeId,
    variant: 'secondary',
    press: fx ? fx.pressRatio('modal:retry', s.t) : 0,
    fontSize: 22,
    radius: themeId === 'c' ? 18 : 24,
  });
  drawThemeButton(ctx, ui.home, '经典首页', {
    themeId,
    variant: 'secondary',
    press: fx ? fx.pressRatio('modal:secondary', s.t) : 0,
    fontSize: 22,
    radius: themeId === 'c' ? 18 : 24,
  });
}

/* ---------------- 主绘制入口 ---------------- */

/**
 * 主线嵌入式纯棋盘渲染（锁定方案 A「月影」）：
 * 只绘制画板框、滑轨、障碍/门、光束、元件、提示落点环、FX、引导手势与短 Toast；
 * HUD、3 秒保持进度条、底部 5 键交互栏、选关与结算均由 src/render.js 统一绘制。
 */
export function drawBeamPlayfield(ctx, s, time, opts = {}) {
  if (!s) return;
  const clean = !!(opts && opts.clean);
  const frozenWin = clean || s.phase === 'win';
  const themeId = 'a';
  const scene = s.active || s.scene;
  const result = s.result || { rays: [], crystals: [], gates: [], combiners: [] };
  const dragId = clean ? null : (s.drag ? s.drag.id : null);
  const preview = !clean && !!s.drag;
  const view = s.tutorial ? tutorialView(s.tutorial) : null;
  const tutStep = !clean && view && !view.done && !(s.result && s.result.allLit) ? view.step : null;
  const holdRatio = clean ? 0 : (s.hold > 0 ? Math.max(0, Math.min(1, s.hold / s.holdTarget)) : 0);

  if (!clean) {
    ctx.save();
    ctx.translate(BEAM_FRAME.cx, BEAM_FRAME.dy0);
    ctx.scale(BEAM_FRAME.scale, BEAM_FRAME.scale);
    ctx.translate(-BEAM_FRAME.cx, -BEAM_FRAME.sy0);
  }
  try {
    if (!clean) drawPlayboardFrame(ctx, s, themeId);

  // 动态挡板轨道虚线预览（始终在挡板本体下方）
  for (const m of scene.movers || []) {
    if (!m.path || m.path.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = 'rgba(150, 210, 232, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 8]);
    ctx.beginPath();
    m.path.forEach((p, idx) => (idx ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(150, 210, 232, 0.35)';
    for (const p of m.path) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 提示模式：按阶段高亮推荐落点 move 圆 + angle 摇杆目标角
  if (!clean && s.hintRings && s.phase === 'play') {
    const targets = s.activeHintTargets ? s.activeHintTargets() : { moves: [], angles: [] };
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.5);
    ctx.save();
    for (const pt of targets.moves) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 32 + pulse * 5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(142, 232, 248, ${0.06 + 0.05 * pulse})`;
      ctx.fill();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = `rgba(142, 232, 248, ${0.45 + 0.35 * pulse})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const ang of targets.angles) {
      const L = (scene.lights || []).find((x) => x.id === ang.id);
      if (!L || !L.joystick) continue;
      const hp = handlePoint({ ...L, angle: ang.deg });
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, 20 + pulse * 4, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(239, 204, 134, ${0.10 + 0.08 * pulse})`;
      ctx.fill();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = `rgba(239, 204, 134, ${0.65 + 0.25 * pulse})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  for (const b of scene.blocks || []) drawBlock(ctx, b, themeId, time);
  for (const seg of result.rays || []) drawRay(ctx, seg, preview, themeId, time);

  // 若存在 slideTrack 动作，先绘制完整原始滑轨槽（避免棱镜滑到终点后槽消失）
  for (const g of scene.gates || []) {
    for (const action of g.actions || []) {
      if (action.type !== 'slideTrack' || !action.targetPrismId || !action.to) continue;
      const origP = (s.level.prisms || []).find((p) => p.id === action.targetPrismId);
      if (!origP) continue;
      const st = s.gateState(g.id);
      const isOpen = !!(st && st.open);
      ctx.save();
      ctx.strokeStyle = isOpen ? 'rgba(124, 240, 196, 0.42)' : 'rgba(239, 204, 134, 0.30)';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(origP.x, origP.y);
      ctx.lineTo(action.to.x, action.to.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(8, 13, 22, 0.78)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(origP.x, origP.y);
      ctx.lineTo(action.to.x, action.to.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  for (const m of scene.combiners || []) {
    const inputs = result.combinerInputs ? result.combinerInputs.get(m.id) || [] : [];
    drawCombiner(
      ctx,
      m,
      (result.combiners || []).find((c) => c.id === m.id),
      inputs,
      time,
      dragId === m.id,
      s.snapped && s.snappedId === m.id,
      themeId,
      s.fx ? s.fx.getAnim(m.id) : null
    );
  }
  for (const f of scene.filters || []) {
    drawFilter(
      ctx,
      f,
      time,
      dragId === f.id,
      s.snapped && s.snappedId === f.id,
      themeId,
      s.fx ? s.fx.getAnim(f.id) : null
    );
  }
  for (const p of scene.prisms || []) {
    drawPrism(
      ctx,
      p,
      time,
      dragId === p.id,
      s.snapped && s.snappedId === p.id,
      themeId,
      s.fx ? s.fx.getAnim(p.id) : null
    );
  }
  for (const c of scene.crystals || []) {
    drawCrystal(
      ctx,
      c,
      s.crystalState(c.id),
      time,
      themeId,
      holdRatio,
      s.fx ? s.fx.getAnim(c.id) : null
    );
  }
  for (const g of scene.gates || []) {
    drawGate(ctx, g, s.gateState(g.id), scene, themeId, time);
  }
  for (const l of scene.lights || []) {
    const draggingHandle = !!(s.drag && s.drag.type === 'handle' && s.drag.id === l.id);
    drawLight(ctx, l, tutStep, time, themeId, draggingHandle);
  }

    if (!frozenWin) {
      drawFx(ctx, s);
      drawTutorialAndFeedback(ctx, s, time, themeId);
    }
  } finally {
    if (!clean) ctx.restore();
  }
}

export function drawBeam(ctx, game, time) {
  const s = game.beam;
  if (!s) return;
  const themeId = s.theme || 'a';
  const scene = s.active || s.scene;

  // 全屏铺底背景（选关、局内、结算全部接入，彻底消灭 390×844 上下 75px 黑边）
  drawFullBleedBg(ctx, themeId, time, s.phase === 'select' ? null : scene && scene.lights);

  if (s.phase === 'select') {
    drawBeamSelect(ctx, s, time, themeId);
    if (game.fade > 0.001) {
      ctx.save();
      ctx.fillStyle = `rgba(4,5,9,${game.fade})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    return;
  }

  const result = s.result || { rays: [], crystals: [], gates: [], combiners: [] };
  const dragId = s.drag ? s.drag.id : null;
  const preview = !!s.drag;
  const view = s.tutorial ? tutorialView(s.tutorial) : null;
  const tutStep = view && !view.done && !(s.result && s.result.allLit) ? view.step : null;
  const holdRatio = s.hold > 0 ? Math.max(0, Math.min(1, s.hold / s.holdTarget)) : 0;

  drawPlayboardFrame(ctx, s, themeId);

  for (const b of scene.blocks || []) drawBlock(ctx, b, themeId, time);
  for (const seg of result.rays || []) drawRay(ctx, seg, preview, themeId, time);

  for (const m of scene.combiners || []) {
    const inputs = result.combinerInputs ? result.combinerInputs.get(m.id) || [] : [];
    drawCombiner(
      ctx,
      m,
      (result.combiners || []).find((c) => c.id === m.id),
      inputs,
      time,
      dragId === m.id,
      s.snapped && s.snappedId === m.id,
      themeId,
      s.fx ? s.fx.getAnim(m.id) : null
    );
  }
  for (const f of scene.filters || []) {
    drawFilter(
      ctx,
      f,
      time,
      dragId === f.id,
      s.snapped && s.snappedId === f.id,
      themeId,
      s.fx ? s.fx.getAnim(f.id) : null
    );
  }
  for (const p of scene.prisms || []) {
    drawPrism(
      ctx,
      p,
      time,
      dragId === p.id,
      s.snapped && s.snappedId === p.id,
      themeId,
      s.fx ? s.fx.getAnim(p.id) : null
    );
  }
  for (const c of scene.crystals || []) {
    drawCrystal(
      ctx,
      c,
      s.crystalState(c.id),
      time,
      themeId,
      holdRatio,
      s.fx ? s.fx.getAnim(c.id) : null
    );
  }
  for (const g of scene.gates || []) {
    drawGate(ctx, g, s.gateState(g.id), scene, themeId, time);
  }
  for (const l of scene.lights || []) {
    const draggingHandle = !!(s.drag && s.drag.type === 'handle' && s.drag.id === l.id);
    drawLight(ctx, l, tutStep, time, themeId, draggingHandle);
  }

  drawFx(ctx, s);
  drawHud(ctx, s, time, themeId);
  drawTutorialAndFeedback(ctx, s, time, themeId);
  drawBottomBar(ctx, s, themeId);

  if (s.phase === 'win') drawWin(ctx, s, themeId);
  else if (s.phase === 'fail') drawFail(ctx, s, themeId);

  if (game.fade > 0.001) {
    ctx.save();
    ctx.fillStyle = `rgba(4,5,9,${game.fade})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}
