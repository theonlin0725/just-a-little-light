// 游戏状态机。渲染层只读这里的字段，不碰 canvas。
import { LEVELS, BOUNDS, WALL, WALL_L, HOLD_TIME, LEGACY_SAME_BEST_IDS, LEGACY_HINT_MAP } from './levels-live.js';
import { rayEnd, shadowIntervalOn, resolveLight, isVisibleAt, moverPoly, pointInPolygon } from './geometry.js';
import { sfx } from './audio.js';
import { ads, ERROR_TEXT } from './ads.js';
import { rewardPolicy, REWARD_SUCCESS_TEXT } from './reward-policy.js';
import { SKINS, DEFAULT_SKIN, skinById } from './skins.js';
import { mechanismForLevel, isBasicTutorial, teachesDualLight } from './tutorial.js';
import { plat } from './platform.js';
import { createNudgeState, stepAttempt, showNudge, dismissNudge, resetRun, resetLevel } from './nudge.js';
import { inBand, screenToScene, sceneToScreen, screenDirToScene, resolveDir, computeSceneLayout } from './layout.js';
import { BeamSession } from './beam-game.js';
import { beamScreenToWorld } from './beam-view.js';
import { createTutorialState, stepTutorial, tutorialView } from './tutorial-flow.js';

const SAVE_KEY = 'projection.save.v3';
const OLD_KEYS = ['projection.save.v2', 'projection.save.v1'];
const SAME_BEST_SET = new Set(LEGACY_SAME_BEST_IDS);
const SHARE_HIDE_WINDOW_MS = 4000;
const SHARE_MIN_AWAY_MS = 1800;
const SHARE_EXPIRE_MS = 60000;

function normalize(s) {
  const skins = s && s.skins ? s.skins : {};
  const unlockedSkins = Array.isArray(skins.unlocked) ? skins.unlocked.slice() : [];
  if (!unlockedSkins.includes(DEFAULT_SKIN.id)) unlockedSkins.push(DEFAULT_SKIN.id);
  const rawBest = (s && s.best && typeof s.best === 'object') ? s.best : {};
  const rawHints = (s && s.hints && typeof s.hints === 'object') ? s.hints : {};
  const audio = (s && s.audio) || {};

  // 旧版只有 36 关：打通最后一关时 unlocked 不会被写到 36，迁到 60 关时用已通关记录兜底
  const clearedIds = Object.keys(rawBest).map((k) => Number(k) || 0);
  const clearedLegacyIn = (s && s.clearedLegacy && typeof s.clearedLegacy === 'object') ? s.clearedLegacy : {};
  const legacyIds = Object.keys(clearedLegacyIn).map((k) => Number(k) || 0);
  const unlocked0 = (s && s.unlocked) | 0;
  const maxUnlocked = Math.max(0, LEVELS.length - 1);
  const unlockedFixed = Math.min(maxUnlocked, Math.max(unlocked0, ...clearedIds, ...legacyIds, 0));

  let best = {};
  let legacyBest = (s && s.legacyBest && typeof s.legacyBest === 'object') ? { ...s.legacyBest } : {};
  let clearedLegacy = { ...clearedLegacyIn };
  let hints = { ...rawHints };

  if (s && s.campaignRev === 1) {
    best = { ...rawBest };
  } else if (s) {
    // 一次性从旧 60/36 关编号迁至融合 60 关：保留已通关勾与 unlocked，仅原位同题继承 best
    for (const [k, v] of Object.entries(rawBest)) {
      const id = Number(k);
      if (!Number.isInteger(id) || id <= 0) continue;
      clearedLegacy[id] = true;
      if (SAME_BEST_SET.has(id)) {
        best[id] = v;
      } else {
        legacyBest[id] = v;
      }
    }
    const migratedHints = {};
    for (const [k, v] of Object.entries(rawHints)) {
      if (!v) continue;
      const oldId = Number(k);
      if (Number.isInteger(oldId) && LEGACY_HINT_MAP[oldId]) {
        migratedHints[LEGACY_HINT_MAP[oldId]] = true;
      }
      // 保留原号已有授权，避免旧永久权益被收回
      migratedHints[k] = true;
    }
    hints = migratedHints;
  }

  return {
    campaignRev: 1,
    unlocked: unlockedFixed,
    best,
    legacyBest,
    clearedLegacy,
    hints,
    skins: { unlocked: unlockedSkins, equipped: skins.equipped || DEFAULT_SKIN.id },
    audio: { bgm: audio.bgm !== false, sfx: audio.sfx !== false },
  };
}

function loadSave(key = SAVE_KEY) {
  try {
    const raw = plat.getStorage(key);
    if (raw) return normalize(JSON.parse(raw));
    if (key === SAVE_KEY) {
      // 老档迁移：36 关版本的进度原样搬过来，第 37 关按 unlocked 顺延
      for (const k of OLD_KEYS) {
        const old = JSON.parse(plat.getStorage(k) || 'null');
        if (old) return normalize(old);
      }
    }
  } catch {
    /* 隐私模式 / 存储不可用 */
  }
  return normalize(null);
}

function persist(s, key = SAVE_KEY) {
  plat.setStorage(key, JSON.stringify(s));
}

/** 标题页背景用的演示场景：没有遮挡物，只剩光、光柱和水晶 */
const ATTRACT = {
  name: '',
  crystals: [
    { x: WALL.cx, y: 300, lights: [0] },
    { x: WALL.cx, y: 640, lights: [0] },
    { x: WALL.cx, y: 980, lights: [0] },
  ],
  blocks: [],
  movers: [],
  lights: [{ start: { x: 150, y: 640 }, goal: { x: 150, y: 640 } }],
  hold: HOLD_TIME,
  tier: 1,
};

const DIRS = ['上', '右上', '右', '右下', '下', '左下', '左', '左上'];

