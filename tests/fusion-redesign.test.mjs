// 60 关融合改版专项回归：
//   1. 关卡结构不变量（60 唯一连续 ID、11 光学教学、9 动板、10 多灯）
//   2. 光学 movers（不叠加 blocks、相位一致、扫掠回退、重开初相、阶段提示落点）
//   3. 零抖动 / 零震感 / 零「引导完成」 / 零距离 / 零「分享卡片」（mock canvas ctx）
//   4. rewardPolicy 与 shareTrial 状态机全分支
//   5. 严格 parseLaunchLevel / buildSharePayload / tryEnterLevel / 封面异常降级
//   6. test-access 5 连击 / admin=1 / 徽标退出 / 普通存档零污染

const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};

const { Game } = await import('../src/game.js');
const { draw } = await import('../src/render.js');
const { LEVELS, CAMPAIGN_CHAPTERS } = await import('../src/levels-live.js');
const { plat } = await import('../src/platform.js');
const { rewardPolicy } = await import('../src/reward-policy.js');
const { parseLaunchLevel, buildSharePayload, createShareController, handleWebShareReward } = await import('../src/share.js');
const { createTestAccessController, createTapRecognizer, isTestAccessAllowed, ADMIN_BADGE_HIT } = await import('../src/test-access.js');
const { beamWorldToScreen } = await import('../src/beam-view.js');
const { handlePoint } = await import('../src/joystick.js');

let pass = 0;
let fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log(`  ✓ ${m}`); } else { fail++; console.log(`  ✗ ${m}`); } };

function makeMockCtx() {
  const texts = [];
  const translates = [];
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    canvas: { width: 720, height: 1280 },
    save: noop, restore: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, arc: noop, arcTo: noop, rect: noop,
    quadraticCurveTo: noop, bezierCurveTo: noop, fill: noop, stroke: noop,
    fillRect: noop, strokeRect: noop, clearRect: noop, clip: noop,
    setLineDash: noop, transform: noop, setTransform: noop, rotate: noop,
    scale: noop, drawImage: noop, createPattern: () => null,
    createLinearGradient: () => grad, createRadialGradient: () => grad,
    measureText: (s) => ({ width: String(s).length * 12 }),
    translate(x, y) { translates.push([x, y]); },
    fillText(s) { texts.push(String(s)); },
    strokeText(s) { texts.push(String(s)); },
  };
  return { ctx, texts, translates };
}

console.log('\n[1] 60 关结构不变量与章节分布');
{
  ok(LEVELS.length === 60, '主线严格 60 关');
  ok(LEVELS.every((l, i) => l.id === i + 1), 'ID 1..60 唯一连续');
  const chapterIds = new Set(CAMPAIGN_CHAPTERS.map((c) => c.id));
  ok(LEVELS.every((l) => chapterIds.has(l.chapter)), '每关都归属有效章节');
  const beam20to30 = LEVELS.slice(19, 30);
  ok(beam20to30.every((l) => !!l.tutorial), '20–30 共 11 关均配 tutorial');
  const beam31to60 = LEVELS.slice(30);
  ok(beam31to60.filter((l) => l.tutorial).length === 0, '31–60 无多余 tutorial');
  const moverIds = beam31to60.filter((l) => l.movers && l.movers.length > 0).map((l) => l.id);
  const multiIds = beam31to60.filter((l) => (l.lights || []).length > 1).map((l) => l.id);
  ok(moverIds.length === 9, `31–60 包含 9 处动态挡板（实际 ${moverIds.length}: ${moverIds.join(',')}）`);
  ok(multiIds.length === 10, `31–60 包含 10 处多光源（实际 ${multiIds.length}: ${multiIds.join(',')}）`);
}

