// 定向光束关卡的运行时：三套 UI 主题切换、5 章分页选关中心、输入、机关、引导、倒计时冻结、3 秒保持与反馈事件。
//
// 与现有 point-light Game 分开，避免把经典 60 关老逻辑卷进来；
// Game 只在 mode === 'beam' 时把 update / pointer 事件转给这里。
//
// 交互与计时口径：
//   * 顶部 HUD 避开微信右上角胶囊安全区（y >= 104），并常驻 >= 84×84 逻辑 px 的「选关」与「重来」触控热区；
//   * 拖动可移元件（棱镜/滤镜/合光晶格）自动上抬 24px，防止指腹遮挡折射点；
//   * 尊重 light.draggable === false，固定光源不可拖走逃课；
//   * 非引导关也启用全局光学软磁吸（±8px 靠拢预设落点/活跃光束中线）；
//   * 首次有效拖动才开始计时；全亮冻结倒计时并启动 3 秒保持；
//   * 保持中意外断光提供 0.8s 宽限缓冲，宽限内接回不丢进度，超时才清零并恢复倒计时。

import {
  COLOR,
  colorGlyph,
  colorName,
  elementRadius,
  snapToPoint,
  toMask,
  traceScene,
} from './optics.js';
import {
  applyGateEffects,
  createGateRuntime,
  stepGates,
} from './gates.js';
import {
  JOYSTICK,
  angleFromHandle,
  clampAngleToRange,
  dragCore,
  hitJoystick,
  wrapAngle,
} from './joystick.js';
import {
  createTutorialState,
  skipTutorial,
  stepTutorial,
  tutorialView,
} from './tutorial-flow.js';
import { BEAM_CHAPTERS, BEAM_LEVELS } from './beam-levels.js';
import {
  THEME_ORDER,
  calcBeamStars,
  elementBriefLabel,
  loadBeamTheme,
  normalizeTheme,
  saveBeamTheme,
  themeColorCss,
} from './beam-themes.js';
import { BeamFx } from './beam-fx.js';
import { plat } from './platform.js';
import { moverPoly } from './geometry.js';

export const DEFAULT_HOLD = 3;
export const HOLD_GRACE = 0.8;
export const TOUCH_OFFSET_Y = 24;
export const SOFT_SNAP_RADIUS = 8;
export const PLAY_BOUNDS = { x0: 24, y0: 202, x1: 696, y1: 1106 };

const V2_SAVE_KEY = 'projection.v2demo.v1';

const clone = (v) => JSON.parse(JSON.stringify(v));
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function loadV2Progress() {
  try {
    const raw = plat.getStorage(V2_SAVE_KEY);
    if (!raw) return { cleared: {} };
    const parsed = JSON.parse(raw);
    return { cleared: (parsed && parsed.cleared) || {} };
  } catch {
    return { cleared: {} };
  }
}

function saveV2Progress(progress) {
  try {
    plat.setStorage(V2_SAVE_KEY, JSON.stringify(progress));
  } catch {
    /* 隐私模式或存储不可用 */
  }
}

/** 把当帧动态挡板合入只读场景副本，不改动母数组 */
function sceneAt(base, moving) {
  return moving.length ? { ...base, blocks: [...(base.blocks || []), ...moving] } : base;
}

/** 对本仿真子步采样一次全部动态挡板 */
function sampleMoving(scene, t) {
  return (scene.movers || []).map((m) => ({
    id: m.id,
    isMover: true,
    poly: moverPoly(m, t),
  }));
}

/** 计算动态挡板扫掠包围盒（用于松手防重叠退回） */
function moverSweepBoxes(movers) {
  const boxes = [];
  for (const m of movers || []) {
    if (!m.path || !m.path.length) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let sx0 = Infinity, sy0 = Infinity, sx1 = -Infinity, sy1 = -Infinity;
    for (const q of m.shape || []) {
      if (q.x < sx0) sx0 = q.x;
      if (q.y < sy0) sy0 = q.y;
      if (q.x > sx1) sx1 = q.x;
      if (q.y > sy1) sy1 = q.y;
    }
    if (!Number.isFinite(sx0)) { sx0 = sx1 = sy0 = sy1 = 0; }
    for (const p of m.path) {
      if (p.x + sx0 < minX) minX = p.x + sx0;
      if (p.y + sy0 < minY) minY = p.y + sy0;
      if (p.x + sx1 > maxX) maxX = p.x + sx1;
      if (p.y + sy1 > maxY) maxY = p.y + sy1;
    }
    boxes.push({ x0: minX, y0: minY, x1: maxX, y1: maxY });
  }
  return boxes;
}