export class Game {
  constructor(opts = {}) {
    this.saveKey = opts.saveKey || SAVE_KEY;
    this.isTest = !!opts.isTest;
    this.commitSave = typeof opts.commitSave === 'function' ? opts.commitSave : (s) => persist(s, this.saveKey);
    this.save = opts.loadSave ? normalize(opts.loadSave()) : loadSave(this.saveKey);
    this.rewardPolicyOpts = opts.rewardPolicyOpts || null;
    this.getNow = typeof opts.getNow === 'function' ? opts.getNow : () => Date.now();
    this.phase = 'title'; // title | levels | play | win
    this.mode = 'classic'; // classic | beam（按当前关卡 mode 分发）
    this.beam = null;
    this.beamHintText = '';
    this.classicTut = null;
    this.modal = null; // null | 'hint' | 'ad' | 'skins'
    this.skin = skinById(this.save.skins.equipped);
    this.removed = new Set(); // 'b0' 静态 / 'm1' 移动，只对当前这局有效
    this.removeMode = false;
    this.removeSel = null;
    this.trail = [];
    this.adToken = 0;
    this.runId = 0;
    this.positionGranted = false;
    this.pendingReward = null;
    this._pendingTimer = null;
    this._pendingApply = null;
    this.highlightCell = null;
    this.onForward = null;
    this.onShareReward = null;
    this.onWinPrewarm = null;
    this.forwardHintShown = false;
    this.teachHidden = false;
    this.pressedBtn = null;
    this.hoverBtn = null;
    this.levelsFrom = null;
    this.hidden = false; // 微信切后台 / 系统中断
    this.nudge = createNudgeState();
    if (this.save && this.save.audio) {
      sfx.setBgm(this.save.audio.bgm);
      sfx.setSfx(this.save.audio.sfx);
    }
    this.t = 0;
    this.levelIndex = 0;
    this.level = LEVELS[0];
    this.lights = [];
    this.active = 0;
    this.crystals = [];
    this.bands = [];
    this.holdTime = 0;
    this.levelTime = 0;
    this.totalTime = 0;
    this.distance = 0;
    this.winAt = 0;
    this.fade = 1;
    this.hint = null;
    this.hintTier = 0;
    this.adProgress = 0;
    this.toastMsg = '';
    this.toastUntil = 0;
    this.result = null;
    this.dragging = false;
    this.attractLevel = ATTRACT;
    this.buildLevel(ATTRACT);
  }

  /* ---------------- 关卡 ---------------- */

  buildLevel(level) {
    this.level = level;
    this.lights = level.lights.map((l) => ({
      pos: { ...l.start },
      target: { ...l.start },
      goal: { ...(l.goal || l.start) },
    }));
    this.active = 0;
    this.crystals = level.crystals.map((c) => ({
      x: c.x,
      y: c.y,
      def: c,
      lit: false,
      glow: 0,
      flash: 0,
      seenBy: [],
      rayEnds: [],
    }));
    this.movers = level.movers || [];
    this.sceneT = 0;
    this.holdTime = 0;
    this.levelTime = 0;
    this.distance = 0;
    this.hint = null;
    this.hintTier = 0;
    this.positionGranted = false;
    this.modal = null;
    this.result = null;
    this.teachHidden = false;
    // 教学只在"机制首次引入关"出现，和进入路径、重玩次数无关
    this.teach = mechanismForLevel(level.id);
    this.teachBasic = isBasicTutorial(level.id);
    this.teachDual = teachesDualLight(level.id);
    // 第 1 关经典互动引导：仅第 1 步提示拖动，全亮后静默收起（无“引导完成”或第 2 步冗语）
    this.classicTut = level.id === 1 && level.mode !== 'beam'
      ? createTutorialState({
          steps: [
            { toast: '拖动光源，照亮水晶', completeWhen: 'allLit' },
            { toast: '', completeWhen: `hold:${HOLD_TIME}` },
          ],
        })
      : null;
    this.removed = new Set();
    this.removeMode = false;
    this.removeSel = null;
    this.trail = [];
    resetLevel(this.nudge);
    sfx.stopHold();
    this.adToken++; // 作废上一关还没回来的广告回调
    // 每关只为自己真正需要的墙面建投影带（镜像单侧关没有右墙）
    this.sceneDir = resolveDir(level); // 让目标墙落在玩法带上沿
    this.sceneLayout = computeSceneLayout(undefined, level.fitBox);
    this.wallR = level.mirrored ? null : WALL;
    this.wallL = level.wallL || (this.crystals.some((c) => c.def.side === 'l') ? WALL_L : null);
    this.polys = level.blocks.slice();
    this.refresh();
  }

  startLevel(i, { resetTime = false } = {}) {
    const idx = Math.max(0, Math.min(LEVELS.length - 1, i | 0));
    const lv = LEVELS[idx];
    this.runId += 1;
    this.levelIndex = idx;
    this.level = lv;
    this._abortPendingReward();
    this.clearTransient();
    this.hint = null;
    this.hintTier = 0;
    this.positionGranted = false;
    this.beamHintText = '';
    this.result = null;
    this.holdTime = 0;
    this.levelTime = 0;
    this.distance = 0;
    this.highlightCell = null;
    this.teachHidden = false;
    if (resetTime) this.totalTime = 0;

    if (lv.mode === 'beam') {
      this.mode = 'beam';
      this.classicTut = null;
      this.teach = null;
      this.teachBasic = false;
      this.teachDual = false;
      this.crystals = (lv.crystals || []).map((c) => ({
        x: c.x, y: c.y, def: c, lit: false, glow: 0, flash: 0, seenBy: [], rayEnds: [],
      }));
      this.lights = (lv.lights || []).map((l) => ({ pos: { x: l.x, y: l.y }, target: { x: l.x, y: l.y }, goal: { x: l.x, y: l.y } }));
      this.movers = [];
      this.beam = new BeamSession({
        levels: [lv],
        start: 0,
        embedded: true,
        theme: 'a',
        onWin: (info) => this.winFromBeam(info),
        onEvent: (type, detail) => this.handleBeamEvent(type, detail),
      });
      this.phase = 'play';
      this.fade = 1;
      sfx.stopHold();
      return;
    }

    this.mode = 'classic';
    this.beam = null;
    this.buildLevel(lv);
    this.clearTransient();
    this.phase = 'play';
    this.fade = 1;
    this.refresh();
  }

  /** 外部来路（分享链接）进入关卡：严格遵守解锁进度，绝不越权 */
  tryEnterLevel(index) {
    const idx = index | 0;
    if (idx < 0 || idx >= LEVELS.length) return false;
    if (this.isUnlocked(idx)) {
      sfx.unlock();
      this.startLevel(idx);
      return true;
    }
    this.openLevels();
    this.highlightCell = { index: idx, until: this.t + 2.0 };
    this.toast('先点亮前面的关卡');
    return false;
  }

  handleBeamEvent(type, detail) {
    if (type === 'pickup') sfx.pickup();
    else if (type === 'snap') sfx.snap();
    else if (type === 'gateOpen') sfx.gateOpen();
    else if (type === 'gateClose') sfx.gateClose();
    else if (type === 'crystalLit') sfx.chime((detail && detail.index) || 0);
    else if (type === 'holdTick') sfx.setHold((detail && detail.ratio) || 0);
    else if (type === 'holdBreak' || type === 'restart' || type === 'exit' || type === 'selectOpen') sfx.stopHold();
    else if (type === 'absorb') sfx.absorb();
    else if (type === 'fail') {
      sfx.stopHold();
      sfx.fail();
    }
  }

