// 激励视频统一入口。
//
// 两种 provider：
//   'simulated' —— 浏览器 Demo 用，4.5 秒假播放器；
//   'wx'        —— 微信小游戏真实广告，走 wx.createRewardedVideoAd。
//
// 微信官方生产规范：
//   * 按 adUnitId 单例缓存复用，支持独立广告位（如 hint / skin），同 ID 自动共享同一实例；
//   * 每个单例实例只绑定一次 onClose / onError，通过中央分发避免重复发奖与内存泄漏；
//   * show() 失败时执行单次 load().then(() => show()) 重试，绝不死循环拉取；
//   * 完整观看判定兼容官方 (res && res.isEnded) || res === undefined（低版本基础库）；
//   * 防连点重入锁：请求进行中拒绝并发触发；
//   * 覆盖官方错误码 1000..1008 中文提示与安全降级；
//   * 正常关闭后按冷却间隔静默预拉一次缓存（失败静默吞掉，避免 1004 风控）；
//   * 配置成 wx 后绝不回退到模拟播放器。

import { plat } from './platform.js';

const SIM_DURATION = 4.5;
const LOAD_TIMEOUT = 12000; // show() 成功之前的等待上限
const WATCHDOG = 180000; // 广告已经展示后的兜底（正常广告不会超过这个时长）
const PRELOAD_COOLDOWN = 5000; // 静默预拉最小间隔，避免高频请求触发 1004 风控

export const WX_ERROR_MAP = {
  1000: { status: 'error', reason: 'backend_error', text: '广告服务暂时异常，稍后再试' },
  1001: { status: 'error', reason: 'param_error', text: '广告参数异常，稍后再试' },
  1002: { status: 'unavailable', reason: 'invalid_unit', text: '广告位配置无效，暂不可用' },
  1003: { status: 'error', reason: 'internal_error', text: '广告内部错误，稍后再试' },
  1004: { status: 'nofill', reason: 'no_fill', text: '暂时没有合适的广告，稍后再试' },
  1005: { status: 'unavailable', reason: 'under_review', text: '广告位审核中，暂不可用' },
  1006: { status: 'unavailable', reason: 'rejected', text: '广告位未通过审核，暂不可用' },
  1007: { status: 'unavailable', reason: 'banned', text: '广告位已被停用，暂不可用' },
  1008: { status: 'unavailable', reason: 'unit_closed', text: '广告位已关闭，暂不可用' },
};

export const ERROR_TEXT = {
  nofill: '暂时没有合适的广告，稍后再试',
  unavailable: '广告暂不可用',
  unconfigured: '暂未配置广告位',
  error: '广告加载失败，稍后再试',
  timeout: '广告响应超时，稍后再试',
  busy: '广告正在播放',
  closed: '广告未看完，没有奖励',
};

function normalizeId(v) {
  return typeof v === 'string' ? v.trim() : '';
}

function unrefTimer(timer) {
  if (timer && typeof timer.unref === 'function') timer.unref();
  return timer;
}

function warn(msg) {
  try {
    if (typeof console !== 'undefined') console.warn('[ads]', msg);
  } catch {
    /* 忽略 */
  }
}

export function mapWxError(err) {
  const raw = err && (err.errCode !== undefined ? err.errCode : err.errno);
  const code = typeof raw === 'number' ? raw : Number.isFinite(Number(raw)) && raw !== '' && raw !== null && raw !== undefined ? Number(raw) : null;
  const hit = code !== null ? WX_ERROR_MAP[code] : null;
  if (hit) {
    return { status: hit.status, reason: hit.reason, errCode: code, text: hit.text };
  }
  return { status: 'error', reason: 'error', errCode: code, text: ERROR_TEXT.error };
}

const state = {
  provider: 'simulated',
  adUnitId: '',
  adUnitIds: {},
  /** 按 adUnitId 缓存的微信激励视频单例池：Map<string, Entry> */
  pool: new Map(),
  /** 当前进行中的请求；并发 show 会被拒绝 */
  current: null,
  seq: 0,
};

function resolveUnitId(placement = 'default') {
  const p = placement && placement !== 'default' ? state.adUnitIds[placement] : '';
  return normalizeId(p) || state.adUnitId || '';
}

