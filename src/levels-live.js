// 运行时主线 60 关：
//   * 1–19 关：经典投影精选（1–14 镜像为左侧目标，15–19 保留上下双岸左右真墙）
//   * 20–30 关：光学入门 11 关（无倒计时渐进教学）
//   * 31–60 关：六个五关波段（融合 10 关多光源 + 9 关慢速动态挡板）
//
// 渲染、判定、提示、验证器均从这里读取同一份 LEVELS（长度严格 60）。

import { LEVELS as RAW, VIEW, WALL, WALL_L, BOUNDS, BOUNDS_DUAL, HOLD_TIME } from './levels.js';
import { CAMPAIGN_BEAM_LEVELS, CAMPAIGN_CHAPTERS } from './campaign-beam-levels.js';
import { mirrorLevel } from './mirror.js';
import { fitLevel } from './fit.js';

export const WALL_SQUASH = 0.75; // 已固化在生成数据里，运行时不再重复压缩
export { VIEW, WALL, WALL_L, BOUNDS, BOUNDS_DUAL, HOLD_TIME, CAMPAIGN_CHAPTERS };

/** 经典篇关卡上限（含） */
export const CLASSIC_LEVEL_COUNT = 19;
/** 镜像上限（新序号：1–14 为单左镜像墙，15–19 保留双岸左右真墙） */
export const MIRROR_THROUGH = 14;

/** 精选经典源关 ID（按新序号 1–19 排列） */
export const CLASSIC_PICKS = [1, 2, 3, 13, 14, 15, 18, 19, 22, 33, 25, 27, 28, 31, 37, 41, 45, 49, 60];

const CLASSIC_NAMES = [
  '初次投光', '一线天', '双星', '走影', '摆渡',
  '双摆', '潮汐', '呼吸', '巡夜', '心电',
  '双生', '两仪', '交辉', '合流', '双岸',
  '双门', '潮间带', '双灯双岸', '两岸尽明',
];

const CLASSIC_TIPS = {
  1: '拖动光源，照亮水晶',
  2: '从两块挡板之间的窄缝穿过去',
  3: '两颗都要亮，位置要同时照顾上下',
  4: '等影子移开再停住',
  8: '亮圈后会膨胀，等它缩回去',
  11: '两盏光各自点亮同色形水晶',
  12: '双色水晶需要两盏光同时照亮',
  15: '上下两岸的水晶要同时亮着',
  19: '两岸、两盏灯、会动的影子',
};

// [周期秒, 各 mover 的 phase, shape 等比系数, path 的 y 增量]
const CLASSIC_TUNING = {
  8: [14, [0.70], 0.90, 0],
  9: [12, [0.50], 0.80, 20],
  10: [16, [0, 0.55], 0.90, 0],
  14: [15, [0.15], 0.90, 0],
  19: [16, [0, 0.70], 0.80, 0],
};

/** 历史旧版 → 新版 60 关同题 best 继承表（仅原位同题继承） */
export const LEGACY_SAME_BEST_IDS = [1, 3, 20, 21];

/** 旧光学 ID (20..60) → 新主线 ID 的 hints 迁移映射（保留已有永久权益） */
export const LEGACY_HINT_MAP = {
  20: 20, 21: 21, 22: 54, 23: 32, 24: 49, 25: 22, 26: 56, 27: 23,
  28: 24, 29: 33, 30: 51, 33: 46, 34: 25, 35: 26, 36: 52, 37: 35,
  38: 27, 39: 38, 40: 40, 41: 28, 42: 36, 43: 39, 44: 42, 45: 37,
  46: 45, 47: 47, 48: 29, 49: 58, 50: 34, 51: 41, 52: 30, 53: 50,
  54: 59, 55: 44, 56: 53, 57: 43, 58: 55, 59: 48, 60: 60,
};

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function buildClassicLevels() {
  return CLASSIC_PICKS.map((srcId, idx) => {
    const newId = idx + 1;
    const raw = RAW.find((l) => l.id === srcId);
    const copy = clone(raw);
    copy.sourceId = srcId;
    copy.id = newId;
    copy.name = CLASSIC_NAMES[idx];
    copy.tip = CLASSIC_TIPS[newId] || undefined;
    copy.mode = 'classic';
    copy.chapter = 'classic';
    copy.hold = 3;
    copy.timeLimit = 0;
    copy.distance = null;

    // C2 追加窄缝下挡板（镜像前，顶点顺序：左上、右上、右下、左下）
    if (srcId === 2) {
      copy.blocks.push([
        { x: 310, y: 662 },
        { x: 345, y: 662 },
        { x: 345, y: 832 },
        { x: 310, y: 832 },
      ]);
    }

    // 调优指定动态关（先清掉旧 _path 缓存）
    const tune = CLASSIC_TUNING[newId];
    if (tune && Array.isArray(copy.movers)) {
      const [period, phases, scale, dy] = tune;
      copy.movers = copy.movers.map((m, mi) => {
        const next = { ...m };
        delete next._path;
        next.period = period;
        if (phases[mi] !== undefined) next.phase = phases[mi];
        next.shape = (m.shape || []).map((p) => ({ x: p.x * scale, y: p.y * scale }));
        next.path = (m.path || []).map((p) => ({ x: p.x, y: p.y + dy }));
        if (next.pulse) {
          next.pulse = { ...next.pulse, period: period / 2 };
        }
        return next;
      });
    }

    // 1–14 单左镜像墙；15–19 保留双岸左右真墙
    let base;
    if (newId <= MIRROR_THROUGH) {
      base = mirrorLevel(copy);
    } else {
      base = {
        ...copy,
        mirrored: false,
        wallL: WALL_L,
        wallR: WALL,
        bounds: copy.bounds ? { ...copy.bounds } : { ...BOUNDS_DUAL },
      };
    }

    const fit = fitLevel(base, base.bounds || BOUNDS);
    return {
      ...base,
      bounds: fit.bounds,
      fitBox: fit.fitBox,
      lights: fit.lights.length ? fit.lights : base.lights,
      mode: 'classic',
      chapter: 'classic',
      hold: 3,
      timeLimit: 0,
      distance: null,
    };
  });
}

const CLASSIC_LEVELS = buildClassicLevels();
export const LEVELS = [...CLASSIC_LEVELS, ...CAMPAIGN_BEAM_LEVELS];
export const LEVEL_COUNT = LEVELS.length;