  restart() {
    resetRun(this.nudge);
    this.totalTime = Math.max(0, this.totalTime - this.levelTime);
    this.startLevel(this.levelIndex);
    this.fade = 0.7;
  }

  winFromBeam(info) {
    const lv = this.level;
    this.levelTime = (info && typeof info.time === 'number') ? info.time : (this.beam ? this.beam.elapsed : 0);
    this.totalTime += this.levelTime;
    this.holdTime = HOLD_TIME;
    this.phase = 'win';
    this.winAt = this.t;
    this.dragging = false;
    this.modal = null;
    this._abortPendingReward();
    sfx.stopHold();
    sfx.win();

    const id = lv.id || this.levelIndex + 1;
    const prev = this.save.best[id] || {};
    const hadPrev = prev.time !== undefined;
    const newRecord = hadPrev && this.levelTime < prev.time - 0.01;
    const bestTime = newRecord || !hadPrev ? this.levelTime : prev.time;
    const stars = (info && info.stars) || 3;
    this.save.best[id] = {
      time: bestTime,
      stars: Math.max(prev.stars || 0, stars),
    };
    this.result = {
      levelNo: this.levelIndex + 1,
      levelName: lv.name,
      mode: 'beam',
      newRecord,
      last: this.levelIndex >= LEVELS.length - 1,
    };
    const nxt = this.levelIndex + 1;
    if (nxt < LEVELS.length && nxt > this.save.unlocked) this.save.unlocked = nxt;
    this.commitSave(this.save);
    if (this.onWinPrewarm) this.onWinPrewarm(this);
  }

  /** 进入新一局前必须清掉的输入/弹窗瞬态（不依赖调用者碰巧清理） */
  clearTransient() {
    this.dragging = false;
    this.pressedBtn = null;
    this.hoverBtn = null;
    this.removeMode = false;
    this.removeSel = null;
    this.trail = [];
    this.modal = null;
    this.adToken++; // 旧广告回调作废
  }

  next() {
    const n = this.levelIndex + 1;
    if (n < LEVELS.length) this.startLevel(n);
    else this.goHome(); // 末关按钮文案是"回到首页"，行为必须一致
  }

  isUnlocked(i) {
    return i <= Math.min(this.save.unlocked, LEVELS.length - 1);
  }

  /** 切后台 / 系统中断：与弹窗相互独立，任一个都算暂停 */
  setHidden(v) {
    this.hidden = !!v;
    if (v) {
      this.dragging = false;
      sfx.stopHold();
      if (this.beam) this.beam.pointerUp();
    }
  }

  /** 是否有全屏界面挡着关卡 */
  get paused() {
    return (
      this.hidden ||
      this.phase === 'levels' ||
      this.modal === 'ad' ||
      this.modal === 'skins' ||
      this.modal === 'hint' ||
      !!this.pendingReward
    );
  }

  /* ---------------- 每帧 ---------------- */

  update(dt) {
    this.t += dt;
    this.fade = Math.max(0, this.fade - dt * 2.2);

    // 面板（广告 / 皮肤 / 提示 / 待转发）和选关界面打开时冻结关卡
    if (this.paused) {
      sfx.stopHold(); // 面板/后台期间不留幽灵声
      return;
    }

    if (this.mode === 'beam') {
      if (this.phase === 'play' && this.beam) {
        this.beam.update(dt);
        if (this.beam && this.beam.result) {
          this.holdTime = this.beam.hold;
          this.levelTime = this.beam.elapsed;
          this.allLit = this.beam.result.allLit;
        }
      }
      return;
    }

    if (this.phase === 'title') {
      this.level = this.attractLevel;
      const t = this.t;
      const L = this.lights[0];
      L.pos = { x: 150 + Math.cos(t * 0.31) * 95, y: 640 + Math.sin(t * 0.23) * 330 };
      L.target = { ...L.pos };
      this.refresh();
      this.animateCrystals(dt);
      return;
    }

    if (this.phase === 'play') {
      this.sceneT += dt;
      const k = 1 - Math.exp(-dt * 22);
      for (const L of this.lights) {
        if (L.pos.x === L.target.x && L.pos.y === L.target.y) continue;
        const nx = L.pos.x + (L.target.x - L.pos.x) * k;
        const ny = L.pos.y + (L.target.y - L.pos.y) * k;
        const np = resolveLight({ x: nx, y: ny }, L.pos, this.level.bounds || BOUNDS, this.polys);
        // 距离按"实际位移"累计：走回头路也照算
        this.distance += Math.hypot(np.x - L.pos.x, np.y - L.pos.y);
        L.pos = np;
      }
      this.levelTime += dt;
      this.totalTime += dt;

      // 皮肤拖尾
      const L = this.lights[this.active];
      if (this.dragging && this.skin.trailN > 0) {
        this.trail.push({ x: L.pos.x, y: L.pos.y, life: 1 });
        while (this.trail.length > this.skin.trailN * 2) this.trail.shift();
      }
      for (const p of this.trail) p.life -= dt * 1.6;
      this.trail = this.trail.filter((p) => p.life > 0);
    }

    this.refresh();
    this.animateCrystals(dt);

    if (this.phase === 'play') {
      const allLit = this.crystals.every((c) => c.lit);
      if (allLit || this.levelTime >= 4) this.teachHidden = true;
      if (allLit) {
        this.holdTime += dt;
        // 蓄力声只调参数，不新建振荡器；进度 0..1 驱动亮度
        sfx.setHold(this.holdTime / HOLD_TIME);
        if (this.holdTime >= HOLD_TIME) this.win();
      } else {
        if (this.holdTime > 0.15) sfx.holdBreak();
        this.holdTime = 0;
        sfx.stopHold();
      }
      if (this.classicTut) {
        stepTutorial(this.classicTut, { allLit, hold: this.holdTime });
      }
      // 读秒失败计数与灯泡引导
      stepAttempt(this.nudge, {
        allLit,
        holdTime: this.holdTime,
        won: this.phase === 'win',
        now: this.t,
      });
      const safeToShow =
        this.phase === 'play' && !this.dragging && !this.modal && !this.hidden && !this.removeMode;
      if (safeToShow && this.nudge.pending) showNudge(this.nudge, this.t);
    }
  }

  animateCrystals(dt) {
    for (const c of this.crystals) {
      const target = c.lit ? 1 : 0;
      c.glow += (target - c.glow) * (1 - Math.exp(-dt * 9));
      c.flash = Math.max(0, c.flash - dt * 1.6);
      if (c.lit && !c.wasLit) {
        c.flash = 1;
        if (this.phase === 'play') sfx.chime(this.crystals.indexOf(c));
      }
      c.wasLit = c.lit;
    }
  }

