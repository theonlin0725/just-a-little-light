// 隔离的管理员测试视角控制器。
// 正式包（wechat/、wechat-v2-demo/）在编译期会被 stub 替换成空模块，不进入产物。
// 本模块不修改普通玩家存档、不写入 projection.save.v3，退出即销毁内存克隆实例。

import { LEVELS, VIEW } from './levels-live.js';
import { SKINS } from './skins.js';
import { sfx } from './audio.js';

export const TEST_ACCESS_ONLY = 'TEST_ACCESS_ONLY';

const TITLE_HIT = { x: 58, y: 310, w: 604, h: 140 };
const LEVELS_HIT = { x: 36, y: 54, w: 152, h: 84 };

export const ADMIN_BADGE = { x: 320, y: 48, w: 116, h: 54 };
export const ADMIN_BADGE_HIT = { x: 312, y: 28, w: 132, h: 92 };

const FONT_UI =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';

function inRect(r, x, y) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * 判断当前运行环境是否允许激活管理员测试入口。
 * 缺失或未知环境一律默认拒绝。
 */
export function isTestAccessAllowed({ platform = 'web', channel = 'release', hostname = '', wxApi = null } = {}) {
  if (platform === 'wx') {
    if (channel === 'trial') {
      try {
        const acct = wxApi && wxApi.getAccountInfoSync ? wxApi.getAccountInfoSync() : null;
        return !!(acct && acct.miniProgram && acct.miniProgram.envVersion === 'trial');
      } catch {
        return false;
      }
    }
    if (channel === 'qa' || channel === 'dev') {
      try {
        const acct = wxApi && wxApi.getAccountInfoSync ? wxApi.getAccountInfoSync() : null;
        const envVer = acct && acct.miniProgram && acct.miniProgram.envVersion;
        if (envVer === 'develop') return true;
        if (envVer === 'release') return false;
        // 开发者工具模拟器有时不返回 envVersion
        const info = wxApi && wxApi.getSystemInfoSync ? wxApi.getSystemInfoSync() : null;
        return !!(info && info.platform === 'devtools');
      } catch {
        return false;
      }
    }
    return false;
  }

  // 浏览器端：仅允许本机开发服务器
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

/**
 * 5 连击口令识别器：
 * - 同一标题区域（首页标题 or 选关标题）5 次有效指尖抬起
 * - 首末 <= 1800ms、相邻 <= 450ms、按下到抬起 <= 350ms、位移 <= 16 逻辑 px
 * - 触发后 800ms 防抖
 */
export function createTapRecognizer({ onTrigger, getNow = () => Date.now() } = {}) {
  let zone = null; // 'title' | 'levels' | null
  let taps = [];
  let activeDown = null;
  let cooldownUntil = 0;

  function reset() {
    zone = null;
    taps = [];
    activeDown = null;
  }

  function zoneFor(game, x, y) {
    if (!game || game.modal) return null;
    if (game.phase === 'title' && inRect(TITLE_HIT, x, y)) return 'title';
    if (game.phase === 'levels' && inRect(LEVELS_HIT, x, y)) return 'levels';
    return null;
  }

  function down(game, x, y) {
    const z = zoneFor(game, x, y);
    if (!z) {
      reset();
      return;
    }
    const now = getNow();
    if (now < cooldownUntil) return;
    if (zone && zone !== z) reset();
    zone = z;
    activeDown = { x, y, at: now, zone: z };
  }

  function move(x, y) {
    if (!activeDown) return;
    const rect = activeDown.zone === 'title' ? TITLE_HIT : LEVELS_HIT;
    if (!inRect(rect, x, y) || Math.hypot(x - activeDown.x, y - activeDown.y) > 16) {
      reset();
    }
  }

  function up(game, x, y, cancelled = false) {
    if (cancelled || !activeDown) {
      reset();
      return false;
    }
    const d = activeDown;
    activeDown = null;
    const now = getNow();
    if (now - d.at > 350) {
      reset();
      return false;
    }
    if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) {
      reset();
      return false;
    }
    const z = zoneFor(game, x, y);
    if (z !== d.zone || Math.hypot(x - d.x, y - d.y) > 16) {
      reset();
      return false;
    }
    if (taps.length && now - taps[taps.length - 1] > 450) {
      taps = [];
    }
    taps.push(now);
    while (taps.length && now - taps[0] > 1800) {
      taps.shift();
    }
    if (taps.length >= 5) {
      reset();
      cooldownUntil = now + 800;
      if (onTrigger) onTrigger();
      return true;
    }
    return false;
  }

  return { down, move, up, reset };
}

