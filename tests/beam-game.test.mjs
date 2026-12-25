// BeamSession / Game 集成测试：16 关全部可解、5 模块渐进引导、两阶段机关、双解摇杆、合光晶格、选关中心与手感护栏。
//   node tests/beam-game.test.mjs

import assert from 'node:assert/strict';

const store = {};
globalThis.localStorage = {
  getItem(k) { return k in store ? store[k] : null; },
  setItem(k, v) { store[k] = String(v); },
  removeItem(k) { delete store[k]; },
};

const { Game } = await import('../src/game.js');
const { BeamSession, TOUCH_OFFSET_Y, HOLD_GRACE } = await import('../src/beam-game.js');
const { beamWorldToScreen } = await import('../src/beam-view.js');
const { BEAM_LEVELS, BEAM_CHAPTERS } = await import('../src/beam-levels.js');
const { calcBeamStars, normalizeTheme } = await import('../src/beam-themes.js');
const { drawBeam } = await import('../src/beam-render.js');

let n = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  n++;
  console.log(`  ✓ ${msg}`);
}
function run(session, seconds, dt = 1 / 60) {
  const count = Math.round(seconds / dt);
  for (let i = 0; i < count; i++) session.update(dt);
}

function solveLevel(s) {
  const id = s.level.id;
  s.started = true;
  if (id === 'beam-prism') s.place('p0', 360, 640);
  else if (id === 'beam-prism-2') {
    s.place('p0', 160, 580);
    s.place('p1', 420, 580);
  } else if (id === 'beam-prism-z') {
    s.place('p0', 240, 460);
    s.place('p1', 460, 680);
  } else if (id === 'beam-prism-3') {
    s.place('p0', 130, 360);
    s.place('p1', 590, 360);
    s.place('p2', 590, 740);
  } else if (id === 'beam-filter-1') {
    s.place('f0', 340, 620);
  } else if (id === 'beam-filter-2') {
    s.place('f_blue', 360, 480);
    s.place('f_yellow', 360, 720);
  } else if (id === 'beam-filter-split') {
    s.place('p0', 300, 620);
    s.place('f_red', 300, 480);
    s.place('f_blue', 460, 620);
  } else if (id === 'beam-gate-1') {
    // 第一阶段：照锁存机关 0.9s 永久开门
    s.place('p0', 260, 740);
    run(s, 1.0);
    ok(s.gateState('g0')?.open && !s.result.allLit, 'Lv8 叩门阶段1：仅开机关门，水晶尚不亮');
    // 第二阶段：移动同一颗棱镜穿门照亮水晶
    s.place('p0', 530, 740);
  } else if (id === 'beam-gate-2') {
    s.place('p0', 320, 620);
    s.place('f_red', 320, 500);
    run(s, 0.7);
  } else if (id === 'beam-gate-chain') {
    s.place('p0', 260, 740);
    s.place('f_yellow', 260, 580);
    run(s, 0.9);
    ok(s.gateState('g_latch')?.open && !s.result.allLit, 'Lv10 破盾启门阶段1：击碎中盾');
    s.place('p0', 450, 740);
    s.place('f_blue', 310, 740);
    run(s, 0.7);
  } else if (id === 'beam-joystick-1') {
    s.setAngle('l0', -90);
  } else if (id === 'beam-joystick-2') {
    s.setAngle('l0', -45);
    s.place('p0', 540, 660);
    s.place('f_blue', 540, 480);
  } else if (id === 'beam-joystick-routes') {
    // 路线 B：右拨 -45° 接右下方可移棱镜 + 红滤镜
    s.setAngle('l0', -45);
    s.place('p_move1', 560, 820);
    s.place('f_red', 560, 670);
  } else if (id === 'beam-spectrum-1') {
    s.place('p0', 340, 640);
  } else if (id === 'beam-combine-2') {
    s.place('p_disp', 360, 880);
    s.place('p_left', 239, 620);
    s.place('p_right', 481, 620);
  } else if (id === 'beam-finale') {
    // 阶段1：摇杆 -120° + 红滤镜开红锁存门
    s.setAngle('l0', -120);
    s.place('f_red', 280, 881);
    run(s, 0.9);
    ok(s.gateState('g0')?.open && !s.result.allLit, 'Lv16 万象归光阶段1：开红锁存门');
    // 阶段2：摇杆 -90° + 色散 + 右反射，合出绿光穿门
    s.setAngle('l0', -90);
    s.place('p_disp', 360, 850);
    s.place('p_right', 481, 590);
  }
}