  /** 指定时刻仍然参与遮挡的障碍（移除的、被移除的移动物都不算） */
  polysAt(t) {
    const out = [];
    this.level.blocks.forEach((b, i) => {
      if (!this.removed.has(`b${i}`)) out.push(b);
    });
    this.movers.forEach((m, i) => {
      if (!this.removed.has(`m${i}`)) out.push(moverPoly(m, t));
    });
    return out;
  }

  activePolys() {
    return this.polysAt(this.sceneT);
  }

  refresh() {
    this.polys = this.activePolys();
    for (const c of this.crystals) {
      c.seenBy = [];
      c.rayEnds = [];
      let lit = true;
      for (const li of c.def.lights) {
        const L = this.lights[li];
        if (!L) continue;
        const end = rayEnd(L.pos, c, this.polys);
        c.seenBy[li] = !end.blocked;
        c.rayEnds[li] = end;
        if (end.blocked) lit = false;
      }
      c.lit = lit;
    }
    this.bandsR = [];
    this.bandsL = [];
    for (const L of this.lights) {
      for (const poly of this.polys) {
        if (this.wallR) {
          const r = shadowIntervalOn(L.pos, poly, this.wallR.cx);
          if (r) this.bandsR.push({ ...r, poly });
        }
        if (this.wallL) {
          const l = shadowIntervalOn(L.pos, poly, this.wallL.cx);
          if (l) this.bandsL.push({ ...l, poly });
        }
      }
    }
    this.bands = this.bandsR;
    this.allLit = this.crystals.every((c) => c.lit);
  }

  win(persistSave = true) {
    this.phase = 'win';
    this.winAt = this.t;
    this.holdTime = HOLD_TIME;
    this._abortPendingReward();
    sfx.win();

    const id = this.level.id || this.levelIndex + 1;
    const prev = this.save.best[id] || {};
    const hadPrev = prev.time !== undefined;
    const newTime = !hadPrev || this.levelTime < prev.time;
    const newRecord = hadPrev && this.levelTime < prev.time - 0.01;
    this.save.best[id] = {
      time: newTime ? this.levelTime : prev.time,
    };
    this.result = {
      levelNo: this.levelIndex + 1,
      levelName: this.level.name,
      mode: 'classic',
      newRecord,
      last: this.levelIndex >= LEVELS.length - 1,
    };
    const nxt = this.levelIndex + 1;
    if (nxt < LEVELS.length && nxt > this.save.unlocked) this.save.unlocked = nxt;
    if (persistSave) this.commitSave(this.save);
    if (this.onWinPrewarm) this.onWinPrewarm(this);
  }

  /* ---------------- 提示 ---------------- */

  /** 这盏灯附近最近的可行位置（粗网格；只在点提示时算一次） */
  findSolution(lightIndex, step = 8) {
    const L = this.lights[lightIndex];
    const mine = this.crystals.filter((c) => c.def.lights.includes(lightIndex));
    const needHold = this.movers.length > 0;
    // 用"当前这局"的有效障碍：已移除的不算，移动物按采样时刻求
    const blockedNow = (p) => this.polysAt(this.sceneT).some((poly) => pointInPolygon(p, poly));
    const okAt = (p) => {
      if (blockedNow(p)) return false; // 不能建议把光放进障碍内部
      if (!needHold) {
        return mine.every((c) => isVisibleAt(p, c, this.polysAt(this.sceneT), [], this.sceneT));
      }
      // 有移动障碍时要能连续保持 3 秒
      let run = 0;
      for (let k = 0; k < 140; k++) {
        const tt = this.sceneT + k * 0.08;
        const good = mine.every((c) => isVisibleAt(p, c, this.polysAt(tt), [], tt));
        run = good ? run + 0.08 : 0;
        if (run >= HOLD_TIME) return true;
      }
      return false;
    };
    let best = null;
    const B = this.level.bounds || BOUNDS;
    for (let y = B.y0; y <= B.y1; y += step) {
      for (let x = B.x0; x <= B.x1; x += step) {
        if (!okAt({ x, y })) continue;
        const d = Math.hypot(x - L.pos.x, y - L.pos.y);
        if (!best || d < best.d) best = { x, y, d };
      }
    }
    return best;
  }

  /** 当前挡得最多的一块遮挡物 */
  blockingPoly() {
    const L = this.lights[this.active];
    const mine = this.crystals.filter((c) => c.def.lights.includes(this.active) && !c.lit);
    let best = null;
    let bestN = 0;
    for (const poly of this.polys) {
      let n = 0;
      for (const c of mine) {
        if (rayEnd(L.pos, c, [poly]).blocked) n++;
      }
      if (n > bestN) {
        bestN = n;
        best = poly;
      }
    }
    return best;
  }

  computeHint(tier) {
    const L = this.lights[this.active];
    if (tier === 1) {
      const sol = this.findSolution(this.active);
      if (!sol) {
        this.hint = { tier, text: '这盏灯暂时找不到位置，先试试调另一盏' };
        return;
      }
      // 提示要说"屏幕上"的方向，所以先把两点投到屏幕再算角度
      const a = sceneToScreen(L.pos, this.sceneLayout, this.sceneDir);
      const b = sceneToScreen(sol, this.sceneLayout, this.sceneDir);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const oct = ((Math.round(ang / (Math.PI / 4)) + 2) % 8 + 8) % 8;
      this.hint = {
        tier,
        text: `光要往「${DIRS[oct]}」挪。离墙越远，影子越小`,
        point: null,
      };
    } else if (tier === 2) {
      const poly = this.blockingPoly();
      this.hint = {
        tier,
        text: poly ? '挡住光的是这一块，让它的影子挪开' : '光路暂时是通的，看影子什么时候扫过来',
        block: poly,
      };
    } else {
      const sol = this.findSolution(this.active, 6);
      this.hint = {
        tier,
        text: sol ? '把光放在这里，保持 3 秒' : '再等等，移动的障碍会让出位置',
        point: sol ? { x: sol.x, y: sol.y, until: this.t + 6 } : null,
      };
    }
  }

  hintFree(tier) {
    if (this.mode === 'beam') return this.beamHintFree(tier);
    return this.level.tier <= 2 || tier === 1;
  }

  beamHintUnlocked(id = this.level && this.level.id) {
    return !!(id && this.save && this.save.hints && this.save.hints[id]);
  }

  /** 光学关提示阶梯：第 1 级文字思路永久免费；第 2 级目标落点教学关或已解锁关免费，其余挑战关走 rewardPolicy */
  beamHintFree(tier) {
    if (tier <= 1) return true;
    return !!this.level.tutorial || this.beamHintUnlocked();
  }

