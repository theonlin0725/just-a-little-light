// 本轮新增机制的回归测试：双侧水晶、移除障碍、皮肤、广告回调、选关与存档迁移。
//   node tests/features.test.mjs

const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};

const { Game } = await import('../src/game.js');
const { LEVELS } = await import('../src/levels-live.js');
const { sceneToScreen } = await import('../src/layout.js');
const { WALL_L } = await import('../src/config.js');
const { ads } = await import('../src/ads.js');
const { sfx } = await import('../src/audio.js');
const { SKINS } = await import('../src/skins.js');
const { mechanismForLevel, isBasicTutorial, teachesDualLight } = await import('../src/tutorial.js');

let pass = 0;
let fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log(`  ✓ ${m}`); } else { fail++; console.log(`  ✗ ${m}`); } };
const run = (g, sec, dt = 1 / 60) => { for (let i = 0; i < Math.round(sec / dt); i++) g.update(dt); };
const teleport = (g, x, y, i = 0) => { g.lights[i].pos = { x, y }; g.lights[i].target = { x, y }; };

console.log('\n[1] 经典 1–19 关左侧镜像水晶真实参与投影与遮挡');
{
  const g = new Game();
  g.startLevel(2); // 第 3 关 双星（单灯经典镜像左墙）
  const leftIdx = g.crystals.findIndex((c) => c.def.side === 'l');
  ok(leftIdx >= 0, '左侧镜像水晶存在');
  let lit = 0;
  let dark = 0;
  const B = g.level.bounds;
  for (let y = B.y0; y <= B.y1; y += 40) {
    for (let x = B.x0; x <= B.x1; x += 40) {
      teleport(g, x, y);
      g.refresh();
      if (g.crystals[leftIdx].lit) lit++; else dark++;
    }
  }
  ok(lit > 0 && dark > 0, `左侧水晶会随位置明灭（亮 ${lit} / 灭 ${dark}）`);
  ok(g.bandsL.length > 0, '左墙确实收到影子（bandsL 非空）');
}

console.log('\n[2] 移除障碍同时作用于画面与判定，重开恢复');
{
  const g = new Game();
  g.startLevel(1); // 第 2 关 一线天（纯静态双挡板）
  let darkPos = null;
  const B = g.level.bounds;
  for (let y = B.y0; y <= B.y1 && !darkPos; y += 30) {
    for (let x = B.x0; x <= B.x1; x += 30) {
      teleport(g, x, y);
      g.refresh();
      if (!g.allLit) { darkPos = { x, y }; break; }
    }
  }
  ok(!!darkPos, '存在被挡住的位置');
  const before = g.polys.length;
  g.level.blocks.forEach((_, i) => g.removed.add(`b${i}`));
  g.refresh();
  ok(g.polys.length < before, `移除后参与遮挡的物体变少（${before} → ${g.polys.length}）`);
  teleport(g, darkPos.x, darkPos.y);
  g.refresh();
  ok(g.allLit, '障碍移走后同一个位置可以全亮（说明确实影响判定）');
  g.restart();
  ok(g.removed.size === 0 && g.polys.length === before, '重开后障碍恢复');
}

console.log('\n[3] 皮肤只改观感，不改几何');
{
  for (const k of Object.keys(store)) delete store[k];
  const results = [];
  for (const sk of SKINS) {
    const g = new Game();
    g.save.skins.unlocked = SKINS.map((s) => s.id);
    g.equipSkin(sk.id);
    g.startLevel(4); // 第 5 关 交叠
    g.lights.forEach((l, i) => teleport(g, l.goal.x, l.goal.y, i));
    const sig = [];
    for (let k = 0; k < 40; k++) {
      g.update(1 / 60);
      sig.push(g.crystals.map((c) => (c.lit ? 1 : 0)).join(''));
    }
    results.push({ id: sk.id, sig: sig.join('|'), won: g.phase === 'win' || g.holdTime > 0 });
  }
  ok(results.every((r) => r.sig === results[0].sig), '四款皮肤下每帧的亮灭序列完全一致');
  for (const k of Object.keys(store)) delete store[k];
  ok(new Game().skin.id === 'default', '新存档默认使用免费皮肤');
}