console.log('\n[1] 5 个玩法模块共 16 关全部开局不自赢、结构合规且可保持 3 秒通关');
{
  ok(BEAM_LEVELS.length === 16, `共 16 关（实际 ${BEAM_LEVELS.length}）`);
  for (const ch of BEAM_CHAPTERS) {
    const tuts = BEAM_LEVELS.filter((l) => l.chapter === ch.id && l.timeLimit === 0 && l.tutorial);
    ok(tuts.length === 2, `${ch.name} 配有 2 关无计时渐进引导关`);
  }

  for (let i = 0; i < BEAM_LEVELS.length; i++) {
    const s = new BeamSession({ start: i });
    ok(s.phase === 'play' && !s.result.allLit, `第 ${i + 1} 关 ${s.level.name} 初始未自赢`);
    solveLevel(s);
    run(s, 3.6);
    ok(s.phase === 'win', `第 ${i + 1} 关 ${s.level.name} 保持 3 秒通关`);
    ok(s.hold >= 3 && s.winInfo && s.winInfo.index === i, `第 ${i + 1} 关结算状态正确`);
  }
}

console.log('\n[2] 第 13 关双解路线（路线 A 开左门）同样可通关');
{
  const idx = BEAM_LEVELS.findIndex((l) => l.id === 'beam-joystick-routes');
  const s = new BeamSession({ start: idx });
  s.started = true;
  s.setAngle('l0', -150);
  run(s, 0.8);
  ok(s.gateState('g0')?.open, '路线 A：-150° 开启左侧锁存门');
  s.setAngle('l0', -135);
  s.place('f_red', 160, 680);
  run(s, 3.3);
  ok(s.phase === 'win', '路线 A 同样可 3 秒通关');
}

console.log('\n[3] 固定光源禁止拖动防逃课 + 引导步骤防卡死');
{
  const s = new BeamSession({ start: 0 });
  const lx = s.scene.lights[0].x;
  const ly = s.scene.lights[0].y;
  s.pointerDown(lx, ly);
  s.pointerMove(lx + 100, ly - 100);
  s.pointerUp();
  ok(s.scene.lights[0].x === lx && s.scene.lights[0].y === ly, '固定光源（draggable=false）不可被拖走逃课');

  // 引导步：即使拖在非框心（仍满足 allLit）也通过 any: OR 条件推进
  s.place('p0', 360, 640);
  s.update(1 / 60);
  ok(s.view.index === 1, '棱镜到位后推进到第 2 步引导');
  run(s, 3.2);
  ok(s.tutorial.done, '全亮并保持后引导完成');
}

console.log('\n[4] 全亮冻结倒计时 + 0.8s 保持断光宽限缓冲');
{
  const level = JSON.parse(JSON.stringify(BEAM_LEVELS[0]));
  level.timeLimit = 8;
  level.tutorial = null;
  const s = new BeamSession({ levels: [level], start: 0 });
  s.started = true;
  run(s, 1);
  const before = s.elapsed;
  ok(before > 0.9 && before < 1.1, `未解题时计时前进（${before.toFixed(2)}s）`);
  s.place('p0', 360, 640);
  run(s, 1);
  ok(s.result.allLit && s.frozen, '全亮后倒计时冻结');
  ok(Math.abs(s.elapsed - before) < 0.02, '冻结期间 elapsed 不再增加');

  s.place('p0', 360, 800);
  run(s, 0.4);
  ok(s.inHoldGrace && s.frozen && s.hold > 0.9, `断光 0.4s（< ${HOLD_GRACE}s）进入宽限缓冲，不丢保持进度`);

  s.place('p0', 360, 640);
  run(s, 0.5);
  ok(!s.inHoldGrace && s.hold > 1.4, '宽限内接回后无缝续上保持进度');

  s.place('p0', 360, 800);
  run(s, 1.8);
  ok(!s.result.allLit && !s.frozen && s.hold === 0, '断光超过宽限后保持中断清零');
  ok(s.elapsed > before + 0.8, '倒计时从冻结值继续前进');
}