  /** 统一奖励决策执行：free / claim / video / shareTrial */
  requestReward(action, apply, meta = {}) {
    const policy = rewardPolicy(action, this, {
      ...(this.rewardPolicyOpts || {}),
      ...(meta.skinId ? { skinId: meta.skinId } : {}),
    });

    if (policy.mode === 'free') {
      apply('free');
      return policy;
    }
    if (policy.mode === 'claim') {
      apply('claim');
      return policy;
    }
    if (policy.mode === 'video') {
      this.startAd(() => apply('video'), { placement: policy.placement });
      return policy;
    }

    // shareTrial：内存级 pending + 切后台/回前台墙钟判定（无法验证好友是否真正收到）
    if (this.pendingReward || this.modal === 'ad' || ads.isBusy() || this.hidden) {
      this.toast('当前操作正在进行，请稍候');
      return policy;
    }

    const policyPlatform = (this.rewardPolicyOpts && this.rewardPolicyOpts.platform) || plat.kind;
    const settlement = policyPlatform === 'wx' ? 'wx' : 'web';

    const now = this.getNow();
    const token = ++this.adToken;
    this.dragging = false;
    if (this.beam) this.beam.pointerUp();

    const pending = {
      token,
      runId: this.runId,
      levelId: (this.level && this.level.id) || 0,
      phase: this.phase,
      action,
      settlement,
      targetKey: meta.targetKey || '',
      placement: policy.placement,
      issuedMs: now,
      hiddenMs: null,
      expiresMs: now + SHARE_EXPIRE_MS,
      settled: false,
      returnModal: this.modal,
      returnRemoveMode: this.removeMode,
      returnRemoveSel: this.removeSel,
    };
    this.pendingReward = pending;
    this._pendingApply = apply;

    // 微信端：前台 4s 内未收到 onHide 自动取消；Web 端：不设 4s noHide，仅保留 60s 安全过期兜底
    if (typeof setTimeout === 'function') {
      if (settlement === 'wx') {
        this._pendingTimer = setTimeout(() => {
          if (this.pendingReward && this.pendingReward.token === token && !this.pendingReward.settled && this.pendingReward.hiddenMs === null) {
            this.cancelPendingReward(token, '未检测到切换，可重试');
          }
        }, SHARE_HIDE_WINDOW_MS);
      } else {
        this._pendingTimer = setTimeout(() => {
          if (this.pendingReward && this.pendingReward.token === token && !this.pendingReward.settled) {
            this.cancelPendingReward(token, '已过期，请重新尝试');
          }
        }, SHARE_EXPIRE_MS);
      }
    }

    if (typeof this.onShareReward !== 'function') {
      this.cancelPendingReward(token, '暂时无法转发');
      return policy;
    }

    try {
      const res = this.onShareReward(this, pending);
      if (res && res.ok === false) {
        this.cancelPendingReward(token, '暂时无法转发');
      }
    } catch {
      this.cancelPendingReward(token, '暂时无法转发');
    }
    return policy;
  }

  _clearPendingTimer() {
    if (this._pendingTimer !== null) {
      clearTimeout(this._pendingTimer);
      this._pendingTimer = null;
    }
  }

  _abortPendingReward(msg = '') {
    this._clearPendingTimer();
    const had = !!this.pendingReward;
    if (this.pendingReward) this.pendingReward.settled = true;
    this.pendingReward = null;
    this._pendingApply = null;
    if (had && msg) this.toast(msg);
  }

  completePendingReward(token, source = 'shareTrial', successToast = '') {
    const p = this.pendingReward;
    if (!p || p.settled || typeof token !== 'number' || p.token !== token) return false;
    const now = this.getNow();
    const expired = now > p.expiresMs;
    const sameContext =
      p.token === this.adToken &&
      p.runId === this.runId &&
      p.levelId === ((this.level && this.level.id) || 0) &&
      p.phase === this.phase &&
      this.modal !== 'ad';
    const apply = this._pendingApply;
    this._clearPendingTimer();
    p.settled = true;
    this.pendingReward = null;
    this._pendingApply = null;
    if (expired || !sameContext) {
      if (expired) this.toast('已过期，请重新尝试');
      return false;
    }
    try {
      if (typeof apply === 'function') apply(source);
      if (successToast) this.toast(successToast);
    } finally {
      if (!this.hidden && this.modal !== 'ad') sfx.resume();
    }
    return true;
  }

  cancelPendingReward(token, msg = '') {
    const p = this.pendingReward;
    if (!p || p.settled || typeof token !== 'number' || p.token !== token) return false;
    this._clearPendingTimer();
    p.settled = true;
    this.pendingReward = null;
    this._pendingApply = null;
    if (msg) this.toast(msg);
    return true;
  }

  /** 应用切后台（墙钟）：仅微信端 shareTrial 状态机接受发起后 0..4000ms 内首次 hide */
  onAppHide(nowMs = this.getNow()) {
    const p = this.pendingReward;
    if (!p || p.settled || p.settlement !== 'wx' || p.hiddenMs !== null) return false;
    const dt = nowMs - p.issuedMs;
    if (dt >= 0 && dt <= SHARE_HIDE_WINDOW_MS) {
      p.hiddenMs = nowMs;
      this._clearPendingTimer();
      return true;
    }
    this.cancelPendingReward(p.token, '未检测到切换，可重试');
    return false;
  }

  /** 应用回前台（墙钟）：仅微信端 shareTrial 状态机原子结算一次，切关/过期/短返均不发奖 */
  onAppShow(nowMs = this.getNow()) {
    const p = this.pendingReward;
    if (!p || p.settled || p.settlement !== 'wx') return false;
    if (p.hiddenMs === null) return false;

    const apply = this._pendingApply;
    const expired = nowMs > p.expiresMs;
    const sameContext =
      p.runId === this.runId &&
      p.levelId === ((this.level && this.level.id) || 0) &&
      p.phase === this.phase &&
      this.modal !== 'ad';
    const awayMs = nowMs - p.hiddenMs;

    // 原子清理，防止重复 onShow 重入
    this._clearPendingTimer();
    p.settled = true;
    this.pendingReward = null;
    this._pendingApply = null;

    if (p.token !== this.adToken || !sameContext || expired) {
      if (expired) this.toast('已过期，请重新尝试');
      return false;
    }
    if (awayMs < 0 || awayMs < SHARE_MIN_AWAY_MS) {
      // 短返保留原面板与选择
      this.modal = p.returnModal;
      this.removeMode = p.returnRemoveMode;
      this.removeSel = p.returnRemoveSel;
      this.toast('请转发给好友后返回领取');
      return false;
    }

    try {
      if (typeof apply === 'function') apply('shareTrial');
    } finally {
      if (!this.hidden && this.modal !== 'ad') sfx.resume();
    }
    return true;
  }

