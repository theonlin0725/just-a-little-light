// 运行时主线 60 关：
//   * 1–19 关：经典拖灯投影关（水平镜像：左目标、右操作，经过 fitLevel 适配玩法带）
//   * 20–60 关：光学折反篇（41 关，方案 A「月影」，统一 timeLimit=0）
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
/** 默认镜像到第几关（含） */
export const MIRROR_THROUGH = 24;

const CLASSIC_LEVELS = RAW.filter((l) => l.id <= CLASSIC_LEVEL_COUNT).map((l) => {
  const base = l.id <= MIRROR_THROUGH ? mirrorLevel(l) : l;
  const fit = fitLevel(base, base.bounds || BOUNDS);
  return {
    ...base,
    mode: 'classic',
    chapter: 'classic',
    bounds: fit.bounds,
    fitBox: fit.fitBox,
    lights: fit.lights.length ? fit.lights : base.lights,
    timeLimit: 0,
  };
});

export const LEVELS = [...CLASSIC_LEVELS, ...CAMPAIGN_BEAM_LEVELS];
export const LEVEL_COUNT = LEVELS.length;