console.log('\n[4] 广告：切关作废回调 / 不重复播放 / 暂停计时');
{
  const pending = [];
  const realShow = ads.showRewarded;
  ads.showRewarded = () => new Promise((res) => pending.push(res));

  const g = new Game({ rewardPolicyOpts: { simulatedVideo: true } });
  g.startLevel(12); // 第 13 关 tier >= 3，移障碍需要激励视频
  ok(!g.hintFree(2), '高难度关的移除需要激励获取');
  g.enterRemoveMode();
  g.removeSel = { kind: 'block', index: 0 };
  g.confirmRemove();
  ok(g.modal === 'ad', '确认后进入广告');
  g.startAd(() => {}); // 重复点击
  ok(pending.length === 1, '广告播放中不会重复请求');

  g.startLevel(0); // 切关
  pending[0]('completed');
  await new Promise((r) => setTimeout(r, 0));
  ok(g.removed.size === 0, '切关后旧广告回调不会误改新关卡');
  ok(g.modal === null, '广告态已解除');

  // 暂停计时（纯静态第 3 关）
  const g2 = new Game();
  g2.startLevel(2);
  g2.lights.forEach((l, i) => teleport(g2, l.goal.x, l.goal.y, i));
  run(g2, 1.2);
  const t0 = g2.levelTime;
  const h0 = g2.holdTime;
  g2.modal = 'ad';
  run(g2, 1.5);
  ok(g2.levelTime === t0 && g2.holdTime === h0, '广告期间关卡时间与保持进度都冻结');
  g2.modal = null;
  run(g2, 2.2);
  ok(g2.phase === 'win', '回到游戏后接着保持 3 秒仍然能通关');

  // 广告取消：不发奖
  const p2 = [];
  ads.showRewarded = () => new Promise((res) => p2.push(res));
  const g3 = new Game({ rewardPolicyOpts: { simulatedVideo: true } });
  g3.startLevel(12);
  g3.enterRemoveMode();
  g3.removeSel = { kind: 'block', index: 0 };
  g3.confirmRemove();
  p2[0]({ status: 'cancelled', rewarded: false, reason: 'closed', message: '广告未看完，没有奖励' });
  await new Promise((r) => setTimeout(r, 0));
  ok(g3.removed.size === 0, '广告未看完不会移除障碍');
  ok(g3.modal === null, '取消后回到游戏');

  // 音频 suspend/resume 联动（广告期间暂停，结束后恢复；切后台中则保持暂停）
  let suspended = 0;
  let resumed = 0;
  const realSuspend = sfx.suspend.bind(sfx);
  const realResume = sfx.resume.bind(sfx);
  sfx.suspend = () => { suspended++; };
  sfx.resume = () => { resumed++; };
  const p3 = [];
  ads.showRewarded = () => new Promise((res) => p3.push(res));
  const gAudio = new Game();
  gAudio.startLevel(12);
  gAudio.startAd(() => {});
  ok(suspended === 1 && resumed === 0, '播放广告前暂停音频');
  p3[0]({ status: 'nofill', rewarded: false, reason: 'no_fill', message: '暂时没有合适的广告，稍后再试' });
  await new Promise((r) => setTimeout(r, 0));
  ok(resumed === 1 && gAudio.toastMsg.includes('暂时没有合适的广告'), '报错退出后恢复音频并提示错误原因');

  // 光学关（20–60）提示阶梯：20–30 教学关免费，31+ 挑战关第 1 级免费、第 2 级看广告永久解锁并写存档
  for (const k of Object.keys(store)) delete store[k];
  const gBeam = new Game({ rewardPolicyOpts: { simulatedVideo: true } });
  gBeam.save.unlocked = 59;
  gBeam.startLevel(19); // 第 20 关 初折（教学关）
  ok(gBeam.beamHintFree(1) && gBeam.beamHintFree(2), '光学教学关（第 20 关）两级提示均免费');

  gBeam.startLevel(30); // 第 31 关 各赴一岸（非教学挑战关）
  ok(gBeam.beamHintFree(1) && !gBeam.beamHintFree(2), '光学挑战关（第 31 关）1 级免费、2 级需激励解锁');
  gBeam.requestBeamHint(1);
  ok(gBeam.hintTier === 1 && !!gBeam.beamHintText, '光学挑战关 1 级文字提示免费开启');

  // 光学关广告期间冻结 BeamSession 计时与保持进度
  gBeam.beam.started = true;
  run(gBeam, 0.5);
  const be0 = gBeam.beam.elapsed;
  const bh0 = gBeam.beam.hold;
  const p4 = [];
  let gotPlacement = '';
  ads.showRewarded = (pl) => {
    gotPlacement = pl;
    return new Promise((res) => p4.push(res));
  };
  gBeam.requestBeamHint(2);
  ok(gBeam.modal === 'ad' && gotPlacement === 'hint', '光学挑战关 2 级提示走 hint 广告位');
  run(gBeam, 1.0);
  ok(gBeam.beam.elapsed === be0 && gBeam.beam.hold === bh0, '广告期间光学关计时与保持进度完全冻结');
  p4[0]({ status: 'completed', rewarded: true, reason: 'ended', message: '' });
  await new Promise((r) => setTimeout(r, 0));
  ok(gBeam.beam.hintRings === true && gBeam.save.hints[31] === true, '光学挑战关看完广告高亮落点并写入存档');
  ok(store['projection.save.v3'] && store['projection.save.v3'].includes('"hints"'), '存档 projection.save.v3 持久化提示解锁');

  // 重开或重新进入该关永久免费复看，不再弹广告
  const gBeamReload = new Game({ rewardPolicyOpts: { simulatedVideo: true } });
  gBeamReload.startLevel(30);
  ok(gBeamReload.beamHintUnlocked() && gBeamReload.beamHintFree(2), '重进第 31 关仍保持落点提示已解锁');
  let calledAdAgain = false;
  ads.showRewarded = () => {
    calledAdAgain = true;
    return Promise.resolve({ status: 'completed', rewarded: true });
  };
  gBeamReload.requestBeamHint(2);
  ok(!calledAdAgain && gBeamReload.beam.hintRings === true, '已解锁光学关重开直接免费开启落点高亮，不重复扣看广告');

  // 未配置广告位时（wx provider），点击不闪烁黑屏遮罩也不打断音频
  ads._reset();
  ads.configure({ provider: 'wx', adUnitId: '' });
  const suspBefore = suspended;
  const gNoId = new Game();
  gNoId.startLevel(12);
  gNoId.startAd(() => {});
  ok(gNoId.modal === null && suspended === suspBefore && gNoId.toastMsg.includes('暂未配置广告位'), '未配置 adUnitId 时温和提示且不闪黑屏遮罩');

  sfx.suspend = realSuspend;
  sfx.resume = realResume;
  ads._reset();
  ads.showRewarded = realShow;
}