function detachAndDestroy(entry) {
  if (!entry || !entry.ad) return;
  const ad = entry.ad;
  try {
    if (entry.onClose && typeof ad.offClose === 'function') ad.offClose(entry.onClose);
  } catch {
    /* 忽略老基础库解绑异常 */
  }
  try {
    if (entry.onError && typeof ad.offError === 'function') ad.offError(entry.onError);
  } catch {
    /* 忽略老基础库解绑异常 */
  }
  try {
    if (typeof ad.destroy === 'function') ad.destroy();
  } catch {
    /* 某些基础库没有 destroy 或不支持重复销毁 */
  }
  entry.ad = null;
  entry.wired = false;
  entry.onClose = null;
  entry.onError = null;
}

function clearUnusedPool(keepIds) {
  for (const [id, entry] of [...state.pool.entries()]) {
    if (keepIds && keepIds.has(id)) continue;
    detachAndDestroy(entry);
    state.pool.delete(id);
  }
}

function createWxInstance(adUnitId) {
  if (!adUnitId) return null;
  try {
    if (typeof wx !== 'undefined' && typeof wx.createRewardedVideoAd === 'function') {
      return wx.createRewardedVideoAd({ adUnitId });
    }
    if (plat && typeof plat.createRewardedVideoAd === 'function') {
      return plat.createRewardedVideoAd(adUnitId);
    }
    return null;
  } catch (e) {
    warn(`createRewardedVideoAd 抛错：${(e && e.message) || e}`);
    return null;
  }
}

function settle(status, opts = {}) {
  const req = state.current;
  if (!req || req.settled) return;
  req.settled = true;
  state.current = null;
  clearTimeout(req.timer);
  clearTimeout(req.watchdog);

  const rewarded = status === 'completed';
  const reason = opts.reason || (rewarded ? 'ended' : status === 'cancelled' ? 'closed' : status);
  const errCode = opts.errCode !== undefined ? opts.errCode : null;
  const message =
    opts.message !== undefined
      ? opts.message
      : rewarded
        ? ''
        : status === 'cancelled'
          ? ERROR_TEXT.closed
          : ERROR_TEXT[status] || ERROR_TEXT.error;

  req.resolve({
    status,
    rewarded,
    reason,
    errCode,
    message,
    detail: opts.detail,
    placement: req.placement,
    adUnitId: req.adUnitId,
    requestId: req.id,
  });
}

function dispatchClose(adUnitId, res) {
  const req = state.current;
  if (!req || req.settled || req.adUnitId !== adUnitId) return;
  // 微信官方标准：低版本基础库 (<2.1.0) 下 res 可能为 undefined，此时视为完整观看发奖
  const ended = res === undefined || !!(res && res.isEnded);
  const entry = state.pool.get(adUnitId);
  settle(ended ? 'completed' : 'cancelled', {
    reason: ended ? 'ended' : 'closed',
    message: ended ? '' : ERROR_TEXT.closed,
  });
  // 广告真实播放并关闭后按冷却间隔静默预拉一次缓存（绝不重试循环）
  if (entry) silentPreload(entry);
}

function dispatchError(adUnitId, err) {
  const req = state.current;
  if (!req || req.settled || req.adUnitId !== adUnitId) return;
  if (req.retrying || req.awaitingInitialShow) {
    // 处于首次 show() 或 show 失败转 load→show 单次重试窗口：暂存错误，待重试结果最终裁决
    req.lastError = err;
    return;
  }
  const info = mapWxError(err);
  warn(`onError [${adUnitId}] errCode=${info.errCode} msg=${(err && err.errMsg) || info.text}`);
  settle(info.status, {
    reason: info.reason,
    errCode: info.errCode,
    message: info.text,
    detail: err,
  });
}

