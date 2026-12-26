// 微信激励视频状态机单测（用假的 wx，不是真机验收）
//   node tests/wx-ad.test.mjs

const { ads, ERROR_TEXT, WX_ERROR_MAP } = await import('../src/ads.js');

let pass = 0;
let fail = 0;
const ok = (c, m) => {
  if (c) {
    pass++;
    console.log(`  ✓ ${m}`);
  } else {
    fail++;
    console.log(`  ✗ ${m}`);
  }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function fakeWx({ showFailsById = {}, loadFailsById = {}, fireErrorOnFirstShow = false } = {}) {
  const instances = new Map();
  const log = { created: 0, createdIds: [], show: 0, load: 0, onCloseBind: 0, onErrorBind: 0, offClose: 0, offError: 0, destroyed: 0 };

  const wx = {
    __log: log,
    __ad: (id) => (id ? instances.get(id) : [...instances.values()][instances.size - 1]),
    __instances: instances,
    createRewardedVideoAd({ adUnitId }) {
      log.created++;
      log.createdIds.push(adUnitId);
      const close = new Set();
      const errCbs = new Set();
      let shows = 0;
      let loads = 0;
      const inst = {
        adUnitId,
        onClose(f) {
          log.onCloseBind++;
          close.add(f);
        },
        offClose(f) {
          log.offClose++;
          close.delete(f);
        },
        onError(f) {
          log.onErrorBind++;
          errCbs.add(f);
        },
        offError(f) {
          log.offError++;
          errCbs.delete(f);
        },
        load() {
          log.load++;
          loads++;
          const failSpec = loadFailsById[adUnitId];
          if (failSpec) return Promise.reject(failSpec);
          return Promise.resolve();
        },
        show() {
          log.show++;
          shows++;
          const failCount = showFailsById[adUnitId] || 0;
          if (shows <= failCount) {
            if (fireErrorOnFirstShow && shows === 1) {
              errCbs.forEach((f) => f({ errCode: 1004, errMsg: 'need load' }));
            }
            return Promise.reject({ errCode: 1000, errMsg: 'show fail' });
          }
          return Promise.resolve();
        },
        destroy() {
          log.destroyed++;
        },
        __close(res) {
          [...close].forEach((f) => f(res));
        },
        __error(e) {
          [...errCbs].forEach((f) => f(e));
        },
        __counts: () => ({ shows, loads, closeListeners: close.size, errorListeners: errCbs.size }),
      };
      instances.set(adUnitId, inst);
      return inst;
    },
  };
  return wx;
}

console.log('\n[1] 广告位为空时绝不创建实例，返回 unavailable/unconfigured');
{
  ads._reset();
  const wx = fakeWx();
  globalThis.wx = wx;
  ads.configure({ provider: 'wx', adUnitId: '' });
  const res = await ads.showRewarded('hint', () => {});
  ok(res.status === 'unavailable' && res.rewarded === false, '返回 unavailable 且不发奖');
  ok(res.reason === 'unconfigured' && res.message === ERROR_TEXT.unconfigured, '携带明确未配置原因与中文文案');
  ok(wx.__log.created === 0, '没有调用 createRewardedVideoAd');
}

console.log('\n[2] 配成 wx 但环境没有广告 API → 不可用，且不回退模拟');
{
  ads._reset();
  delete globalThis.wx;
  ads.configure({ provider: 'wx', adUnitId: 'adunit-x' });
  const t0 = Date.now();
  const res = await ads.showRewarded(() => {});
  ok(res.status === 'unavailable' && res.rewarded === false, '返回 unavailable');
  ok(Date.now() - t0 < 500, '没有退回 4.5 秒模拟播放器');
}

console.log('\n[3] 按 adUnitId 单例缓存复用 + 单次绑定事件监听');
{
  ads._reset();
  const wx = fakeWx();
  globalThis.wx = wx;
  ads.configure({
    provider: 'wx',
    adUnitId: 'adunit-shared',
    adUnitIds: { hint: '', skin: 'adunit-skin' },
  });

  // hint 回退到 adunit-shared，default 也使用 adunit-shared
  const p1 = ads.showRewarded('hint', () => {});
  await wait(10);
  wx.__ad('adunit-shared').__close({ isEnded: true });
  const r1 = await p1;
  ok(r1.status === 'completed' && r1.rewarded === true && r1.adUnitId === 'adunit-shared', 'hint 回退共享广告位并完成发奖');

  const p2 = ads.showRewarded('default', () => {});
  await wait(10);
  wx.__ad('adunit-shared').__close({ isEnded: true });
  await p2;
  ok(wx.__log.created === 1, '同 adUnitId 复用同一个单例实例（created=1）');
  ok(wx.__log.onCloseBind === 1 && wx.__log.onErrorBind === 1, 'onClose / onError 只绑定一次');
  ok(wx.__log.destroyed === 0, '正常关闭不销毁单例实例');

  // skin 有独立广告位 ID → 创建第二个独立单例
  const p3 = ads.showRewarded('skin', () => {});
  await wait(10);
  wx.__ad('adunit-skin').__close({ isEnded: true });
  const r3 = await p3;
  ok(r3.status === 'completed' && r3.adUnitId === 'adunit-skin', 'skin 使用独立广告位');
  ok(wx.__log.created === 2 && ads.poolSize() === 2, '不同 adUnitId 各自维护单例（poolSize=2）');
}

console.log('\n[4] 完整观看判定兼容 (res && res.isEnded) || res === undefined');
{
  for (const [res, wantStatus, wantRewarded, wantReason, label] of [
    [{ isEnded: true }, 'completed', true, 'ended', 'isEnded=true'],
    [undefined, 'completed', true, 'ended', 'res===undefined（低版本基础库）'],
    [{ isEnded: false }, 'cancelled', false, 'closed', 'isEnded=false'],
    [{}, 'cancelled', false, 'closed', '空对象缺 isEnded'],
  ]) {
    ads._reset();
    globalThis.wx = fakeWx();
    ads.configure({ provider: 'wx', adUnitId: 'adunit-1' });
    const p = ads.showRewarded(() => {});
    await wait(10);
    wx.__ad('adunit-1').__close(res);
    const r = await p;
    ok(
      r.status === wantStatus && r.rewarded === wantRewarded && r.reason === wantReason,
      `${label} → ${wantStatus} (rewarded=${wantRewarded})`
    );
  }
}

console.log('\n[5] 全错误码 1000..1008 映射与中文文案');
{
  for (const code of [1000, 1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008]) {
    ads._reset();
    globalThis.wx = fakeWx();
    ads.configure({ provider: 'wx', adUnitId: 'adunit-1' });
    const p = ads.showRewarded(() => {});
    await wait(10);
    wx.__ad('adunit-1').__error({ errCode: code, errMsg: 'mock err' });
    const r = await p;
    const expected = WX_ERROR_MAP[code];
    ok(
      r.status === expected.status && r.rewarded === false && r.errCode === code && !!r.message,
      `errCode ${code} → ${r.status}（${r.message}）`
    );
  }
}

console.log('\n[6] 防连点重入锁：并发展示只接受一个请求');
{
  ads._reset();
  globalThis.wx = fakeWx();
  ads.configure({ provider: 'wx', adUnitId: 'adunit-1' });
  const p1 = ads.showRewarded(() => {});
  const p2 = ads.showRewarded(() => {});
  const r2 = await p2;
  ok(r2.status === 'busy' && r2.rewarded === false, '第二次并发请求返回 busy');
  await wait(10);
  wx.__ad('adunit-1').__close({ isEnded: true });
  ok((await p1).status === 'completed', '第一个请求正常完成');
}

console.log('\n[7] show 失败转 load→show 单次重试（成功 & 失败不死循环）');
{
  ads._reset();
  globalThis.wx = fakeWx({ showFailsById: { 'adunit-1': 1 }, fireErrorOnFirstShow: true });
  ads.configure({ provider: 'wx', adUnitId: 'adunit-1' });
  const p = ads.showRewarded(() => {});
  await wait(25);
  const inst = wx.__ad('adunit-1');
  ok(inst.__counts().loads === 1 && inst.__counts().shows === 2, '首播失败且伴随 onError 时仍完成单次 load→show 重试');
  inst.__close({ isEnded: true });
  const r = await p;
  ok(r.status === 'completed' && r.rewarded === true, '重试成功后正常发奖');

  // load 持续失败（1004）时绝不死循环
  ads._reset();
  globalThis.wx = fakeWx({
    showFailsById: { 'adunit-2': 5 },
    loadFailsById: { 'adunit-2': { errCode: 1004, errMsg: 'no fill' } },
  });
  ads.configure({ provider: 'wx', adUnitId: 'adunit-2' });
  const r2 = await ads.showRewarded(() => {});
  const inst2 = wx.__ad('adunit-2');
  ok(r2.status === 'nofill' && r2.errCode === 1004, '重试 load 失败返回 1004 nofill');
  ok(inst2.__counts().loads === 1 && inst2.__counts().shows === 1, '绝不死循环拉取（load=1, show=1）');
}

console.log('\n[8] 已结算的请求不会被迟到的回调二次触发 + configure 清理旧实例');
{
  ads._reset();
  const wx = fakeWx();
  globalThis.wx = wx;
  ads.configure({ provider: 'wx', adUnitId: 'adunit-1' });
  let rewards = 0;
  const p = ads.showRewarded(() => {});
  await wait(10);
  wx.__ad('adunit-1').__close({ isEnded: true });
  const r = await p;
  if (r.rewarded) rewards++;
  wx.__ad('adunit-1').__close({ isEnded: true }); // 迟到 / 重复回调
  await wait(20);
  ok(rewards === 1, '奖励只计一次');
  ok(ads.isBusy() === false, '状态已复位，可以再次请求');

  // 更换 adUnitId 时应解绑并销毁旧单例
  ads.configure({ provider: 'wx', adUnitId: 'adunit-new' });
  ok(wx.__log.offClose === 1 && wx.__log.offError === 1 && wx.__log.destroyed === 1, '切换配置时正确解绑 offClose/offError 并销毁旧实例');
}

delete globalThis.wx;
console.log(`\n${fail ? '❌' : '✅'} 通过 ${pass} 项，失败 ${fail} 项`);
process.exit(fail ? 1 : 0);