  requestBeamHint(tier) {
    if (!this.beam) return;
    if (tier === 1) {
      this.beamHintText = this.level.hint || '拖动光学元件，使光路照亮全部水晶并稳住 3 秒。';
      this.beam.showFeedback(this.beamHintText, 4.5);
      this.hintTier = Math.max(this.hintTier, 1);
      this.modal = null;
      sfx.hint();
      return;
    }
    if (this.beam.hintRings) {
      this.modal = null;
      return;
    }
    const id = this.level.id;
    const apply = (source = 'free') => {
      if (!this.beam) return;
      if (source !== 'free') {
        if (!this.save.hints) this.save.hints = {};
        this.save.hints[id] = true;
        this.commitSave(this.save);
      }
      this.beam.hintRings = true;
      this.hintTier = Math.max(this.hintTier, 2);
      this.modal = null;
      sfx.hint();
      this.toast(source === 'video' ? '广告奖励已到账：落点提示已解锁' : REWARD_SUCCESS_TEXT.beamSnapHint);
    };
    this.requestReward('beamSnapHint', apply, { targetKey: `beam:${id}` });
  }

  requestHint(tier) {
    if (this.mode === 'beam') {
      this.requestBeamHint(tier);
      return;
    }
    // 第 3 级解锁后本局可切灯复看
    if (tier === 3 && this.positionGranted) {
      this.computeHint(3);
      this.modal = null;
      sfx.hint();
      return;
    }
    if (tier <= this.hintTier) return;
    const apply = (source = 'free') => {
      if (tier === 3) this.positionGranted = true;
      this.hintTier = Math.max(this.hintTier, tier);
      this.computeHint(tier);
      this.modal = null;
      sfx.hint();
      if (source === 'video') this.toast('广告奖励已到账：提示已解锁');
      else if (source === 'shareTrial' || source === 'claim') {
        if (tier === 3) this.toast(REWARD_SUCCESS_TEXT.positionHint);
      }
    };
    if (tier === 3) {
      this.requestReward('positionHint', apply, { targetKey: `pos:${this.level.id}` });
    } else if (tier === 2) {
      this.requestReward('removeObstacle', apply, { targetKey: `rm:${this.level.id}` });
    } else {
      apply('free');
    }
  }

  startAd(onDone, opts = {}) {
    if (this.pendingReward || this.modal === 'ad' || ads.isBusy()) {
      if (this.pendingReward) this.toast('当前操作正在进行，请稍候');
      return; // 防重复点击 / 并发展示 / 与 shareTrial 双向互斥
    }
    const placement = opts && opts.placement ? opts.placement : 'default';

    // 微信端未配置广告位时直接温和提示，不闪烁黑屏遮罩、不打断背景音乐
    if (ads.provider === 'wx' && !ads.isAvailable(placement)) {
      this.toast(ERROR_TEXT.unconfigured);
      return;
    }

    const token = ++this.adToken;
    this.modal = 'ad';
    this.dragging = false;
    if (this.beam) this.beam.pointerUp();
    this.adProgress = null; // null = 真实广告，进度未知
    sfx.suspend();

    // 无论成功、失败、同步抛错、Promise 拒绝，都必须把弹窗收掉并恢复音频
    const finish = (res) => {
      try {
        if (token !== this.adToken) return; // 切关 / 重开：旧回调作废
        if (this.modal === 'ad') this.modal = null;
        this.adProgress = null;
        const ok =
          res === 'completed' ||
          !!(res && (res.rewarded === true || res.status === 'completed'));
        if (ok) {
          onDone();
          return;
        }
        const status =
          typeof res === 'string'
            ? res
            : res && res.status
              ? res.status
              : 'error';
        const msg =
          (res && typeof res === 'object' && res.message) ||
          (status === 'cancelled'
            ? ERROR_TEXT.closed
            : ERROR_TEXT[status] || ERROR_TEXT.unavailable);
        this.toast(msg);
      } finally {
        if (!this.hidden) sfx.resume();
      }
    };

    try {
      const p = ads.showRewarded(placement, (k) => {
        if (token === this.adToken) this.adProgress = k;
      });
      Promise.resolve(p).then(finish, (e) => finish({ status: 'error', detail: e }));
    } catch (e) {
      finish({ status: 'error', detail: e });
    }
  }

  /* ---------------- 转发 ---------------- */

  openShare() {
    if (!this.result) return;
    if (typeof this.onForward === 'function') this.onForward(this);
  }

  toast(msg) {
    this.toastMsg = msg;
    this.toastUntil = this.t + 2.2;
  }

  /** 底栏五个动作的唯一切入口（点击与无障碍按钮都走这里） */
  activate(id) {
    if (id === 'hint') {
      if (this.phase === 'play') {
        dismissNudge(this.nudge); // 玩家已经去看灯泡了
        if (this.beam) this.beam.pointerUp();
        this.modal = 'hint';
      }
    } else if (id === 'restart') {
      if (this.phase === 'play') this.restart();
    } else if (id === 'levels') this.openLevels();
    else if (id === 'skin') this.openSkins();
    else if (id === 'home') this.goHome();
  }

  /* ---------------- 移除障碍（二级提示） ---------------- */

  enterRemoveMode() {
    this.modal = null;
    this.removeMode = true;
    this.removeSel = null;
    this.hint = null;
    this.dragging = false;
  }

  exitRemoveMode() {
    this.removeMode = false;
    this.removeSel = null;
  }

  obstacleKey(kind, index) {
    return kind === 'block' ? `b${index}` : `m${index}`;
  }

  /** 点选障碍：静态挡板优先，其次是移动障碍（含干扰角色） */
  selectObstacleAt(x, y) {
    for (let i = 0; i < this.level.blocks.length; i++) {
      if (this.removed.has(`b${i}`)) continue;
      if (pointInPolygon({ x, y }, this.level.blocks[i])) return { kind: 'block', index: i };
    }
    for (let i = 0; i < this.movers.length; i++) {
      if (this.removed.has(`m${i}`)) continue;
      if (pointInPolygon({ x, y }, moverPoly(this.movers[i], this.sceneT))) return { kind: 'mover', index: i };
    }
    return null;
  }

  confirmRemove() {
    const sel = this.removeSel;
    if (!sel) return;
    const key = this.obstacleKey(sel.kind, sel.index);
    const apply = () => {
      this.removed.add(key);
      this.removeSel = null;
      this.removeMode = false;
      this.hintTier = Math.max(this.hintTier, 2);
      this.refresh();
      sfx.hint();
      this.toast(REWARD_SUCCESS_TEXT.removeObstacle);
    };
    this.requestReward('removeObstacle', apply, { targetKey: `${this.level.id}:${key}` });
  }

  /* ---------------- 皮肤 ---------------- */

  skinUnlocked(id) {
    return this.save.skins.unlocked.includes(id);
  }