function circleIntersectsBox(cx, cy, r, box) {
  const nx = Math.max(box.x0, Math.min(box.x1, cx));
  const ny = Math.max(box.y0, Math.min(box.y1, cy));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/** 计算点到线段的最短投影点与距离 */
function projectToSegment(p, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  if (len2 <= 1e-6) return { x: a.x, y: a.y, dist: Math.hypot(p.x - a.x, p.y - a.y) };
  const t = clamp(((p.x - a.x) * vx + (p.y - a.y) * vy) / len2, 0, 1);
  const x = a.x + vx * t;
  const y = a.y + vy * t;
  return { x, y, dist: Math.hypot(p.x - x, p.y - y) };
}

export class BeamSession {
  constructor({
    levels = BEAM_LEVELS,
    start = 0,
    theme = null,
    embedded = false,
    onExit = null,
    onWin = null,
    onEvent = null,
    touchOffsetY = TOUCH_OFFSET_Y,
  } = {}) {
    this.levels = levels;
    this.embedded = !!embedded;
    this.onExit = onExit;
    this.onWin = onWin;
    this.onEvent = onEvent;
    this.touchOffsetY = touchOffsetY;
    this.progress = this.embedded ? { cleared: {} } : loadV2Progress();
    this.theme = this.embedded ? 'a' : theme ? normalizeTheme(theme) : loadBeamTheme();
    this.selectedChapter = 0;
    this.helperOpen = false;
    this.hintRings = false;
    this.fx = new BeamFx();
    this.winSnapshot = null;

    if (start === 'menu' && !this.embedded) {
      this.start(0);
      this.phase = 'select';
    } else {
      this.start(start === 'menu' ? 0 : start);
    }
  }

  get level() {
    return this.levels[this.index];
  }

  get hasNext() {
    return this.index + 1 < this.levels.length;
  }

  get holdTarget() {
    return this.level.hold || DEFAULT_HOLD;
  }

  get timeLimit() {
    return this.level.timeLimit || 0;
  }

  get inHoldGrace() {
    return (
      this.phase === 'play' &&
      this.hold > 0 &&
      !this.result.allLit &&
      this.holdGrace > 0 &&
      this.holdGrace < HOLD_GRACE
    );
  }

  emit(type, detail = null) {
    if (this.onEvent) this.onEvent(type, detail);
  }

  setTheme(id, { persist = true } = {}) {
    const next = normalizeTheme(id);
    if (next === this.theme) return next;
    this.theme = next;
    this.helperOpen = false;
    if (persist) saveBeamTheme(next);
    this.emit('themeChange', { theme: next });
    return next;
  }

  cycleTheme() {
    const idx = THEME_ORDER.indexOf(this.theme);
    const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    return this.setTheme(next);
  }

  selectChapter(ci) {
    const idx = clamp(ci | 0, 0, BEAM_CHAPTERS.length - 1);
    this.selectedChapter = idx;
  }

  isCleared(levelOrId) {
    const id = typeof levelOrId === 'string' ? levelOrId : levelOrId && levelOrId.id;
    return !!(id && this.progress && this.progress.cleared && this.progress.cleared[id]);
  }

  levelBestTime(levelOrId) {
    const id = typeof levelOrId === 'string' ? levelOrId : levelOrId && levelOrId.id;
    const rec = id && this.progress && this.progress.cleared && this.progress.cleared[id];
    return rec && typeof rec.time === 'number' ? rec.time : null;
  }

  levelStars(levelOrId) {
    const lv =
      typeof levelOrId === 'string'
        ? this.levels.find((l) => l.id === levelOrId)
        : levelOrId;
    if (!lv) return 0;
    const rec = this.progress && this.progress.cleared && this.progress.cleared[lv.id];
    if (!rec) return 0;
    if (typeof rec.stars === 'number' && rec.stars >= 1) return rec.stars;
    return calcBeamStars(lv, rec.time);
  }

  levelSavedRays(levelOrId) {
    const id = typeof levelOrId === 'string' ? levelOrId : levelOrId && levelOrId.id;
    const rec = id && this.progress && this.progress.cleared && this.progress.cleared[id];
    return rec && Array.isArray(rec.rays) ? rec.rays : null;
  }

  get clearedCount() {
    return this.levels.filter((lv) => this.isCleared(lv.id)).length;
  }

  get totalStars() {
    let sum = 0;
    for (const lv of this.levels) sum += this.levelStars(lv);
    return sum;
  }

  nextPlayableIndex() {
    const idx = this.levels.findIndex((lv) => !this.isCleared(lv.id));
    return idx >= 0 ? idx : 0;
  }

  showFeedback(msg, dur = 2.2) {
    if (!msg) return;
    this.feedbackToast = msg;
    this.feedbackUntil = this.t + dur;
  }

  openSelect() {
    this.drag = null;
    this.snapped = false;
    this.snappedId = null;
    this.helperOpen = false;
    const chIdx = BEAM_CHAPTERS.findIndex((c) => c.id === (this.level && this.level.chapter));
    if (chIdx >= 0) this.selectedChapter = chIdx;
    this.phase = 'select';
    this.emit('selectOpen');
  }

  selectLevel(index) {
    this.start(index);
  }

  start(index) {
    this.index = Math.max(0, Math.min(this.levels.length - 1, index | 0));
    const chIdx = BEAM_CHAPTERS.findIndex((c) => c.id === (this.level && this.level.chapter));
    if (chIdx >= 0) this.selectedChapter = chIdx;

    this.scene = clone(this.level);
    this.t = 0;
    this.runtime = (this.scene.gates || []).length ? createGateRuntime(this.scene) : null;
    this.tutorial = this.scene.tutorial ? createTutorialState(this.scene.tutorial) : null;
    const initMoving = sampleMoving(this.scene, 0);
    const initBase = this.runtime ? applyGateEffects(this.scene, this.runtime).scene : this.scene;
    this.active = sceneAt(initBase, initMoving);
    this.result = traceScene(this.active);
    this.elapsed = 0;
    this.hold = 0;
    this.holdGrace = 0;
    this.frozen = false;
    this.started = false;
    this.phase = 'play'; // select | play | win | fail
    this.drag = null;
    this.snapped = false;
    this.snappedId = null;
    this.winInfo = null;
    this.winSnapshot = null;
    this.failAt = 0;
    this.winAt = 0;
    this.selected = null;
    this.helperOpen = false;
    this.hintRings = false;
    this.feedbackToast = '';
    this.feedbackUntil = 0;
    this._wasAllLit = false;
    this._openedGates = new Set();
    this._litCrystals = new Set((this.result.crystals || []).filter((c) => c.ok).map((c) => c.id));
    this._wrongCrystals = new Set();
    // 预置已吸收滤镜写入初始集合，防止第 24 关开局触发吸收音效与抢占教学提示
    const filterIds = new Set((this.active.filters || []).map((f) => f.id));
    this._absorbedFilters = new Set();
    for (const seg of this.result.rays || []) {
      if (seg.kind === 'absorb' && seg.id && filterIds.has(seg.id)) this._absorbedFilters.add(seg.id);
    }
    this._lastLitPos = null;
    this.fx.reset();
  }

  restart() {
    this.start(this.index);
    this.emit('restart');
  }

  next() {
    if (this.hasNext) this.start(this.index + 1);
    else this.exit();
  }

  exit() {
    this.emit('exit');
    if (this.onExit) this.onExit();
  }

  /* ---------------- 每帧 ---------------- */

  update(dt) {
    this.t += dt;
    this.fx.update(dt, this.drag ? this.drag.id : null, this.t);
    if (this.phase !== 'play') return;

    // 每个仿真子步只采样一次动态挡板，门前后两次 trace 共用同一 moving
    const moving = sampleMoving(this.scene, this.t);
    let active;
    if (this.runtime) {
      const beforeScene = sceneAt(applyGateEffects(this.scene, this.runtime).scene, moving);
      const before = traceScene(beforeScene);
      stepGates(beforeScene, this.runtime, before.gates, dt);
      for (const [id, st] of this.runtime) {
        if (st.open && !this._openedGates.has(id)) {
          this._openedGates.add(id);
          this.emit('gateOpen', { id });
          const gateDef = (this.scene.gates || []).find((g) => g.id === id);
          let doorCenter = null;
          if (gateDef && gateDef.actions && gateDef.actions.length) {
            const targetId = gateDef.actions[0].targetBlockId;
            const blk = (this.scene.blocks || []).find((b) => b.id === targetId);
            if (blk) {
              const poly = blk.poly || blk;
              doorCenter = {
                x: poly.reduce((a, p) => a + p.x / poly.length, 0),
                y: poly.reduce((a, p) => a + p.y / poly.length, 0),
              };
            }
          }
          const gColor = themeColorCss(
            this.theme,
            toMask(gateDef && gateDef.requiredColor, COLOR.WHITE),
            0.94
          );
          this.fx.onGateOpen(gateDef, doorCenter, gColor);
        } else if (!st.open && this._openedGates.has(id)) {
          this._openedGates.delete(id);
          this.emit('gateClose', { id });
          this.showFeedback('常亮门需要持续被同色光照着', 2.2);
        }
      }
      active = sceneAt(applyGateEffects(this.scene, this.runtime).scene, moving);
    } else {
      active = sceneAt(this.scene, moving);
    }
    this.active = active;
    this.result = traceScene(active);

    // 水晶点亮/错色与异色滤镜吸收反馈
    this.trackOpticalFeedback(active, this.result);

    if (this.tutorial && !this.tutorial.done) {
      const ctx = this.tutorialContext(active, this.result);
      if (this.embedded && this.result.allLit) {
        // 嵌入式主线：任一步全亮即静默收起全部教学元素，不标 skipped、无结语
        this.tutorial.index = this.tutorial.steps.length;
        this.tutorial.done = true;
        this.fx.bubble = null;
      } else if (this.embedded) {
        for (let guard = 0; guard < this.tutorial.steps.length; guard++) {
          const res = stepTutorial(this.tutorial, ctx);
          if (!res.changed || this.tutorial.done) break;
        }
      } else {
        stepTutorial(this.tutorial, ctx);
      }
    }

    const allLit = this.result.allLit;
    if (allLit) {
      if (!this._wasAllLit) this.emit('allLit');
      this._wasAllLit = true;
      this.feedbackToast = '';
      this.feedbackUntil = 0;
      this.frozen = true;
      this.holdGrace = 0;
      this.hold += dt;
      this.emit('holdTick', { ratio: Math.min(1, this.hold / this.holdTarget) });
      if (this.hold >= this.holdTarget) this.win();
    } else {
      this._wasAllLit = false;
      if (this.hold > 0 && this.holdGrace < HOLD_GRACE) {
        // 0.8s 断光宽限缓冲：进度条暂停闪烁、倒计时保持冻结，宽限内接回不丢进度
        this.frozen = true;
        this.holdGrace += dt;
        if (this.holdGrace >= HOLD_GRACE) {
          this.frozen = false;
          this.hold = 0;
          this.holdGrace = 0;
          this.emit('holdBreak');
        }
      } else {
        this.frozen = false;
        if (this.hold > 0) this.emit('holdBreak');
        this.hold = 0;
        this.holdGrace = 0;
        if (this.started) this.elapsed += dt;
        if (this.timeLimit > 0 && this.elapsed >= this.timeLimit) this.fail();
      }
    }
  }

  trackOpticalFeedback(active, result) {
    const crystals = result.crystals || [];
    for (let i = 0; i < crystals.length; i++) {
      const c = crystals[i];
      const def = (active.crystals || []).find((x) => x.id === c.id);
      if (c.ok) {
        if (!this._litCrystals.has(c.id)) {
          this._litCrystals.add(c.id);
          this.emit('crystalLit', { id: c.id, index: i });
          if (def) {
            const req = toMask(def.requiredColor, COLOR.WHITE);
            this._lastLitPos = { x: def.x, y: def.y };
            this.fx.onCrystalLit(def.id, def.x, def.y, themeColorCss(this.theme, req, 0.96));
          }
        }
        this._wrongCrystals.delete(c.id);
      } else {
        this._litCrystals.delete(c.id);
        const hasHit = c.hits && c.hits.length > 0;
        if (hasHit) {
          if (!this._wrongCrystals.has(c.id)) {
            this._wrongCrystals.add(c.id);
            const req = toMask(def && def.requiredColor, COLOR.WHITE);
            if (def && (req !== COLOR.WHITE || def.acceptAny === false)) {
              const msg = `需要${colorName(req)}光 ${colorGlyph(req)}`;
              this.fx.showBubble(def.x, def.y, msg, '#FF8B7B', 1.6);
              this.showFeedback(`需要${colorName(req)}光（${colorGlyph(req)}）才能点亮`, 2.0);
            }
          }
        } else {
          this._wrongCrystals.delete(c.id);
        }
      }
    }

    const filterIds = new Set((active.filters || []).map((f) => f.id));
    const absorbedNow = new Set();
    for (const seg of result.rays || []) {
      if (seg.kind === 'absorb' && seg.id && filterIds.has(seg.id)) absorbedNow.add(seg.id);
    }
    for (const fid of absorbedNow) {
      if (!this._absorbedFilters.has(fid)) {
        this._absorbedFilters.add(fid);
        this.emit('absorb', { id: fid });
        const f = (active.filters || []).find((x) => x.id === fid);
        if (f) {
          this.fx.onAbsorb(f.id, f.x, f.y, elementRadius(f));
          this.fx.showBubble(f.x, f.y, '异色吸收截断', '#FF8B7B', 1.6);
        }
        this.showFeedback('纯色光撞上异色滤镜会被吸收截断', 2.1);
      }
    }
    for (const fid of [...this._absorbedFilters]) {
      if (!absorbedNow.has(fid)) this._absorbedFilters.delete(fid);
    }
  }

  tutorialContext(active, result) {
    const positions = {};
    for (const l of active.lights || []) positions[l.id] = l;
    for (const p of active.prisms || []) positions[p.id] = p;
    for (const f of active.filters || []) positions[f.id] = f;
    for (const m of active.combiners || []) positions[m.id] = m;
    const angles = {};
    for (const l of active.lights || []) angles[l.id] = l.angle;
    const gates = {};
    if (this.runtime) for (const [id, st] of this.runtime) gates[id] = st;
    const crystals = {};
    for (const c of result.crystals || []) crystals[c.id] = c;
    return { positions, angles, gates, crystals, allLit: result.allLit, hold: this.hold };
  }

  get view() {
    return tutorialView(this.tutorial);
  }

  win() {
    this.phase = 'win';
    this.winAt = this.t;
    this.hold = this.holdTarget;
    this.holdGrace = 0;
    this.frozen = true;
    this.drag = null;
    this.snapped = false;
    this.snappedId = null;
    this.helperOpen = false;
    if (this.tutorial && !this.tutorial.done) skipTutorial(this.tutorial);

    this.winSnapshot = {
      scene: clone(this.active),
      rays: clone((this.result && this.result.rays) || []),
      crystals: clone((this.result && this.result.crystals) || []),
    };

    const id = this.level.id;
    const prev = this.progress.cleared[id];
    const bestTime = prev && typeof prev.time === 'number' ? Math.min(prev.time, this.elapsed) : this.elapsed;
    const stars = calcBeamStars(this.level, this.elapsed);
    const prevStars = prev && typeof prev.stars === 'number' ? prev.stars : 0;
    const isNewRecord = !!prev && typeof prev.time === 'number' && this.elapsed < prev.time - 0.01;
    const compactRays = ((this.result && this.result.rays) || [])
      .filter((r) => r.kind === 'beam' && r.from && r.to)
      .slice(0, 24)
      .map((r) => [
        Math.round(r.from.x),
        Math.round(r.from.y),
        Math.round(r.to.x),
        Math.round(r.to.y),
        toMask(r.color, COLOR.WHITE),
      ]);

    this.progress.cleared[id] = {
      time: bestTime,
      stars: Math.max(prevStars, stars),
      rays: compactRays,
    };
    if (!this.embedded) saveV2Progress(this.progress);

    const crystals = this.active.crystals || [];
    const origin =
      this._lastLitPos ||
      (crystals.length ? { x: crystals[crystals.length - 1].x, y: crystals[crystals.length - 1].y } : { x: 360, y: 520 });
    this.fx.onWin(origin.x, origin.y, this.theme);

    this.winInfo = {
      id,
      level: this.level.name,
      index: this.index,
      time: this.elapsed,
      bestTime,
      stars,
      isNewRecord,
      hold: this.holdTarget,
      last: !this.hasNext,
    };
    this.emit('win', this.winInfo);
    if (this.onWin) this.onWin(this.winInfo);
  }

  fail() {
    this.phase = 'fail';
    this.failAt = this.t;
    this.hold = 0;
    this.holdGrace = 0;
    this.drag = null;
    this.snapped = false;
    this.snappedId = null;
    this.helperOpen = false;
    this.emit('fail');
  }

  /* ---------------- UI 布局 ---------------- */

  get ui() {
    const next = { x: 116, y: 742, w: 488, h: 86 };
    const retry = { x: 116, y: 848, w: 234, h: 76 };
    const secondaryNav = { x: 370, y: 848, w: 234, h: 76 };
    return {
      // 顶部避开微信右上角胶囊安全区（y >= 104），热区放大至 >= 84×84 逻辑 px（390px 屏 >= 45.5 CSS px）
      back: { x: 20, y: 104, w: 88, h: 84 },
      restartBtn: { x: 612, y: 104, w: 88, h: 84 },
      // 底部轻量化入口：左方案切换徽章 + 右折叠提示/图例按钮
      themeCycleBtn: { x: 24, y: 1160, w: 146, h: 76 },
      helperBtn: { x: 604, y: 1156, w: 92, h: 84 },
      helperPopover: { x: 52, y: 974, w: 616, h: 168 },
      // 统一 3 按钮结算层级（取消无框再玩一次与重复选关）
      next,
      retry,
      secondaryNav,
      failRetry: next,
      selectFromModal: retry,
      home: secondaryNav,
    };
  }

  /** V2 16 关选关中心布局（5 章 Tab 分页 + 当前章 3–4 张大卡，告别 16 卡堆叠） */
  get selectUi() {
    const classicHome = { x: 24, y: 104, w: 128, h: 84 };
    const themeTrack = { x: 56, y: 200, w: 608, h: 72 };
    const themeTabs = THEME_ORDER.map((id, i) => ({
      id,
      active: id === this.theme,
      x: 62 + i * 200,
      y: 204,
      w: 196,
      h: 64,
    }));

    const chapters = BEAM_CHAPTERS.map((ch, ci) => {
      const list = this.levels.filter((lv) => lv.chapter === ch.id);
      const cleared = list.filter((lv) => this.isCleared(lv.id)).length;
      return {
        ...ch,
        chapterIndex: ci,
        count: list.length,
        cleared,
        active: ci === this.selectedChapter,
        x: 25 + ci * 136,
        y: 294,
        w: 126,
        h: 88,
      };
    });

    const activeCh = BEAM_CHAPTERS[this.selectedChapter] || BEAM_CHAPTERS[0];
    const items = [];
    this.levels.forEach((lv, idx) => {
      if (lv.chapter === activeCh.id) items.push({ lv, idx });
    });

    const cards = [];
    if (this.theme === 'a') {
      const count = items.length;
      const startY = count <= 3 ? 480 : 464;
      const rowH = count <= 3 ? 174 : 138;
      const gap = count <= 3 ? 24 : 18;
      items.forEach((item, k) => {
        cards.push({
          index: item.idx,
          level: item.lv,
          chapter: activeCh,
          x: 32,
          y: startY + k * (rowH + gap),
          w: 656,
          h: rowH,
        });
      });
    } else {
      const isC = this.theme === 'c';
      const colW = 318;
      const gapX = 20;
      const startX = 32;
      const rowH = isC ? 290 : 282;
      const gapY = isC ? 18 : 20;
      const startY = isC ? 464 : 468;
      items.forEach((item, k) => {
        const col = k % 2;
        const row = Math.floor(k / 2);
        const x =
          items.length === 3 && k === 2
            ? Math.round((720 - colW) / 2)
            : startX + col * (colW + gapX);
        cards.push({
          index: item.idx,
          level: item.lv,
          chapter: activeCh,
          x,
          y: startY + row * (rowH + gapY),
          w: colW,
          h: rowH,
        });
      });
    }

    const startFirst = { x: 72, y: 1118, w: 576, h: 84 };
    return { classicHome, themeTrack, themeTabs, chapters, cards, startFirst };
  }

  inRect(r, x, y) {
    return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  lightById(id) {
    return (this.scene.lights || []).find((l) => l.id === id) || null;
  }

  pickElement(x, y) {
    const p = { x, y };
    for (const l of this.scene.lights || []) {
      if (l.draggable === false) continue;
      if (Math.hypot(p.x - l.x, p.y - l.y) <= 34) return { type: l.joystick ? 'core' : 'light', el: l };
    }
    for (const list of [this.scene.prisms, this.scene.filters, this.scene.combiners]) {
      for (const el of list || []) {
        if (el.draggable === false) continue;
        if (Math.hypot(p.x - el.x, p.y - el.y) <= elementRadius(el) + 12) {
          return { type: el.kind ? 'prism' : 'element', el };
        }
      }
    }
    return null;
  }

  /** 对拖动中的光学元件做软磁吸：引导虚线框优先，其次预设落点与活跃光束中线 */
  applySoftSnap(el) {
    if (this.tutorial && !this.tutorial.done) {
      const step = this.tutorial.steps[this.tutorial.index];
      const gesture = step && step.gesture;
      const zones = (step && step.dashedZones) || [];
      for (const zone of zones) {
        const accept = !zone.acceptId || zone.acceptId === el.id || (gesture && gesture.id === el.id);
        if (!accept) continue;
        const snapped = snapToPoint(el, zone, zone.snapRadius || 24);
        if (snapped.snapped) {
          el.x = snapped.x;
          el.y = snapped.y;
          return true;
        }
      }
    }

    const presetPoints = [...(el.snapPoints || []), ...(this.scene.snapPoints || [])];
    for (const pt of presetPoints) {
      const snapped = snapToPoint(el, pt, SOFT_SNAP_RADIUS);
      if (snapped.snapped) {
        el.x = snapped.x;
        el.y = snapped.y;
        return true;
      }
    }

    const baseScene = {
      ...this.active,
      prisms: (this.active.prisms || []).filter((p) => p.id !== el.id),
      filters: (this.active.filters || []).filter((f) => f.id !== el.id),
      combiners: (this.active.combiners || []).filter((m) => m.id !== el.id),
    };
    const baseRays = traceScene(baseScene).rays || [];
    let best = null;
    for (const seg of baseRays) {
      if (!seg || seg.kind !== 'beam') continue;
      const proj = projectToSegment(el, seg.from, seg.to);
      if (proj.dist <= SOFT_SNAP_RADIUS && (!best || proj.dist < best.dist)) {
        best = proj;
      }
    }
    if (best) {
      el.x = best.x;
      el.y = best.y;
      return true;
    }
    return false;
  }

  /* ---------------- 输入 ---------------- */

  pointerDown(x, y) {
    if (!this.embedded && this.phase === 'select') {
      const su = this.selectUi;
      if (this.inRect(su.classicHome, x, y)) {
        this.fx.press('classicHome', this.t);
        this.exit();
        return;
      }
      for (const tab of su.themeTabs) {
        if (this.inRect(tab, x, y)) {
          this.fx.press(`theme:${tab.id}`, this.t);
          this.setTheme(tab.id);
          return;
        }
      }
      for (const ch of su.chapters) {
        if (this.inRect(ch, x, y)) {
          this.fx.press(`chapter:${ch.id}`, this.t);
          this.selectChapter(ch.chapterIndex);
          return;
        }
      }
      if (this.inRect(su.startFirst, x, y)) {
        this.fx.press('startFirst', this.t);
        this.selectLevel(this.nextPlayableIndex());
        return;
      }
      for (const card of su.cards) {
        if (this.inRect(card, x, y)) {
          this.fx.press(`card:${card.index}`, this.t);
          this.selectLevel(card.index);
          return;
        }
      }
      return;
    }

    if (!this.embedded && this.phase === 'win') {
      const ui = this.ui;
      if (this.inRect(ui.next, x, y)) {
        this.fx.press('modal:next', this.t);
        if (this.hasNext) this.next();
        else this.openSelect();
      } else if (this.inRect(ui.retry, x, y)) {
        this.fx.press('modal:retry', this.t);
        this.restart();
      } else if (this.inRect(ui.secondaryNav, x, y)) {
        this.fx.press('modal:secondary', this.t);
        if (this.hasNext) this.openSelect();
        else this.exit();
      }
      return;
    }
    if (!this.embedded && this.phase === 'fail') {
      const ui = this.ui;
      if (this.inRect(ui.failRetry, x, y)) {
        this.fx.press('modal:next', this.t);
        this.restart();
      } else if (this.inRect(ui.selectFromModal, x, y)) {
        this.fx.press('modal:retry', this.t);
        this.openSelect();
      } else if (this.inRect(ui.home, x, y)) {
        this.fx.press('modal:secondary', this.t);
        this.exit();
      }
      return;
    }

    if (this.phase !== 'play') return;

    if (!this.embedded) {
      const ui = this.ui;
      if (this.inRect(ui.back, x, y)) {
        this.fx.press('back', this.t);
        this.openSelect();
        return;
      }
      if (this.inRect(ui.restartBtn, x, y)) {
        this.fx.press('restart', this.t);
        this.restart();
        return;
      }
      if (this.inRect(ui.themeCycleBtn, x, y)) {
        this.fx.press('themeCycle', this.t);
        this.cycleTheme();
        return;
      }
      if (this.inRect(ui.helperBtn, x, y)) {
        this.fx.press('helper', this.t);
        this.helperOpen = !this.helperOpen;
        return;
      }
      if (this.helperOpen) {
        if (!this.inRect(ui.helperPopover, x, y)) {
          this.helperOpen = false;
        } else {
          return;
        }
      }
    }

    for (const jl of this.scene.lights || []) {
      if (!jl.joystick) continue;
      const zone = hitJoystick(jl, { x, y });
      if (zone === 'handle') {
        this.drag = { type: 'handle', id: jl.id, origAngle: jl.angle };
        jl.angle = angleFromHandle(jl, { x, y });
        this.started = true;
        this.emit('pickup', { id: jl.id, type: 'handle' });
        return;
      }
      const d = Math.hypot(x - jl.x, y - jl.y);
      if (d >= JOYSTICK.handleD - 18 && d <= JOYSTICK.handleD + 24) {
        const range = jl.angleRange || JOYSTICK.defaultRange;
        const rawEmission = wrapAngle(-(Math.atan2(y - jl.y, x - jl.x) * 180) / Math.PI);
        const clamped = clampAngleToRange(rawEmission, range);
        if (Math.abs(wrapAngle(rawEmission - clamped)) <= 15) {
          this.drag = { type: 'handle', id: jl.id, origAngle: jl.angle };
          jl.angle = angleFromHandle(jl, { x, y });
          this.started = true;
          this.emit('pickup', { id: jl.id, type: 'handle' });
          return;
        }
      }
      if (zone === 'core' && jl.draggable !== false) {
        this.drag = { type: 'core', id: jl.id, dx: jl.x - x, dy: jl.y - y, origX: jl.x, origY: jl.y };
        this.started = true;
        this.fx.showBubble(jl.x, jl.y, elementBriefLabel(jl), '#F4ECE0', 1.4);
        this.emit('pickup', { id: jl.id, type: 'core' });
        return;
      }
    }

    const picked = this.pickElement(x, y);
    if (!picked) return;
    this.selected = picked.el.id;
    this.started = true;
    this.drag = {
      type: picked.type,
      id: picked.el.id,
      dx: picked.el.x - x,
      dy: picked.el.y - y,
      origX: picked.el.x,
      origY: picked.el.y,
      px: x,
      py: y,
    };
    this.fx.showBubble(picked.el.x, picked.el.y, elementBriefLabel(picked.el), '#F4ECE0', 1.4);
    this.emit('pickup', { id: picked.el.id, type: picked.type });
  }

  pointerMove(x, y) {
    if (!this.drag || this.phase !== 'play') return;
    this.started = true;
    this.drag.px = x;
    this.drag.py = y;
    if (this.drag.type === 'handle') {
      const l = this.lightById(this.drag.id);
      if (l) l.angle = angleFromHandle(l, { x, y });
      return;
    }
    const B = this.scene.bounds || { x0: 0, y0: 0, x1: 720, y1: 1280 };
    if (this.drag.type === 'light' || this.drag.type === 'core') {
      const l = this.lightById(this.drag.id);
      if (l && l.draggable !== false) {
        const lB = l.bounds || B;
        const moved = dragCore(l, { x: x + this.drag.dx, y: y + this.drag.dy }, lB);
        l.x = moved.x;
        l.y = moved.y;
      }
      return;
    }

    const el =
      (this.scene.prisms || []).find((p) => p.id === this.drag.id) ||
      (this.scene.filters || []).find((f) => f.id === this.drag.id) ||
      (this.scene.combiners || []).find((m) => m.id === this.drag.id);
    if (!el) return;
    const r = elementRadius(el) + 8;
    const eB = el.bounds || PLAY_BOUNDS;
    const lift = this.touchOffsetY || 0;
    el.x = clamp(x + this.drag.dx, Math.max(B.x0, eB.x0) + r, Math.min(B.x1, eB.x1) - r);
    el.y = clamp(y + this.drag.dy - lift, Math.max(B.y0, eB.y0) + r, Math.min(B.y1, eB.y1) - r);

    const wasSnapped = this.snapped && this.snappedId === el.id;
    const isSnapped = this.applySoftSnap(el);
    this.snapped = isSnapped;
    this.snappedId = isSnapped ? el.id : null;
    if (isSnapped && !wasSnapped) {
      this.fx.onSnap(el.id, el.x, el.y, themeColorCss(this.theme, COLOR.GREEN, 0.92));
      this.emit('snap', { id: el.id });
    }
  }

  pointerUp() {
    if (this.drag && this.drag.type !== 'handle' && (this.scene.movers || []).length) {
      const boxes = moverSweepBoxes(this.scene.movers);
      const el =
        this.lightById(this.drag.id) ||
        (this.scene.prisms || []).find((p) => p.id === this.drag.id) ||
        (this.scene.filters || []).find((f) => f.id === this.drag.id) ||
        (this.scene.combiners || []).find((m) => m.id === this.drag.id);
      if (el && this.drag.origX !== undefined && this.drag.origY !== undefined) {
        const r = elementRadius(el);
        const inside = boxes.some((b) => circleIntersectsBox(el.x, el.y, r, b));
        if (inside) {
          el.x = this.drag.origX;
          el.y = this.drag.origY;
          this.showFeedback('给挡板留出轨道', 2.0);
        }
      }
    }
    this.drag = null;
    this.snapped = false;
    this.snappedId = null;
  }

  /**
   * 阶段感知提示目标：按锁存门开启情况拆分 solution 前后段，
   * 同时返回 move 坐标圆与 angle 摇杆目标角（避免混合关漏画或同灯双终点冲突）。
   */
  activeHintTargets() {
    const sol = this.level.solution || [];
    if (!sol.length) {
      return {
        moves: (this.scene.snapPoints || []).map((pt) => ({ id: null, x: pt.x, y: pt.y })),
        angles: [],
      };
    }
    // 拆分出以 wait 为边界的阶段
    const latchGates = (this.scene.gates || []).filter((g) => (g.kind || 'latch') === 'latch');
    const allLatchOpen = latchGates.every((g) => {
      const st = this.gateState(g.id);
      return !!(st && st.open);
    });
    const phases = [];
    let cur = [];
    for (const s of sol) {
      if (s.wait) {
        if (cur.length) phases.push(cur);
        cur = [];
      } else {
        cur.push(s);
      }
    }
    if (cur.length) phases.push(cur);
    let chosen;
    if (phases.length <= 1) chosen = phases[0] || [];
    else if (allLatchOpen) chosen = phases[phases.length - 1];
    else chosen = phases[0];

    const moves = [];
    const angles = [];
    for (const st of chosen) {
      if (st.move) moves.push({ id: st.move, x: st.x, y: st.y });
      if (st.angle) angles.push({ id: st.angle, deg: st.deg });
    }
    return { moves, angles };
  }

  /** 渲染层用的颜色辅助：目标当前是否被正确色光点亮 */
  crystalState(id) {
    return (this.result.crystals || []).find((c) => c.id === id) || null;
  }

  gateState(id) {
    return this.runtime ? this.runtime.get(id) || null : null;
  }

  /** 当前帧的倒计时文案用值 */
  get clock() {
    if (this.timeLimit > 0) return { limit: this.timeLimit, left: Math.max(0, this.timeLimit - this.elapsed), elapsed: this.elapsed };
    return { limit: 0, left: 0, elapsed: this.elapsed };
  }

  /** 供测试/调试：直接摆一个可拖动元素到坐标（固定件不可被偷移） */
  place(id, x, y) {
    for (const list of [this.scene.lights, this.scene.prisms, this.scene.filters, this.scene.combiners]) {
      const el = (list || []).find((e) => e.id === id);
      if (el) {
        if (el.draggable === false) return false;
        el.x = x;
        el.y = y;
        return true;
      }
    }
    return false;
  }

  setAngle(id, deg) {
    const l = this.lightById(id);
    if (!l) return false;
    l.angle = deg;
    return true;
  }
}