console.log('\n[5] 主线融合：首页无独立 V2 按钮、统一 60 关选关/底栏/主存档');
{
  for (const k of Object.keys(store)) delete store[k];
  const g = new Game();
  ok(!g.ui.beam, '首页已移除独立的 V2 按钮');
  g.save.unlocked = 59;
  g.startLevel(19); // 第 20 关 初折
  ok(g.mode === 'beam' && g.phase === 'play' && g.beam && g.beam.embedded === true, 'startLevel(19) 嵌入启动第 20 关光学模式');
  ok(g.beam.theme === 'a', '光学主线锁定方案 A 月影');
  ok(g.bottomBar.map((b) => b.id).join(',') === 'levels,restart,hint,skin,home', '光学主线复用统一底部 5 键栏');

  // 提示面板可用
  g.activate('hint');
  ok(g.modal === 'hint', '光学关点提示打开统一提示面板');
  g.pointerDown(g.hintRow(1).x + 20, g.hintRow(1).y + 20);
  ok(g.modal === null && g.beam.hintRings === true, '光学关提示可开启目标落点高亮环');

  // 选关面板暂停光学模拟
  g.activate('levels');
  const bt0 = g.beam.t;
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  ok(g.phase === 'levels' && g.beam.t === bt0, '打开选关时光学仿真完全冻结');
  g.closeLevels();

  // 通关写入主存档 projection.save.v3（首次不算新纪录，重玩破纪录才算）
  g.beam.place('p0', 360, 640);
  g.beam.started = true;
  for (let i = 0; i < 240; i++) g.update(1 / 60);
  ok(g.phase === 'win' && !!store['projection.save.v3'], '光学通关写入主存档 projection.save.v3');
  ok(g.result.newRecord === false, '首次通关不误标「新纪录」');
  ok(!store['projection.v2demo.v1'], '嵌入式主线不写入旧独立 key projection.v2demo.v1');
}

console.log('\n[6] 24px 防挡手抬高 + 非引导关全局软磁吸 + 下一关 / 返回');
{
  const s = new BeamSession({ start: 2 }); // Lv3 Z字回廊（无引导）
  ok(s.timeLimit === 35 && s.tutorial === null, '进阶关带时限且无引导');
  s.pointerDown(180, 860);
  s.pointerMove(240, 466 + TOUCH_OFFSET_Y);
  ok(s.snapped && Math.abs(s.scene.prisms[0].x - 240) < 1e-3 && Math.abs(s.scene.prisms[0].y - 460) < 1e-3, '24px 抬高偏移 + ±8px 软磁吸精确落位');
  s.pointerUp();

  let exited = 0;
  const s2 = new BeamSession({ start: 0, onExit: () => { exited++; } });
  s2.next();
  ok(s2.index === 1, '下一关切到第 2 关');
  s2.start(BEAM_LEVELS.length - 1);
  s2.next();
  ok(exited === 1, '最后一关 next 触发返回');
}