  equipSkin(id) {
    if (!this.skinUnlocked(id)) return;
    this.save.skins.equipped = id;
    this.skin = skinById(id);
    this.commitSave(this.save);
    this.toast(`已换上「${this.skin.name}」`);
  }

  unlockSkin(id) {
    if (this.skinUnlocked(id)) {
      this.equipSkin(id);
      return;
    }
    this.requestReward('unlockSkin', () => {
      if (!this.save.skins.unlocked.includes(id)) this.save.skins.unlocked.push(id);
      this.save.skins.equipped = id;
      this.skin = skinById(id);
      this.commitSave(this.save);
      this.toast(`已解锁「${this.skin.name}」`);
    }, { skinId: id, targetKey: `skin:${id}` });
  }

  /* ---------------- 选关 ---------------- */

  openLevels() {
    if (this.phase === 'levels') return; // 防重复
    this.levelsFrom = this.phase;
    this.phase = 'levels';
    this.modal = null;
    this.removeMode = false;
    this.dragging = false;
    this.pressedBtn = null;
    this.fade = 1;
  }

  /** 关掉选关：从关卡里进来的就回到那一关（暂停状态原样保留） */
  closeLevels() {
    const back = this.levelsFrom === 'play' ? 'play' : 'title';
    this.levelsFrom = null;
    this.phase = back;
    this.fade = 0.45;
  }

  /** 返回首页：清干净拖动 / 计时 / 遮罩，但保留存档 */
  goHome() {
    sfx.stopHold();
    this.mode = 'classic';
    this.beam = null;
    this.beamHintText = '';
    this.classicTut = null;
    this.dragging = false;
    this.removeMode = false;
    this.removeSel = null;
    this.modal = null;
    this.result = null;
    this.hint = null;
    this.hintTier = 0;
    this.positionGranted = false;
    this.holdTime = 0;
    this.levelTime = 0;
    this.distance = 0;
    this.trail = [];
    this.pressedBtn = null;
    this.hoverBtn = null;
    this.levelsFrom = null;
    this.highlightCell = null;
    this.hidden = false; // 微信切后台 / 系统中断
    this._abortPendingReward();
    this.nudge = createNudgeState();
    if (this.save && this.save.audio) {
      sfx.setBgm(this.save.audio.bgm);
      sfx.setSfx(this.save.audio.sfx);
    }
    this.adToken++; // 作废还没回来的广告回调
    this.buildLevel(this.attractLevel);
    this.phase = 'title';
    this.fade = 1;
  }

  openSkins() {
    if (this.phase !== 'play' && this.phase !== 'title' && this.phase !== 'win') return;
    this.modal = 'skins';
  }

  levelCleared(i) {
    const id = LEVELS[i].id;
    return !!(this.save.best[id] || (this.save.clearedLegacy && this.save.clearedLegacy[id]));
  }

  levelCell(i) {
    const cols = 5;
    const cw = 116;
    const ch = 58;
    const gx = 12;
    const gy = 7;
    const x0 = (720 - (cols * cw + (cols - 1) * gx)) / 2;
    const col = i % cols;
    const row = Math.floor(i / cols);
    return { x: x0 + col * (cw + gx), y: 268 + row * (ch + gy), w: cw, h: ch };
  }

  /* ---------------- 输入 ---------------- */

  pointerDown(x, y) {
    if (this.modal === 'ad') return;

    if (this.modal === 'skins') {
      SKINS.forEach((sk, i) => {
        if (this.inRect(this.skinRow(i), x, y)) {
          if (this.skinUnlocked(sk.id)) this.equipSkin(sk.id);
          else this.unlockSkin(sk.id);
        }
      });
      if (this.inRect(this.ui.skinClose, x, y)) this.modal = null;
      return;
    }

    if (this.modal === 'hint') {
      if (this.mode === 'beam' && this.beam) {
        if (this.inRect(this.hintRow(0), x, y)) this.requestBeamHint(1);
        else if (this.inRect(this.hintRow(1), x, y)) this.requestBeamHint(2);
        else if (this.inRect(this.ui.close, x, y)) this.modal = null;
        return;
      }
      if (this.inRect(this.hintRow(0), x, y)) this.requestHint(1);
      else if (this.inRect(this.hintRow(1), x, y)) this.enterRemoveMode();
      else if (this.inRect(this.hintRow(2), x, y)) this.requestHint(3);
      else if (this.inRect(this.ui.close, x, y)) this.modal = null;
      return;
    }

    if (this.phase === 'levels') {
      for (let i = 0; i < LEVELS.length; i++) {
        if (this.inRect(this.levelCell(i), x, y)) {
          if (this.isUnlocked(i)) {
            sfx.unlock();
            this.startLevel(i);
          } else {
            this.toast('还没解锁，先通关前一关');
          }
          return;
        }
      }
      if (this.inRect(this.ui.back, x, y)) this.closeLevels();
      else if (this.inRect(this.ui.skinBtn, x, y)) this.modal = 'skins';
      return;
    }

    if (this.phase === 'title') {
      if (this.hitStart(x, y)) {
        sfx.unlock();
        this.startLevel(Math.min(this.save.unlocked, LEVELS.length - 1), { resetTime: true });
      } else if (this.inRect(this.ui.levels, x, y)) {
        sfx.unlock();
        this.openLevels();
      } else if (this.inRect(this.ui.skins, x, y)) {
        sfx.unlock();
        this.modal = 'skins';
      } else if (this.inRect(this.ui.audioBgm, x, y)) {
        this.toggleAudio('bgm');
      } else if (this.inRect(this.ui.audioSfx, x, y)) {
        this.toggleAudio('sfx');
      }
      return;
    }

    if (this.phase === 'win') {
      if (this.hitNext(x, y)) this.next();
      else if (this.hitAgain(x, y)) this.restart();
      else if (this.inRect(this.ui.winLevels, x, y)) this.openLevels();
      else if (this.hitShare(x, y)) {
        this.pressedBtn = { name: 'share', until: this.t + 0.18 };
        this.forwardHintShown = true;
        this.openShare();
      }
      return;
    }

    // 移除模式：只处理选障碍和确认/取消
    if (this.removeMode) {
      if (this.inRect(this.ui.removeCancel, x, y)) {
        this.exitRemoveMode();
        return;
      }
      if (this.inRect(this.ui.removeOk, x, y)) {
        this.confirmRemove();
        return;
      }
      const sp = inBand({ x, y }, this.sceneLayout) ? screenToScene({ x, y }, this.sceneLayout, this.sceneDir) : null;
      const sel = sp ? this.selectObstacleAt(sp.x, sp.y) : null;
      if (sel) this.removeSel = sel;
      return;
    }

    // 底栏按钮：命中即处理并 return，绝不会顺手把光源拖起来
    const btn = this.buttonAt(x, y);
    if (btn) {
      this.pressedBtn = { name: btn, until: this.t + 0.18 };
      this.dragging = false;
      this.activate(btn);
      return;
    }

    if (this.mode === 'beam') {
      if (this.beam && !this.modal) {
        const bp = beamScreenToWorld(x, y);
        this.beam.pointerDown(bp.x, bp.y);
      }
      return;
    }

    if (!inBand({ x, y }, this.sceneLayout)) return; // 点在玩法带之外：不开始拖拽
    sfx.unlock();
    const sp = screenToScene({ x, y }, this.sceneLayout, this.sceneDir);
    // 点到哪盏灯就拖哪盏。旋转后命中半径按屏幕像素给，手感一致
    let pick = -1;
    let bd = 80;
    this.lights.forEach((L, i) => {
      const d = Math.hypot(L.pos.x - sp.x, L.pos.y - sp.y);
      if (d < bd) {
        bd = d;
        pick = i;
      }
    });
    if (pick >= 0) this.active = pick;
    this.dragging = true;
    this.lights[this.active].target = { x: sp.x, y: sp.y };
  }