console.log('\n[5] 皮肤解锁与持久化');
{
  for (const k of Object.keys(store)) delete store[k];
  ok(SKINS.filter((s) => !s.free).every((s) => s.tag === '转发解锁'), '未解锁皮肤元信息 tag 统一为转发解锁');
  const g = new Game();
  const target = SKINS.find((s) => !s.free);
  ok(!g.skinUnlocked(target.id), '付费皮肤初始锁定');
  g.unlockSkin(target.id); // 模拟转发解锁
  g.save.skins.unlocked.push(target.id); // 直接给（此处只验证状态机）
  g.equipSkin(target.id);
  ok(g.skin.id === target.id && g.save.skins.equipped === target.id, '装备后写入存档');
  const g2 = new Game();
  ok(g2.skin.id === target.id, '重新载入后仍是已装备的皮肤');
}

console.log('\n[6] 旧存档迁移与选关状态');
{
  for (const k of Object.keys(store)) delete store[k];
  store['projection.save.v2'] = JSON.stringify({ unlocked: 35, best: { 36: { time: 12.5 } }, hints: {} });
  delete store['projection.save.v3'];
  const g = new Game();
  ok(g.save.unlocked === 36, '旧档打通 36 关但 unlocked=35，被修正为 36');
  ok(g.save.campaignRev === 1, '迁移后写入 campaignRev=1');
  ok(g.save.legacyBest[36] && g.save.legacyBest[36].time === 12.5 && !g.save.best[36], '非同题旧成绩归档至 legacyBest，不伪造新题纪录');
  ok(g.isUnlocked(35), '第 36 关仍可进入');
  ok(g.isUnlocked(36), '通关第 36 关后第 37 关自动解锁');
  ok(!g.isUnlocked(37), '第 38 关仍然锁着');
  ok(g.levelCleared(35), '第 36 关仍显示为已通关（读 clearedLegacy）');
  ok(g.skin.id === 'default' && g.skinUnlocked('default'), '旧档默认拥有免费皮肤');

  // 重玩旧关不降低解锁进度
  g.startLevel(0);
  g.crystals.forEach((c) => { c.lit = true; });
  g.holdTime = 3;
  g.win();
  ok(g.save.unlocked === 36, '重玩第 1 关不会把解锁进度改小');
  ok(g.save.legacyBest[36] && g.save.legacyBest[36].time === 12.5, '也不会覆盖归档旧成绩');
}