/**
 * 隔离的管理员视角控制器。
 * 不污染普通玩家的 Game 实例与存档。
 */
export function createTestAccessController({
  normalGame,
  createGame,
  allowed = false,
  onSwap,
  onToast,
  getNow = () => Date.now(),
} = {}) {
  let isAdmin = false;
  let adminGame = null;
  const tap = createTapRecognizer({
    getNow,
    onTrigger() {
      if (!allowed) return;
      if (isAdmin) exit();
      else enter({ openLevels: true });
    },
  });

  function currentGame() {
    return isAdmin && adminGame ? adminGame : normalGame;
  }

  function enter({ openLevels = true, levelIndex = null } = {}) {
    if (!allowed) return false;
    if (isAdmin && adminGame) {
      if (levelIndex !== null) adminGame.startLevel(levelIndex);
      else if (openLevels) adminGame.openLevels();
      return true;
    }

    const saveClone = JSON.parse(JSON.stringify(normalGame.save));
    const g = createGame({
      loadSave: () => saveClone,
      commitSave: () => {}, // 内存空写回调：绝对不写普通玩家存储
      isTest: true,
    });
    // 仅在此测试实例上覆盖权限判断
    g.isUnlocked = (i) => i >= 0 && i < LEVELS.length;
    g.skinUnlocked = (id) => SKINS.some((s) => s.id === id);
    g.hintFree = () => true;
    g.beamHintFree = () => true;
    g.isAdminView = true;

    // 继承必要的入口回调
    g.onForward = normalGame.onForward;
    g.onShareReward = normalGame.onShareReward;
    g.onWinPrewarm = normalGame.onWinPrewarm;

    adminGame = g;
    isAdmin = true;
    tap.reset();

    if (levelIndex !== null) g.startLevel(levelIndex);
    else if (openLevels) g.openLevels();

    if (onSwap) onSwap(g, true);
    if (onToast) onToast('已进入测试视角 · ADMIN');
    if (levelIndex !== null || !openLevels) {
      g.toast('测试视角 · 点 ADMIN 恢复');
    }
    return true;
  }

  function exit() {
    if (!isAdmin) return false;
    const oldAdmin = adminGame;
    if (oldAdmin) {
      if (oldAdmin.pendingReward && typeof oldAdmin.cancelPendingReward === 'function') {
        oldAdmin.cancelPendingReward(oldAdmin.pendingReward.token);
      }
      oldAdmin.clearTransient();
      oldAdmin.beam = null;
    }
    adminGame = null;
    isAdmin = false;
    tap.reset();

    normalGame.goHome();
    normalGame.openLevels();
    if (normalGame.save && normalGame.save.audio) {
      sfx.setBgm(normalGame.save.audio.bgm);
      sfx.setSfx(normalGame.save.audio.sfx);
    }
    if (onSwap) onSwap(normalGame, false);
    normalGame.toast('已恢复普通视角');
    if (onToast) onToast('已恢复普通视角');
    return true;
  }

  function handleBadgeDown(x, y) {
    if (!allowed || !isAdmin || !adminGame || adminGame.modal) return false;
    if (inRect(ADMIN_BADGE_HIT, x, y)) {
      exit();
      return true;
    }
    return false;
  }

  function drawBadge(ctx, g) {
    if (!allowed || !isAdmin || !g) return;
    if (g.modal) return;
    const r = ADMIN_BADGE;
    ctx.save();
    roundRect(ctx, r.x, r.y, r.w, r.h, 16);
    ctx.fillStyle = 'rgba(10, 20, 32, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(124, 240, 196, 0.78)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#7CF0C4';
    ctx.font = `600 18px ${FONT_UI}`;
    ctx.fillText('ADMIN', r.x + r.w / 2, r.y + r.h / 2 + 1);

    // 选关页补充轻说明
    if (g.phase === 'levels') {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(124, 240, 196, 0.72)';
      ctx.font = `400 17px ${FONT_UI}`;
      ctx.fillText('测试视角 · 点 ADMIN 恢复', VIEW.w / 2, 212);
    }
    ctx.restore();
  }

  return {
    marker: TEST_ACCESS_ONLY,
    get allowed() { return allowed; },
    get isAdmin() { return isAdmin; },
    currentGame,
    enter,
    exit,
    tap,
    handleBadgeDown,
    drawBadge,
  };
}