  pointerMove(x, y) {
    if (this.mode === 'beam') {
      if (this.phase === 'play' && !this.modal && this.beam) {
        const bp = beamScreenToWorld(x, y);
        this.beam.pointerMove(bp.x, bp.y);
      }
      return;
    }
    if (!this.dragging || this.phase !== 'play' || this.modal || this.removeMode) return;
    // 拖动过程中允许手指移出玩法带，但坐标始终按同一套逆变换
    const sp = screenToScene({ x, y }, this.sceneLayout, this.sceneDir);
    this.lights[this.active].target = { x: sp.x, y: sp.y };
  }

  pointerUp() {
    if (this.mode === 'beam') {
      if (this.beam) this.beam.pointerUp();
      return;
    }
    this.dragging = false;
  }

  /** 音乐 / 音效开关（首页两个小胶囊），偏好写进存档 */
  toggleAudio(kind) {
    const a = this.save.audio || { bgm: true, sfx: true };
    a[kind] = !a[kind];
    this.save.audio = a;
    this.commitSave(this.save);
    if (kind === 'bgm') {
      sfx.setBgm(a.bgm);
      if (a.bgm) sfx.unlock();
      this.toast(a.bgm ? '音乐已开启' : '音乐已关闭');
    } else {
      sfx.setSfx(a.sfx);
      if (a.sfx) {
        sfx.unlock();
        sfx.hint();
      }
      this.toast(a.sfx ? '音效已开启' : '音效已关闭');
    }
  }

  nudge(dx, dy) {
    if (this.mode === 'beam') return;
    if (this.phase !== 'play' || this.modal || this.removeMode) return;
    // 传进来的是"屏幕方向"，先转成逻辑方向，玩家按上下左右才和画面对得上
    const d = screenDirToScene(dx, dy);
    dx = d.x;
    dy = d.y;
    const L = this.lights[this.active];
    const B = this.level.bounds || BOUNDS;
    L.target = {
      x: Math.max(B.x0, Math.min(B.x1, L.target.x + dx)),
      y: Math.max(B.y0, Math.min(B.y1, L.target.y + dy)),
    };
  }

  /* ---------------- 布局 ---------------- */

  get ui() {
    return {
      start: { x: 240, y: 700, w: 240, h: 80 },
      levels: { x: 240, y: 802, w: 240, h: 58 },
      skins: { x: 240, y: 880, w: 240, h: 58 },
      audioBgm: { x: 128, y: 974, w: 212, h: 54 },
      audioSfx: { x: 380, y: 974, w: 212, h: 54 },
      // 底栏五个图标（见 bottomBar）
      back: { x: 172, y: 1090, w: 180, h: 56 },
      skinClose: { x: 250, y: 830, w: 220, h: 56 },
      skinBtn: { x: 372, y: 1090, w: 180, h: 56 },
      removeOk: { x: 180, y: 1002, w: 360, h: 64 },
      removeCancel: { x: 250, y: 1078, w: 220, h: 56 },
      // 统一极简结算页按钮：主 CTA + 双列次级（重玩本关 | 选关）+ 右上角转发箭头
      next: { x: 136, y: 680, w: 448, h: 84 },
      again: { x: 136, y: 786, w: 214, h: 68 },
      winLevels: { x: 370, y: 786, w: 214, h: 68 },
      share: { x: 536, y: 374, w: 92, h: 92 },
      close: { x: 250, y: 1058, w: 220, h: 56 },
    };
  }

  /**
   * 底栏：选关 → 重来 → 提示 → 皮肤 → 首页。
   * 视觉圆 48，命中区 92×92（360 CSS 宽的手机上约 46 CSS px），相邻命中区不重叠。
   * 绘制、命中、悬停提示、无障碍顺序都读这一份数据。
   */
  get bottomBar() {
    const items = [
      { id: 'levels', label: '选关' },
      { id: 'restart', label: '重来' },
      { id: 'hint', label: '提示' },
      { id: 'skin', label: '光源皮肤' },
      { id: 'home', label: '返回首页' },
    ];
    const gap = 96;
    const cx0 = 360 - gap * 2;
    return items.map((it, i) => {
      const cx = cx0 + i * gap;
      const cy = 1174;
      return { ...it, cx, cy, x: cx - 24, y: cy - 24, w: 48, h: 48, hx: cx - 46, hy: cy - 46, hw: 92, hh: 92 };
    });
  }

  /** 底部按钮：返回 id，方便命中、悬停提示和无障碍 */
  buttonAt(x, y) {
    if (this.phase !== 'play' || this.modal || this.removeMode) return null;
    for (const b of this.bottomBar) {
      if (x >= b.hx && x <= b.hx + b.hw && y >= b.hy && y <= b.hy + b.hh) return b.id;
    }
    return null;
  }

  press(name) {
    this.pressedBtn = { name, until: this.t + 0.18 };
  }

  hintRow(i) {
    return { x: 76, y: 470 + i * 92, w: 568, h: 78 };
  }

  skinRow(i) {
    return { x: 76, y: 300 + i * 108, w: 568, h: 92 };
  }

  inRect(r, x, y) {
    return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }
  hitStart(x, y) {
    return this.inRect(this.ui.start, x, y);
  }
  hitNext(x, y) {
    return this.inRect(this.ui.next, x, y);
  }
  hitAgain(x, y) {
    return this.inRect(this.ui.again, x, y);
  }
  hitShare(x, y) {
    return this.inRect(this.ui.share, x, y);
  }
  hitClose(x, y) {
    return this.inRect(this.ui.close, x, y);
  }
}