console.log('\n[7] 60 关都能从选关进入');
{
  const g = new Game();
  g.save.unlocked = LEVELS.length - 1;
  let bad = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    const gg = new Game();
    gg.save.unlocked = LEVELS.length - 1;
    gg.startLevel(i);
    if (gg.phase !== 'play' || gg.crystals.length === 0) bad++;
  }
  ok(bad === 0, `全部 ${LEVELS.length} 关可以进入`);
  ok(LEVELS.length === 60, '关卡总数为 60');
  const classicN = LEVELS.filter((l) => l.mode === 'classic').length;
  const beamN = LEVELS.filter((l) => l.mode === 'beam').length;
  ok(classicN === 19 && beamN === 41, `主线结构：经典 ${classicN} 关 + 光学 ${beamN} 关`);
  ok(LEVELS.filter((l) => l.mode === 'classic' && l.id <= 14).every((l) => l.mirrored && l.crystals.some((c) => c.side === 'l') && !l.wallR), '1–14 经典关均为单左镜像墙');
  ok(LEVELS.filter((l) => l.mode === 'classic' && l.id >= 15).every((l) => !l.mirrored && l.wallL && l.wallR), '15–19 经典关均为双岸左右真墙');
}

console.log('\n[8] 底栏五个图标：顺序、命中、暂停、返回');
{
  for (const k of Object.keys(store)) delete store[k];
  const g = new Game();
  g.save.unlocked = LEVELS.length - 1;
  g.startLevel(4);
  const bar = (id) => g.bottomBar.find((b) => b.id === id);
  const tapBtn = (id) => g.pointerDown(bar(id).cx, bar(id).cy);

  ok(g.bottomBar.map((b) => b.id).join(',') === 'levels,restart,hint,skin,home', '顺序：选关→重来→提示→皮肤→首页');

  let overlap = false;
  for (let i = 0; i < g.bottomBar.length; i++) {
    for (let j = i + 1; j < g.bottomBar.length; j++) {
      const a = g.bottomBar[i];
      const b = g.bottomBar[j];
      if (a.hx < b.hx + b.hw && b.hx < a.hx + a.hw) overlap = true;
    }
  }
  ok(!overlap, '五个热区互不重叠');
  ok(g.bottomBar.every((b) => b.hw * (360 / 720) >= 44), '窄屏下热区 >= 44 CSS px');

  tapBtn('levels');
  ok(g.phase === 'levels' && !g.dragging, '点"选关"进入选关且不拖光源');
  g.pointerDown(g.ui.back.x + 10, g.ui.back.y + 10);
  ok(g.phase === 'play' && g.levelIndex === 4, '「继续游戏」回到原关卡');

  // 按"屏幕上光源的位置"点，而不是写死画布中央（布局随关卡内容变化）
  const lm = g.lights[g.active].pos;
  const sm = sceneToScreen(lm, g.sceneLayout, g.sceneDir);
  g.pointerDown(sm.x, sm.y);
  ok(g.phase === 'play' && g.dragging, '点光源即可恢复拖动');
  g.pointerUp();

  for (let i = 0; i < 30; i++) g.update(1 / 60);
  tapBtn('restart');
  ok(g.levelTime < 0.1, '点"重来"重置本局');

  tapBtn('hint');
  ok(g.modal === 'hint', '点"提示"打开提示面板');
  g.pointerDown(g.ui.close.x + 10, g.ui.close.y + 10);
  ok(g.modal === null, '关闭提示面板');

  tapBtn('skin');
  ok(g.modal === 'skins', '点"皮肤"打开面板');
  const h0 = g.holdTime;
  const t0 = g.levelTime;
  for (let i = 0; i < 60; i++) g.update(1 / 60);
  ok(g.holdTime === h0 && g.levelTime === t0, '皮肤面板打开时关卡暂停');
  g.pointerDown(g.ui.skinClose.x + 10, g.ui.skinClose.y + 10);
  ok(g.modal === null && g.phase === 'play', '关闭皮肤面板回到关卡');

  tapBtn('home');
  ok(g.phase === 'title', '点"首页"回到首页');
  ok(g.modal === null && !g.dragging && g.holdTime === 0, '回首页清理遮罩/拖动/保持计时');
  ok(g.save.unlocked === LEVELS.length - 1, '回首页不丢解锁进度');
}