function getOrCreateEntry(adUnitId) {
  if (!adUnitId) return null;
  const cached = state.pool.get(adUnitId);
  if (cached && cached.ad && cached.wired) return cached;

  const ad = createWxInstance(adUnitId);
  if (!ad) return null;

  const entry = {
    adUnitId,
    ad,
    wired: false,
    lastPreloadAt: 0,
    onClose: (res) => dispatchClose(adUnitId, res),
    onError: (err) => dispatchError(adUnitId, err),
  };

  try {
    ad.onClose(entry.onClose);
    ad.onError(entry.onError);
    entry.wired = true;
  } catch (e) {
    warn(`绑定激励视频事件失败：${(e && e.message) || e}`);
    detachAndDestroy(entry);
    return null;
  }

  state.pool.set(adUnitId, entry);
  return entry;
}

function silentPreload(entry) {
  if (!entry || !entry.ad || typeof entry.ad.load !== 'function') return false;
  const now = Date.now();
  if (now - entry.lastPreloadAt < PRELOAD_COOLDOWN) return false;
  entry.lastPreloadAt = now;
  try {
    const p = entry.ad.load();
    if (p && typeof p.catch === 'function') p.catch(() => {});
    return true;
  } catch {
    return false;
  }
}

function parseShowArgs(a, b) {
  if (typeof a === 'string') return { placement: a, onProgress: b };
  return { placement: 'default', onProgress: a };
}

function makeInstantResult(status, opts = {}) {
  const rewarded = status === 'completed';
  return Promise.resolve({
    status,
    rewarded,
    reason: opts.reason || status,
    errCode: opts.errCode !== undefined ? opts.errCode : null,
    message: opts.message !== undefined ? opts.message : ERROR_TEXT[status] || '',
    detail: opts.detail,
    placement: opts.placement || 'default',
    adUnitId: opts.adUnitId || '',
  });
}

function showWx(placement) {
  if (state.current) return makeInstantResult('busy', { reason: 'busy', placement });
  const adUnitId = resolveUnitId(placement);
  if (!adUnitId) {
    return makeInstantResult('unavailable', {
      reason: 'unconfigured',
      message: ERROR_TEXT.unconfigured,
      placement,
      adUnitId: '',
    });
  }
  const entry = getOrCreateEntry(adUnitId);
  if (!entry) {
    return makeInstantResult('unavailable', {
      reason: 'unavailable',
      message: ERROR_TEXT.unavailable,
      placement,
      adUnitId,
    });
  }

  return new Promise((resolve) => {
    const req = {
      id: ++state.seq,
      settled: false,
      awaitingInitialShow: true,
      retrying: false,
      lastError: null,
      resolve,
      placement,
      adUnitId,
      timer: null,
      watchdog: null,
    };
    state.current = req;

    // 广告还没真正展示出来的等待上限，避免"点了一直转圈"
    req.timer = unrefTimer(
      setTimeout(() => {
        if (!req.settled) {
          settle('timeout', { reason: 'timeout', message: ERROR_TEXT.timeout });
        }
      }, LOAD_TIMEOUT)
    );

    const started = () => {
      if (req.settled) return;
      req.awaitingInitialShow = false;
      req.retrying = false;
      clearTimeout(req.timer);
      req.watchdog = unrefTimer(
        setTimeout(() => {
          settle('timeout', { reason: 'timeout', message: ERROR_TEXT.timeout });
        }, WATCHDOG)
      );
    };

    const failWith = (err) => {
      if (req.settled) return;
      req.awaitingInitialShow = false;
      req.retrying = false;
      const info = mapWxError(err);
      warn(`展示激励视频失败 [${adUnitId}] errCode=${info.errCode} msg=${(err && err.errMsg) || info.text}`);
      settle(info.status, {
        reason: info.reason,
        errCode: info.errCode,
        message: info.text,
        detail: err,
      });
    };

    const retryOnce = (firstErr) => {
      if (req.settled) return;
      req.awaitingInitialShow = false;
      req.retrying = true;
      req.lastError = firstErr || req.lastError || null;
      const ad = entry.ad;
      if (!ad || typeof ad.load !== 'function') {
        failWith(firstErr);
        return;
      }
      Promise.resolve()
        .then(() => ad.load())
        .then(() => {
          if (req.settled) return null;
          return ad.show();
        })
        .then((r) => {
          if (r !== null) started();
        })
        .catch((retryErr) => failWith(retryErr || req.lastError || firstErr));
    };

    try {
      Promise.resolve(entry.ad.show()).then(started, retryOnce);
    } catch (e) {
      retryOnce(e);
    }
  });
}