console.log('\n[7] Game 层指针事件转发（含 24px 抬高与 76px 摇杆拨动）');
{
  const g = new Game();
  g.startLevel(19); // Lv 20 初折
  const bp0 = beamWorldToScreen(360, 820);
  const bp1 = beamWorldToScreen(360, 640 + TOUCH_OFFSET_Y);
  g.pointerDown(bp0.x, bp0.y);
  g.pointerMove(bp1.x, bp1.y);
  g.pointerUp();
  ok(Math.abs(g.beam.scene.prisms[0].y - 640) < 1e-3, 'Game.pointerMove 带 24px 抬高偏移精准拖动棱镜');
  for (let i = 0; i < 240; i++) g.update(1 / 60);
  ok(g.phase === 'win', 'Game.update 推进到 3 秒通关');

  // 摇杆测试（主线第 28 关 拨云寻向，index 27）
  g.startLevel(27);
  const L = g.beam.scene.lights[0];
  const initAngle = L.angle;
  const curHandleAngle = (-initAngle * Math.PI) / 180;
  const hp0 = beamWorldToScreen(L.x + Math.cos(curHandleAngle) * 76, L.y + Math.sin(curHandleAngle) * 76);
  const hp1 = beamWorldToScreen(L.x, L.y + 76);
  g.pointerDown(hp0.x, hp0.y);
  g.pointerMove(hp1.x, hp1.y);
  g.pointerUp();
  ok(Math.abs(L.angle - -90) < 1e-3, '摇杆手柄拨至正下方自锁为 -90°');
  for (let i = 0; i < 220; i++) g.update(1 / 60);
  ok(g.phase === 'win', '摇杆调角后保持 3 秒通关');
}

console.log('\n[8] 独立 BeamSession 主题切换工具兼容校验');
{
  for (const k of Object.keys(store)) delete store[k];
  ok(normalizeTheme('B') === 'b' && normalizeTheme('unknown') === 'a', '主题名大小写与非法值兜底正常');
  const s = new BeamSession({ start: 'menu', theme: 'b' });
  ok(s.theme === 'b', '独立 BeamSession 支持传入 theme=b');
  const tabC = s.selectUi.themeTabs.find((t) => t.id === 'c');
  s.pointerDown(tabC.x + tabC.w / 2, tabC.y + tabC.h / 2);
  ok(s.theme === 'c' && store['projection.v2ui.v1'] === 'c', '独立 BeamSession 主题切换持久化正常');
}

console.log('\n[9] 触控红线、5 章 16 关分页覆盖与结算 3 按钮层级');
{
  const s = new BeamSession({ start: 0, theme: 'a' });
  ok(s.ui.back.w >= 84 && s.ui.back.h >= 84, `选关按钮热区 ${s.ui.back.w}×${s.ui.back.h} >= 84×84`);
  ok(s.ui.restartBtn.w >= 84 && s.ui.restartBtn.h >= 84, `重来按钮热区 ${s.ui.restartBtn.w}×${s.ui.restartBtn.h} >= 84×84`);
  ok(s.selectUi.classicHome.h >= 84, `选关返回按钮高 ${s.selectUi.classicHome.h} >= 84`);

  let totalCards = 0;
  for (let ci = 0; ci < BEAM_CHAPTERS.length; ci++) {
    s.selectChapter(ci);
    const count = s.selectUi.cards.length;
    ok(count >= 3 && count <= 4, `第 ${ci + 1} 章包含 ${count} 张大卡（3–4 张区间）`);
    totalCards += count;
  }
  ok(totalCards === 16, `5 章分页合计覆盖全部 ${totalCards} 关`);

  // 第 1 关通关：3 个按钮互不重叠，点 secondaryNav 进入选关
  s.start(0);
  solveLevel(s);
  run(s, 3.3);
  ok(s.phase === 'win' && !!s.winSnapshot, '通关时记录实时光路快照');
  s.pointerDown(s.ui.secondaryNav.x + 20, s.ui.secondaryNav.y + 20);
  ok(s.phase === 'select', '非末关结算页第 3 按钮进入 V2 选关');

  // 第 16 关通关：第 1 按钮回选关、第 3 按钮回经典首页（零重复）
  let exited = 0;
  const sLast = new BeamSession({ start: 15, onExit: () => { exited++; } });
  solveLevel(sLast);
  run(sLast, 3.3);
  ok(sLast.phase === 'win' && !sLast.hasNext, '第 16 关通关');
  sLast.pointerDown(sLast.ui.secondaryNav.x + 20, sLast.ui.secondaryNav.y + 20);
  ok(exited === 1, '末关结算页第 3 按钮直达经典首页（无重复选关按钮）');
}