console.log('\n[9] 教学文案与极简结算文案红线');
{
  const g = new Game();
  const firstWith = (pred) => LEVELS.find(pred).id;

  ok(mechanismForLevel(1)?.id === 'basic', '第 1 关：基础规则');
  ok(mechanismForLevel(2) === null, '第 2 关不再重复基础规则');
  ok(mechanismForLevel(firstWith((l) => l.mode === 'classic' && l.crystals.length >= 2))?.id === 'multi', '多目标首关有教学');
  ok(mechanismForLevel(firstWith((l) => l.mode === 'classic' && (l.movers || []).length > 0))?.id === 'mover', '移动遮挡首关有教学');
  ok(mechanismForLevel(firstWith((l) => l.mode === 'classic' && (l.movers || []).some((m) => m.pulse)))?.id === 'roamer', '干扰角色首关有教学');

  g.startLevel(0);
  ok(g.teach?.id === 'basic' && g.teachBasic && !!g.classicTut, '第 1 关：启用互动教学引导');
  g.startLevel(1);
  ok(g.teach === null && !g.teachBasic && !g.classicTut, '第 2 关：引导不重复出现');

  // 结算文案静态检查（严禁「用时」「稳态保持」「刷新本关最佳用时」「V2 选关」）
  const { readFileSync } = await import('node:fs');
  const renderSrc = readFileSync(new URL('../src/render.js', import.meta.url), 'utf8');
  const winBlock = renderSrc
    .slice(renderSrc.indexOf('function drawWin('), renderSrc.indexOf('/* ---------------- 弹窗 ---------------- */'))
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');
  ok(!winBlock.includes('用时'), '统一结算页不含「用时」');
  ok(!winBlock.includes('稳态保持'), '统一结算页不含「稳态保持」');
  ok(!winBlock.includes('刷新本关最佳用时'), '统一结算页不含「刷新本关最佳用时」');
  ok(!winBlock.includes('V2 选关'), '统一结算页不含「V2 选关」');
  ok(winBlock.includes('✦ 新纪录'), '统一结算页使用极简「✦ 新纪录」');

  // 重玩教学关仍然显示（不因看过而永久隐藏）
  g.startLevel(0);
  const t = g.classicTut;
  g.restart();
  ok(!!t && !!g.classicTut, '重玩第 1 关仍显示互动引导');
  g.startLevel(19);
  ok(!!g.beam.tutorial, '重玩第 20 关仍显示光学分步引导');
}

console.log(`\n${fail ? '❌' : '✅'} 通过 ${pass} 项，失败 ${fail} 项`);
process.exit(fail ? 1 : 0);
