// 激励决策单一真值：绘制标签与实际动作必须读同一份结果。
// 跨端共用，不直接碰 window/document/localStorage/wx。

import { plat } from './platform.js';
import { ads } from './ads.js';

const BUILD_NO_AD_POLICY =
  typeof __WX_NO_AD_POLICY__ !== 'undefined' ? __WX_NO_AD_POLICY__ : 'shareTrial';

const VALID_POLICIES = new Set(['share', 'shareTrial', 'claim']);

export function normalizeNoAdPolicy(v) {
  const s = typeof v === 'string' ? v.trim() : v;
  if (s === 'claim') return 'claim';
  if (s === 'share' || s === 'shareTrial') return 'shareTrial';
  return VALID_POLICIES.has(s) ? s : 'shareTrial';
}

export function defaultNoAdPolicy() {
  return normalizeNoAdPolicy(BUILD_NO_AD_POLICY);
}

const SHARE_LABELS = {
  removeObstacle: '转发给好友移除',
  positionHint: '转发给好友免费获取',
  beamSnapHint: '转发给好友免费获取',
  unlockSkin: '转发解锁',
};

const CLAIM_LABELS = {
  removeObstacle: '免费移除',
  positionHint: '免费查看',
  beamSnapHint: '免费开启',
  unlockSkin: '免费解锁',
};

const VIDEO_LABELS = {
  removeObstacle: '看广告移除',
  positionHint: '看广告解锁 ▶',
  beamSnapHint: '看广告解锁 ▶',
  unlockSkin: '看广告解锁 ▶',
};

const FREE_LABELS = {
  removeObstacle: '移除',
  positionHint: '免费',
  beamSnapHint: '免费',
  unlockSkin: '点击装备',
};

export const REWARD_SUCCESS_TEXT = {
  removeObstacle: '障碍已移除 · 重开会恢复',
  positionHint: '已显示推荐位置',
  beamSnapHint: '已高亮推荐落点',
};

/**
 * 决策某一个激励点位当前应走哪种获取方式。
 *
 * @param {'removeObstacle'|'positionHint'|'beamSnapHint'|'unlockSkin'} action
 * @param {object} g Game 实例（读取 hintFree / beamHintFree / positionGranted / skinUnlocked）
 * @param {object} [opts]
 * @param {string} [opts.platform] 'wx' | 'web'
 * @param {string} [opts.adUnitId] 显式广告位 ID（传入则覆盖 ads.getUnitId）
 * @param {'share'|'shareTrial'|'claim'} [opts.noAdPolicy]
 * @param {boolean} [opts.simulatedVideo] web 端是否走模拟激励视频
 * @param {string} [opts.skinId] unlockSkin 时传入
 * @returns {{ mode: 'free'|'video'|'shareTrial'|'claim', label: string, shortLabel?: string, placement: string, showArrow: boolean }}
 */
export function rewardPolicy(action, g, opts = {}) {
  const placement = action === 'unlockSkin' ? 'skin' : 'hint';
  let free = false;
  if (g) {
    if (action === 'removeObstacle') free = !!(g.hintFree && g.hintFree(2));
    else if (action === 'positionHint') free = !!((g.hintFree && g.hintFree(3)) || g.positionGranted);
    else if (action === 'beamSnapHint') free = !!(g.beamHintFree && g.beamHintFree(2));
    else if (action === 'unlockSkin') free = !!(opts.skinId && g.skinUnlocked && g.skinUnlocked(opts.skinId));
  }
  if (free) {
    return { mode: 'free', label: FREE_LABELS[action] || '免费', placement, showArrow: false };
  }

  const platform = opts.platform || plat.kind;
  const resolvedUnitId =
    opts.adUnitId !== undefined
      ? String(opts.adUnitId || '').trim()
      : ads.getUnitId
        ? String(ads.getUnitId(placement) || '').trim()
        : '';

  if (platform === 'wx') {
    if (resolvedUnitId) {
      return { mode: 'video', label: VIDEO_LABELS[action] || '看广告解锁 ▶', placement, showArrow: false };
    }
  } else if (opts.simulatedVideo || (resolvedUnitId && ads.provider === 'wx')) {
    return { mode: 'video', label: VIDEO_LABELS[action] || '看广告解锁 ▶', placement, showArrow: false };
  }

  const fallback = normalizeNoAdPolicy(opts.noAdPolicy !== undefined ? opts.noAdPolicy : defaultNoAdPolicy());
  if (fallback === 'claim') {
    return { mode: 'claim', label: CLAIM_LABELS[action] || '免费领取', placement, showArrow: false };
  }
  return {
    mode: 'shareTrial',
    label: SHARE_LABELS[action] || '转发给好友免费获取',
    shortLabel: '转发获取',
    placement,
    showArrow: true,
  };
}