console.log('\n[2] 光学动态挡板（movers）仿真不变量与扫掠退回');
{
  const g = new Game();
  g.startLevel(34); // Lv 35 双门候影（含 mover）
  const baseBlocks = g.beam.scene.blocks.length;
  const moverCount = g.beam.scene.movers.length;
  for (let i = 0; i < 180; i++) g.update(1 / 60);
  ok(g.beam.scene.blocks.length === baseBlocks, '运行多帧后母 scene.blocks 数量不变');
  ok(g.beam.active.blocks.length === baseBlocks + moverCount, '合成 active.blocks 不叠加重复动板');

  // 扫掠区松手自动退回合法点
  const p0 = g.beam.scene.prisms[0];
  const origX = p0.x;
  const origY = p0.y;
  const m = g.beam.scene.movers[0];
  const midX = (m.path[0].x + m.path[1].x) / 2;
  const midY = (m.path[0].y + m.path[1].y) / 2;
  g.beam.pointerDown(origX, origY);
  g.beam.pointerMove(midX, midY + 24);
  g.beam.pointerUp();
  ok(p0.x === origX && p0.y === origY, '拖件落入动板扫掠带松手自动退回原合法点');
  ok(g.beam.feedbackToast && g.beam.feedbackToast.includes('给挡板留出轨道'), '给出退回轻提示「给挡板留出轨道」');

  // 混合关 activeHintTargets 同时给出 move 与 angle（例如 Lv 42）
  g.startLevel(41);
  const targets = g.beam.activeHintTargets();
  ok(targets.moves.length >= 1 && targets.angles.length >= 1, '混合关提示同时包含 move 与 angle 目标');
}

console.log('\n[3] 零震感 / 零「引导完成」 / 零距离 / 零「分享卡片」');
{
  let vibCount = 0;
  const origVib = plat.vibrateShort;
  plat.vibrateShort = () => { vibCount++; };

  const g = new Game();
  g.startLevel(19); // Lv 20
  g.beam.fx.onSnap('p0', 360, 640);
  g.beam.fx.onAbsorb('f0', 360, 640, 28);
  g.beam.fx.onGateOpen('g0', 360, 640);
  g.beam.place('p0', 360, 640);
  for (let i = 0; i < 60; i++) g.update(1 / 60);
  const { ctx: c20, texts: t20 } = makeMockCtx();
  draw(c20, g, 1.5);
  ok(!t20.some((s) => s.includes('引导完成')), '第 20 关全亮后零「引导完成」文案');
  ok(vibCount === 0, `光学吸附/开闸/错色触发 vibrateShort 次数为 0（实际 ${vibCount}）`);

  // 第 1 关全亮后也不渲染第 2 步冗语
  g.startLevel(0);
  g.lights[0].pos = { ...g.level.lights[0].goal };
  g.lights[0].target = { ...g.level.lights[0].goal };
  g.update(1 / 60);
  const { ctx: c1, texts: t1 } = makeMockCtx();
  draw(c1, g, 0.5);
  ok(!t1.some((s) => s.includes('稳住 3 秒即可通关') || s.includes('引导完成')), '第 1 关全亮后静默收起引导');

  // 结算卡：即使人为塞入旧 optimal 字段，也不画距离、用时、稳态保持、分享卡片
  g.win();
  g.result.optimal = 123;
  g.result.distance = 456;
  const { ctx: cw, texts: tw } = makeMockCtx();
  g.t += 1;
  draw(cw, g, 2.0);
  const joined = tw.join(' | ');
  ok(!/本局移动|个人最短|参考距离|用时|稳态保持|分享卡片|V2 选关/.test(joined), `结算卡洁净无禁词（${joined.slice(0, 80)}）`);
  ok(tw.includes('光落成章') && tw.includes('下一关'), '结算卡展示核心标题与下一关');
  ok(g.ui.share.x === 536 && g.ui.share.y === 374 && g.ui.share.w === 92 && g.ui.share.h === 92, '结算右上角转发箭头触区 92×92');

  plat.vibrateShort = origVib;
}