console.log('\n[10] 三星评级（parTime）与通关光路缩略图持久化');
{
  for (const k of Object.keys(store)) delete store[k];
  const lv = BEAM_LEVELS[0]; // parTime = 18
  ok(calcBeamStars(lv, 10) === 3, 'parTime 内通关得 3 星');
  ok(calcBeamStars(lv, 22) === 2, '1.5× parTime 内通关得 2 星');
  ok(calcBeamStars(lv, 40) === 1, '超时通关得 1 星');

  const s = new BeamSession({ start: 0, theme: 'b' });
  solveLevel(s);
  run(s, 3.3);
  ok(s.winInfo.stars === 3 && s.totalStars >= 3, '通关后累计星章数量正确');
  const saved = JSON.parse(store['projection.v2demo.v1']);
  ok(Array.isArray(saved.cleared[lv.id].rays) && saved.cleared[lv.id].rays.length > 0, '通关光路线段存入存档供图鉴缩略绘制');
}

console.log('\n[11] 三套主题全界面无头渲染烟雾测试 + 全字号 >= 20px 红线校验');
{
  const fonts = [];
  let setTransformCount = 0;
  const gradStub = { addColorStop() {} };
  const mockCtx = {
    canvas: { width: 780, height: 1688 },
    _font: '500 20px sans-serif',
    get font() { return this._font; },
    set font(v) {
      this._font = v;
      fonts.push(String(v));
    },
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    arc() {},
    rect() {},
    clip() {},
    fill() {},
    stroke() {},
    fillRect() {},
    fillText() {},
    translate() {},
    rotate() {},
    scale() {},
    setLineDash() {},
    drawImage() {},
    measureText(s) { return { width: String(s).length * 14 }; },
    createLinearGradient() { return gradStub; },
    createRadialGradient() { return gradStub; },
    createPattern() { return null; },
    setTransform() { setTransformCount++; },
  };

  for (const theme of ['a', 'b', 'c']) {
    const g = new Game();
    g.fade = 0;
    g.beam = new BeamSession({ start: 'menu', theme });
    g.mode = 'beam';
    drawBeam(mockCtx, g, 1.2); // select

    g.beam = new BeamSession({ start: 0, theme });
    drawBeam(mockCtx, g, 1.2); // play Lv1

    g.beam = new BeamSession({ start: 15, theme });
    drawBeam(mockCtx, g, 1.2); // play Lv16
    g.beam.helperOpen = true;
    drawBeam(mockCtx, g, 1.4); // helper popover

    solveLevel(g.beam);
    run(g.beam, 1.5);
    drawBeam(mockCtx, g, 2.0); // hold progress bar / diegetic ring
    run(g.beam, 2.0);
    drawBeam(mockCtx, g, 4.0); // win modal

    g.beam.fail();
    drawBeam(mockCtx, g, 4.5); // fail modal
  }

  ok(setTransformCount >= 21, `全屏 cover 背景变换在所有主题和界面均生效（${setTransformCount} 次）`);
  ok(fonts.length > 50, `采集到 ${fonts.length} 次字体绘制调用`);
  const badFonts = fonts.filter((f) => {
    const m = f.match(/(\d+(?:\.\d+)?)px/);
    return !m || Number(m[1]) < 20;
  });
  ok(badFonts.length === 0, `全界面所有字体均 >= 20px 逻辑 px（违规 ${badFonts.length} 处${badFonts.length ? ': ' + badFonts[0] : ''}）`);
}

console.log(`\n✅ beam-game: ${n} 项通过`);