function showSimulated(onProgress) {
  const raf = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame
    : (cb) => setTimeout(cb, 16);
  return new Promise((resolve) => {
    const start = Date.now();
    const tick = () => {
      const k = Math.min(1, (Date.now() - start) / (SIM_DURATION * 1000));
      onProgress?.(k);
      if (k >= 1) resolve({ status: 'completed' });
      else raf(tick);
    };
    raf(tick);
  });
}

export const ads = {
  get provider() {
    return state.provider;
  },

  get adUnitId() {
    return state.adUnitId;
  },

  get adUnitIds() {
    return { ...state.adUnitIds };
  },

  /** 获取指定点位最终解析的 adUnitId（独立位优先，否则回退默认 adUnitId） */
  getUnitId(placement = 'default') {
    return resolveUnitId(placement);
  },

  /**
   * 由入口（main-wx / main）注入配置。provider='wx' 时绝不回退模拟。
   * 支持单广告位 `adUnitId`，也支持多广告位 `adUnitIds: { hint, skin }`。
   */
  configure({ provider, adUnitId, adUnitIds } = {}) {
    if (provider) state.provider = provider;
    if (typeof adUnitId === 'string') state.adUnitId = normalizeId(adUnitId);
    if (adUnitIds && typeof adUnitIds === 'object') {
      const next = {};
      for (const [k, v] of Object.entries(adUnitIds)) {
        const clean = normalizeId(v);
        if (clean) next[k] = clean;
      }
      state.adUnitIds = next;
    }
    const keepIds = new Set();
    if (state.adUnitId) keepIds.add(state.adUnitId);
    for (const v of Object.values(state.adUnitIds)) {
      if (v) keepIds.add(v);
    }
    clearUnusedPool(keepIds);
  },

  /**
   * 展示激励视频。
   * 兼容两种调用：
   *   showRewarded(onProgress)
   *   showRewarded(placement, onProgress)
   * @returns {Promise<{status:string, rewarded:boolean, reason:string, errCode:number|null, message:string, detail?:any}>}
   */
  showRewarded(arg1, arg2) {
    const { placement, onProgress } = parseShowArgs(arg1, arg2);
    if (state.provider === 'wx') {
      return showWx(placement);
    }
    if (state.current) return makeInstantResult('busy', { reason: 'busy', placement });
    return new Promise((resolve) => {
      const req = {
        id: ++state.seq,
        settled: false,
        resolve,
        placement,
        adUnitId: '',
        timer: null,
        watchdog: null,
      };
      state.current = req;
      showSimulated(onProgress).then(
        (res) => settle(res.status, { reason: 'ended', message: '' }),
        (err) => settle('error', { reason: 'error', detail: err, message: ERROR_TEXT.error })
      );
    });
  },

  /** 按需预拉指定点位广告缓存（有冷却保护，失败静默忽略） */
  preload(placement = 'default') {
    if (state.provider !== 'wx') return false;
    const adUnitId = resolveUnitId(placement);
    if (!adUnitId) return false;
    const entry = getOrCreateEntry(adUnitId);
    return silentPreload(entry);
  },

  /** 指定点位是否已配置广告位 */
  isAvailable(placement = 'default') {
    if (state.provider !== 'wx') return true;
    return !!resolveUnitId(placement);
  },

  /** 是否至少配置了一个可用广告位（引导文案 / 诊断使用） */
  get available() {
    return !!(state.adUnitId || Object.values(state.adUnitIds).some(Boolean));
  },

  /** 当前是否有请求在进行 */
  isBusy() {
    return !!state.current;
  },

  /** 测试/诊断用：当前单例池缓存的广告位实例数量 */
  poolSize() {
    return state.pool.size;
  },

  /** 仅测试用：重置内部状态并销毁全部单例 */
  _reset() {
    if (state.current) {
      clearTimeout(state.current.timer);
      clearTimeout(state.current.watchdog);
    }
    clearUnusedPool(null);
    state.current = null;
    state.provider = 'simulated';
    state.adUnitId = '';
    state.adUnitIds = {};
    state.seq = 0;
  },

  _warn: warn,
};