console.log('\n[4] rewardPolicy 与 shareTrial 状态机全分支');
{
  const g = new Game({ loadSave: () => null, commitSave: () => {} });
  g.startLevel(30); // Lv 31 挑战光学关
  ok(rewardPolicy('beamSnapHint', g, { platform: 'wx', adUnitId: '', noAdPolicy: 'shareTrial' }).mode === 'shareTrial', '无广告默认 shareTrial');
  ok(rewardPolicy('beamSnapHint', g, { platform: 'wx', adUnitId: '', noAdPolicy: 'share' }).mode === 'shareTrial', 'noAdPolicy=share 兼容转发策略');
  ok(rewardPolicy('beamSnapHint', g, { platform: 'wx', adUnitId: '', noAdPolicy: 'claim' }).mode === 'claim', '切换 claim 生效');
  ok(rewardPolicy('beamSnapHint', g, { platform: 'wx', adUnitId: 'adunit-h' }).mode === 'video', '有广告位走 video');
  ok(rewardPolicy('unlockSkin', g, { platform: 'wx', adUnitId: '', noAdPolicy: 'shareTrial', skinId: 'azure' }).mode === 'shareTrial', '无 skin 广告位走 shareTrial');
  ok(rewardPolicy('unlockSkin', g, { platform: 'wx', adUnitId: 'adunit-s', skinId: 'azure' }).mode === 'video', '有 skin 广告位走 video');

  // shareTrial: 短返 1.7s 不发奖；满 1.8s 发奖一次；重复 onShow 不重发
  let now = 10000;
  let shared = 0;
  const gShare = new Game({
    loadSave: () => null,
    commitSave: () => {},
    getNow: () => now,
    rewardPolicyOpts: { platform: 'wx', adUnitId: '', noAdPolicy: 'shareTrial' },
  });
  gShare.onShareReward = () => { shared++; return { ok: true }; };
  gShare.startLevel(30);
  gShare.modal = 'hint';
  gShare.requestBeamHint(2);
  ok(!!gShare.pendingReward && shared === 1, '发起 shareTrial 创建 pending');
  gShare.onAppHide(now + 200);
  const shortOk = gShare.onAppShow(now + 1900);
  ok(!shortOk && !gShare.beam.hintRings && gShare.toastMsg.includes('请转发给好友后返回领取'), '短返 1.7s 不发奖并温和提示转发领取');

  gShare.requestBeamHint(2);
  gShare.onAppHide(now + 200);
  const longOk = gShare.onAppShow(now + 2050);
  const dupOk = gShare.onAppShow(now + 3500);
  ok(longOk && !dupOk && gShare.beam.hintRings === true && gShare.save.hints[31] === true, '离开 1.85s 原子发奖一次，重复 onShow 忽略');

  // 切关作废 pending
  gShare.startLevel(31);
  gShare.requestBeamHint(2);
  gShare.onAppHide(now + 200);
  gShare.startLevel(0);
  const afterSwitch = gShare.onAppShow(now + 5000);
  ok(!afterSwitch && !gShare.save.hints[32], '切关后旧 pending 作废不补奖');

  // 过期不发奖
  gShare.startLevel(32);
  gShare.requestBeamHint(2);
  gShare.onAppHide(now + 200);
  const expOk = gShare.onAppShow(now + 70000);
  ok(!expOk && !gShare.save.hints[33], '超过 60s 过期不发奖');

  // 正式 release 模式（testAccess: false, adUnitId: ''）：4 个激励点渲染 0 次「看广告」
  for (const k of Object.keys(store)) delete store[k];
  const gRel = new Game({
    saveKey: 'projection.save.v3',
    getNow: () => now,
    rewardPolicyOpts: { platform: 'wx', adUnitId: '', noAdPolicy: 'shareTrial' },
  });
  let relShareCalls = 0;
  gRel.onShareReward = () => { relShareCalls++; return { ok: true }; };
  // 1) 皮肤面板
  gRel.modal = 'skins';
  const { ctx: cs, texts: ts } = makeMockCtx();
  draw(cs, gRel, 1.0);
  ok(!ts.some((s) => s.includes('看广告')), '正式无广告态皮肤面板 0 处「看广告」');
  ok(ts.filter((s) => s === '转发解锁').length === 3, '正式无广告态皮肤面板 3 款皮肤均显示「转发解锁」');
  // 2) 经典关提示面板（第 13 关 tier >= 3）
  gRel.modal = null;
  gRel.startLevel(12);
  gRel.modal = 'hint';
  const { ctx: ch, texts: th } = makeMockCtx();
  draw(ch, gRel, 1.0);
  ok(!th.some((s) => s.includes('看广告')) && th.includes('转发给好友移除') && th.includes('转发给好友免费获取'),
    '正式无广告态经典关提示面板显示转发文案且 0 处「看广告」');
  // 3) 经典关移除确认条
  gRel.modal = null;
  gRel.enterRemoveMode();
  gRel.removeSel = { kind: 'block', index: 0 };
  const { ctx: cr, texts: tr } = makeMockCtx();
  draw(cr, gRel, 1.0);
  ok(!tr.some((s) => s.includes('看广告')) && tr.includes('转发给好友移除'),
    '正式无广告态移除障碍条显示「转发给好友移除」且 0 处「看广告」');
  // 4) 光学挑战关提示面板（第 31 关）
  gRel.exitRemoveMode();
  gRel.startLevel(30);
  gRel.modal = 'hint';
  const { ctx: cb, texts: tb } = makeMockCtx();
  draw(cb, gRel, 1.0);
  ok(!tb.some((s) => s.includes('看广告')) && tb.includes('转发给好友免费获取'),
    '正式无广告态光学提示面板显示「转发给好友免费获取」且 0 处「看广告」');

  // 皮肤转发解锁完整状态机（并发防重入 + 短返不解锁 + 满 1.8s 解锁装备并写 projection.save.v3）
  gRel.modal = 'skins';
  gRel.unlockSkin('azure');
  gRel.unlockSkin('ember'); // 并发重入应被拦截
  ok(relShareCalls === 1, '皮肤转发解锁并发防重入仅触发一次转发');
  gRel.onAppHide(now + 100);
  ok(!gRel.onAppShow(now + 1200) && !gRel.skinUnlocked('azure'), '皮肤转发短返不解锁');
  gRel.unlockSkin('azure');
  gRel.onAppHide(now + 100);
  ok(gRel.onAppShow(now + 2100) && gRel.skinUnlocked('azure') && gRel.skin.id === 'azure', '皮肤转发返回后解锁并自动装备');
  ok(!!store['projection.save.v3'] && store['projection.save.v3'].includes('azure'), '皮肤解锁持久化写入 projection.save.v3');

  // 一旦填入真实 adUnitId，自动无缝切回「看广告解锁」
  const gAd = new Game({
    loadSave: () => null,
    commitSave: () => {},
    rewardPolicyOpts: { platform: 'wx', adUnitId: 'adunit-real-123', noAdPolicy: 'shareTrial' },
  });
  gAd.modal = 'skins';
  const { ctx: csa, texts: tsa } = makeMockCtx();
  draw(csa, gAd, 1.0);
  ok(tsa.filter((s) => s.includes('看广告解锁')).length === 3, '配置真实 adUnitId 后皮肤面板自动切回「看广告解锁」');
  gAd.modal = null;
  gAd.startLevel(30);
  gAd.modal = 'hint';
  const { ctx: cba, texts: tba } = makeMockCtx();
  draw(cba, gAd, 1.0);
  ok(tba.some((s) => s.includes('看广告解锁')), '配置真实 adUnitId 后光学提示面板自动切回「看广告解锁」');

  // --- 红队回归：P0-1 Web 端异步结算隔离与 token 防串单 ---
  // 1) navigator.share 耗时 4500ms（> 4s noHide）真实 resolve 仍正常解锁
  let webNow = 50000;
  let resolveShare1;
  const gWeb1 = new Game({
    loadSave: () => null,
    commitSave: () => {},
    getNow: () => webNow,
    rewardPolicyOpts: { platform: 'web', adUnitId: '', noAdPolicy: 'shareTrial' },
  });
  gWeb1.onShareReward = (gg, pending) => handleWebShareReward(gg, pending, {
    title: 't',
    url: 'http://localhost/?level=1',
    nav: { share: () => new Promise((res) => { resolveShare1 = res; }) },
  });
  gWeb1.modal = 'skins';
  gWeb1.unlockSkin('azure');
  ok(!!gWeb1.pendingReward && gWeb1.pendingReward.settlement === 'web', 'Web 端标记 settlement=web');
  webNow += 4500;
  resolveShare1();
  await new Promise((r) => setTimeout(r, 0));
  ok(gWeb1.skinUnlocked('azure') && gWeb1.skin.id === 'azure', 'Web navigator.share 耗时 4.5s 后 resolve 仍正常解锁');

  // 2) Web 期间触发 onAppHide + 2s onAppShow，随后 AbortError → 绝不解锁
  let rejectShare2;
  const gWeb2 = new Game({
    loadSave: () => null,
    commitSave: () => {},
    getNow: () => webNow,
    rewardPolicyOpts: { platform: 'web', adUnitId: '', noAdPolicy: 'shareTrial' },
  });
  gWeb2.onShareReward = (gg, pending) => handleWebShareReward(gg, pending, {
    title: 't',
    url: 'http://localhost/',
    nav: { share: () => new Promise((_, rej) => { rejectShare2 = rej; }) },
  });
  gWeb2.modal = 'skins';
  gWeb2.unlockSkin('ember');
  const hidWeb = gWeb2.onAppHide(webNow + 100);
  const shownWeb = gWeb2.onAppShow(webNow + 2100);
  ok(!hidWeb && !shownWeb && !!gWeb2.pendingReward && !gWeb2.skinUnlocked('ember'), 'Web 端 onAppHide/onAppShow 绝不推进或结算 pendingReward');
  rejectShare2(Object.assign(new Error('cancel'), { name: 'AbortError' }));
  await new Promise((r) => setTimeout(r, 0));
  ok(!gWeb2.skinUnlocked('ember') && !gWeb2.pendingReward && gWeb2.toastMsg.includes('请转发给好友后返回领取'),
    'Web AbortError 不解锁并温和提示');

  // 3) 发起单 A → 重开切单 B → 单 A 迟到 AbortError / resolve 均绝不影响单 B
  let rejectA;
  let resolveA2;
  let callIdx = 0;
  const gWeb3 = new Game({
    loadSave: () => null,
    commitSave: () => {},
    getNow: () => webNow,
    rewardPolicyOpts: { platform: 'web', adUnitId: '', noAdPolicy: 'shareTrial' },
  });
  gWeb3.onShareReward = (gg, pending) => handleWebShareReward(gg, pending, {
    title: 't',
    url: 'http://localhost/',
    nav: {
      share: () => {
        callIdx++;
        if (callIdx === 1) return new Promise((_, rej) => { rejectA = rej; });
        if (callIdx === 2) return new Promise(() => {});
        if (callIdx === 3) return new Promise((res) => { resolveA2 = res; });
        return new Promise(() => {});
      },
    },
  });
  gWeb3.startLevel(12);
  gWeb3.modal = 'skins';
  gWeb3.unlockSkin('azure');
  const tokenA = gWeb3.pendingReward.token;
  gWeb3.startLevel(12); // 重开作废单 A
  gWeb3.modal = 'skins';
  gWeb3.unlockSkin('ember');
  const tokenB = gWeb3.pendingReward.token;
  ok(tokenA !== tokenB, '新单 B 生成独立 token');
  rejectA(Object.assign(new Error('late abort'), { name: 'AbortError' }));
  await new Promise((r) => setTimeout(r, 0));
  ok(!!gWeb3.pendingReward && gWeb3.pendingReward.token === tokenB && !gWeb3.pendingReward.settled,
    '单 A 迟到 AbortError 绝不取消新单 B');
  gWeb3.startLevel(12);
  gWeb3.modal = 'skins';
  gWeb3.unlockSkin('azure');
  gWeb3.startLevel(12);
  gWeb3.modal = 'skins';
  gWeb3.unlockSkin('gilded');
  const tokenD = gWeb3.pendingReward.token;
  resolveA2();
  await new Promise((r) => setTimeout(r, 0));
  ok(!gWeb3.skinUnlocked('azure') && !!gWeb3.pendingReward && gWeb3.pendingReward.token === tokenD,
    '旧单迟到 resolve 绝不发奖且绝不影响当前新单');
  gWeb3.cancelPendingReward(tokenD); // 清理定时器

  // --- 红队回归：P0-2 失败/拒绝/缺失绝不当成功发奖 ---
  const gFail = new Game({
    loadSave: () => null,
    commitSave: () => {},
    getNow: () => webNow,
    rewardPolicyOpts: { platform: 'web', adUnitId: '', noAdPolicy: 'shareTrial' },
  });
  // NotAllowedError
  gFail.onShareReward = (gg, pending) => handleWebShareReward(gg, pending, {
    title: 't', url: 'http://localhost/',
    nav: { share: () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' })) },
  });
  gFail.unlockSkin('azure');
  await new Promise((r) => setTimeout(r, 0));
  ok(!gFail.skinUnlocked('azure') && !gFail.pendingReward && gFail.toastMsg.includes('暂时无法转发'),
    'navigator.share NotAllowedError 绝不发奖并清理 pendingReward');
  // clipboard.writeText reject
  gFail.onShareReward = (gg, pending) => handleWebShareReward(gg, pending, {
    title: 't', url: 'http://localhost/',
    nav: { clipboard: { writeText: () => Promise.reject(new Error('no perm')) } },
  });
  gFail.unlockSkin('azure');
  await new Promise((r) => setTimeout(r, 0));
  ok(!gFail.skinUnlocked('azure') && !gFail.pendingReward,
    'clipboard.writeText 拒绝绝不发奖并清理 pendingReward');
  // clipboard API 缺失
  gFail.onShareReward = (gg, pending) => handleWebShareReward(gg, pending, {
    title: 't', url: 'http://localhost/',
    nav: {},
  });
  gFail.unlockSkin('azure');
  await new Promise((r) => setTimeout(r, 0));
  ok(!gFail.skinUnlocked('azure') && !gFail.pendingReward,
    '无 share 且无 clipboard 绝不发奖并清理 pendingReward');
  // clipboard.writeText resolve 才解锁
  gFail.onShareReward = (gg, pending) => handleWebShareReward(gg, pending, {
    title: 't', url: 'http://localhost/',
    nav: { clipboard: { writeText: () => Promise.resolve() } },
  });
  gFail.unlockSkin('azure');
  await new Promise((r) => setTimeout(r, 0));
  ok(gFail.skinUnlocked('azure') && !gFail.pendingReward && gFail.toastMsg.includes('已复制分享链接'),
    'clipboard.writeText 真实 resolve 后解锁并提示已复制分享链接');

  // --- 红队回归：P1-1 混配时 startAd 与 pendingReward 双向互斥 ---
  const gMix = new Game({
    loadSave: () => null,
    commitSave: () => {},
    getNow: () => webNow,
    rewardPolicyOpts: { platform: 'wx', adUnitId: '', noAdPolicy: 'shareTrial' },
  });
  gMix.onShareReward = () => ({ ok: true });
  gMix.startLevel(12);
  gMix.modal = 'skins';
  gMix.unlockSkin('azure');
  const skinToken = gMix.pendingReward.token;
  gMix.modal = null;
  let adStarted = false;
  gMix.startAd(() => { adStarted = true; }, { placement: 'hint' });
  ok(!adStarted && gMix.modal !== 'ad' && !!gMix.pendingReward && gMix.pendingReward.token === skinToken,
    'pendingReward 活跃期间 startAd 被互斥拦截且原单据完好');
  gMix.cancelPendingReward(skinToken); // 清理定时器

  // 清理本段测试中可能挂起的 Web 60s 定时器
  gWeb1._abortPendingReward();
  gWeb2._abortPendingReward();
  gWeb3._abortPendingReward();
  gFail._abortPendingReward();
  gMix._abortPendingReward();
}

console.log('\n[5] 严格分享参数解析 / 锁关拦截 / 封面降级');
{
  ok(parseLaunchLevel({ level: '20' }) === 19, 'level=20 → index 19');
  ok(parseLaunchLevel({ beam: '0' }) === 19, 'beam=0 → index 19');
  ok(parseLaunchLevel({ level: '0' }) === null && parseLaunchLevel({ level: '61' }) === null, '越界关号返回 null');
  ok(parseLaunchLevel({ level: '1.5' }) === null && parseLaunchLevel({ level: 'abc' }) === null, '小数/非数字返回 null');
  ok(parseLaunchLevel({ level: 'bad', beam: '0' }) === null, '显式非法 level 不回退 beam');

  const g = new Game({ loadSave: () => null, commitSave: () => {} });
  const entered = g.tryEnterLevel(59);
  ok(!entered && g.phase === 'levels' && g.highlightCell && g.highlightCell.index === 59, '锁关分享落地进选关并高亮目标格');

  const pTitle = buildSharePayload(g, 'friend');
  ok(pTitle.query === 'from=menu', '选关/首页分享 query=from=menu');
  g.startLevel(0);
  const pPlay = buildSharePayload(g, 'timeline');
  ok(pPlay.query === 'level=1' && !pPlay.query.includes('admin'), '游玩中转发仅白名单 level=1');

  // 封面导出抛错优雅降级无图 payload
  const sc = createShareController({
    drawSceneOnly: () => { throw new Error('boom'); },
  });
  const pl = sc.payload(g, 'friend');
  ok(pl.title.includes('第 1 关') && pl.query === 'level=1' && !pl.imageUrl, '封面异常时优雅回退无图标题+query');
}

console.log('\n[6] 隔离 test-access（5 连击 / 徽标退出 / 存档零污染）');
{
  ok(!isTestAccessAllowed({ platform: 'web', hostname: 'example.com' }), '非本机域名拒绝管理员入口');
  ok(isTestAccessAllowed({ platform: 'web', hostname: 'localhost' }), 'localhost 允许本机管理员入口');
  ok(!isTestAccessAllowed({ platform: 'wx', channel: 'release' }), 'release 渠道拒绝管理员入口');
  ok(!isTestAccessAllowed({ platform: 'wx', channel: 'trial', wxApi: { getAccountInfoSync: () => ({ miniProgram: { envVersion: 'release' } }) } }), 'trial 包在 release 环境仍拒绝');
  ok(isTestAccessAllowed({ platform: 'wx', channel: 'trial', wxApi: { getAccountInfoSync: () => ({ miniProgram: { envVersion: 'trial' } }) } }), 'trial 包在 trial 环境允许');

  let t = 0;
  let fired = 0;
  const fakeGame = { phase: 'title', modal: null };
  const rec = createTapRecognizer({ onTrigger: () => fired++, getNow: () => t });
  // 4 击不触发
  for (let i = 0; i < 4; i++) { rec.down(fakeGame, 360, 380); t += 50; rec.up(fakeGame, 360, 380, false); t += 150; }
  ok(fired === 0, '4 连击不触发');
  // 超时中断后重新计 5 击
  t += 600;
  for (let i = 0; i < 5; i++) { rec.down(fakeGame, 360, 380); t += 50; rec.up(fakeGame, 360, 380, false); t += 150; }
  ok(fired === 1, '有效 5 连击触发一次');

  for (const k of Object.keys(store)) delete store[k];
  const normalGame = new Game();
  normalGame.save.unlocked = 2;
  normalGame.commitSave(normalGame.save);
  const beforeBytes = store['projection.save.v3'];

  let active = normalGame;
  const ctrl = createTestAccessController({
    normalGame,
    createGame: (opts) => new Game(opts),
    allowed: true,
    onSwap: (g) => { active = g; },
  });
  ctrl.enter({ openLevels: true });
  ok(ctrl.isAdmin && active !== normalGame && active.isUnlocked(59), 'ADMIN 使用独立内存克隆实例并解锁 60 关');
  active.startLevel(59);
  active.winFromBeam({ time: 9.5, stars: 3 });
  active.save.skins.unlocked.push('azure');
  active.equipSkin('azure');
  ok(store['projection.save.v3'] === beforeBytes && !normalGame.isUnlocked(59), 'ADMIN 内通关/换皮绝不污染普通存档');

  const hitExit = ctrl.handleBadgeDown(ADMIN_BADGE_HIT.x + 20, ADMIN_BADGE_HIT.y + 20);
  ok(hitExit && !ctrl.isAdmin && active === normalGame && normalGame.phase === 'levels', '点 ADMIN 徽标一键恢复普通视角');
}

console.log('\n[7] 双光源色形编码（零数字 1/2）与全 60 关统一 3 秒保持条');
{
  const g = new Game({ loadSave: () => null, commitSave: () => {} });
  // 全部 6 个经典双光源关（11, 12, 13, 14, 18, 19）：fillText 不得出现裸 '1'/'2' 灯牌标签
  for (const lvNo of [11, 12, 13, 14, 18, 19]) {
    g.startLevel(lvNo - 1);
    const { ctx, texts } = makeMockCtx();
    draw(ctx, g, 1.0);
    const bareDigits = texts.filter((s) => s === '1' || s === '2' || /^\d+\/\d+$/.test(s));
    ok(bareDigits.length === 0, `第 ${lvNo} 关双光源零数字灯牌标签（发现 ${bareDigits.join(',') || '无'}）`);
  }

  // 捕获 fillText 坐标，验证经典第 1 关与光学第 20 关的 3 秒保持文案和坐标 100% 一致
  const captureTexts = (gameObj, t) => {
    const log = [];
    const { ctx } = makeMockCtx();
    ctx.fillText = (s, x, y) => log.push({ s: String(s), x, y });
    draw(ctx, gameObj, t);
    return log;
  };

  g.startLevel(0);
  g.lights[0].pos = { ...g.level.lights[0].goal };
  g.lights[0].target = { ...g.level.lights[0].goal };
  for (let i = 0; i < 60; i++) g.update(1 / 60);
  const cLog = captureTexts(g, 1.0);
  const cHold = cLog.find((item) => item.s.startsWith('保持 '));

  g.startLevel(19);
  g.beam.place('p0', 360, 640);
  for (let i = 0; i < 60; i++) g.update(1 / 60);
  const bLog = captureTexts(g, 1.0);
  const bHold = bLog.find((item) => item.s.startsWith('保持 '));
  const bOld = bLog.find((item) => /保持 .*\/ 3s/.test(item.s));

  ok(!!cHold && !!bHold, '经典与光学均渲染统一「保持 X.X / 3 秒」');
  ok(!bOld, '光学关不再渲染顶部旧文案「保持 X.X / 3s」');
  ok(cHold && bHold && cHold.x === bHold.x && cHold.y === bHold.y && bHold.s.endsWith('秒'),
    `经典与光学保持条文案坐标完全一致（classic=${cHold?.x},${cHold?.y} beam=${bHold?.x},${bHold?.y}）`);

  // 验证全部 41 关光学元件与摇杆手柄映射到屏幕后均不与统一保持条（文字顶 y≈1032）重叠
  let maxMappedY = 0;
  for (const lv of LEVELS.filter((l) => l.mode === 'beam')) {
    for (const l of lv.lights || []) {
      if (!l.joystick) continue;
      const [minA, maxA] = l.angleRange || [-180, 180];
      const maxY = l.bounds && l.draggable !== false ? l.bounds.y1 : l.y;
      for (let a = minA; a <= maxA; a += 5) {
        const hp = handlePoint({ ...l, y: maxY, angle: a });
        const sp = beamWorldToScreen(hp.x, hp.y + 18);
        if (sp.y > maxMappedY) maxMappedY = sp.y;
      }
    }
  }
  ok(maxMappedY <= 1020, `全部光学摇杆手柄映射后最大底边 ${maxMappedY.toFixed(1)} <= 1020（与统一保持条零重叠）`);
}

console.log(`\n${fail ? '❌' : '✅'} 通过 ${pass} 项，失败 ${fail} 项`);
process.exit(fail ? 1 : 0);
