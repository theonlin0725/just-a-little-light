// 主线 60 关全量通关回归：
//   * 第 1–19 关（classic）：真实 pointerDown/Move/Up + BFS 绕障拖灯通关
//   * 第 20–60 关（beam）：开局 0 自赢 + PLAY_BOUNDS 安全校验 + 无超时 + 按解步骤回放 3 秒保持通关
//   * 附加校验：第 1 关互动引导状态推进、所有光学教学关可完成、第 60 关 next() 回到首页

globalThis.localStorage = {
  _d: {},
  getItem(k) { return this._d[k] ?? null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; },
};

const { Game } = await import('../src/game.js');
const { LEVELS } = await import('../src/levels-live.js');
const { pointInPolygon } = await import('../src/geometry.js');
const { sceneToScreen: toScreen } = await import('../src/layout.js');
const { BOUNDS } = await import('../src/config.js');
const { PLAY_BOUNDS } = await import('../src/beam-game.js');
const { elementRadius } = await import('../src/optics.js');

let pass = 0;
let fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log(`  ✗ ${m}`); } };
const STEP = 1 / 60;

/** 在自由空间里用 BFS 规划一条绕开静态障碍的路径 */
function planPath(g, from, to) {
  const B = g.level.bounds || BOUNDS;
  const step = 16;
  const cols = Math.floor((B.x1 - B.x0) / step) + 1;
  const rows = Math.floor((B.y1 - B.y0) / step) + 1;
  const cellOf = (p) => ({
    c: Math.max(0, Math.min(cols - 1, Math.round((p.x - B.x0) / step))),
    r: Math.max(0, Math.min(rows - 1, Math.round((p.y - B.y0) / step))),
  });
  const posOf = (c, r) => ({ x: B.x0 + c * step, y: B.y0 + r * step });
  const blocks = g.level.blocks || [];
  const blocked = (c, r) => {
    const p = posOf(c, r);
    return blocks.some((b) => pointInPolygon(p, b));
  };
  const start = cellOf(from);
  const goal = cellOf(to);
  const key = (c, r) => r * cols + c;
  const prev = new Map();
  const seen = new Set([key(start.c, start.r)]);
  const q = [start];
  let found = false;
  while (q.length) {
    const cur = q.shift();
    if (cur.c === goal.c && cur.r === goal.r) { found = true; break; }
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = cur.c + dc;
      const r = cur.r + dr;
      if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
      const k = key(c, r);
      if (seen.has(k) || blocked(c, r)) continue;
      seen.add(k);
      prev.set(k, cur);
      q.push({ c, r });
    }
  }
  if (!found) return [to];
  const path = [];
  let cur = goal;
  while (cur) {
    path.push(posOf(cur.c, cur.r));
    cur = prev.get(key(cur.c, cur.r));
  }
  path.reverse();
  path.push(to);
  return path;
}

function dragLightTo(g, li, tx, ty) {
  const L = g.lights[li];
  const path = planPath(g, { x: L.pos.x, y: L.pos.y }, { x: tx, y: ty });
  const p0 = toScreen({ x: L.pos.x, y: L.pos.y }, g.sceneLayout, g.sceneDir);
  g.pointerDown(p0.x, p0.y);
  for (const wp of path) {
    for (let guard = 0; guard < 200; guard++) {
      const d = Math.hypot(wp.x - L.pos.x, wp.y - L.pos.y);
      if (d < 3) break;
      const wpS = toScreen({ x: wp.x, y: wp.y }, g.sceneLayout, g.sceneDir);
      g.pointerMove(wpS.x, wpS.y);
      g.update(STEP);
    }
  }
  const tip = toScreen({ x: tx, y: ty }, g.sceneLayout, g.sceneDir);
  g.pointerMove(tip.x, tip.y);
  for (let k = 0; k < 20; k++) g.update(STEP);
  g.pointerUp();
}

function holdUntilWin(g, maxSeconds = 30) {
  const frames = Math.round(maxSeconds / STEP);
  for (let i = 0; i < frames; i++) {
    if (g.phase === 'win') return i * STEP;
    g.update(STEP);
  }
  return g.phase === 'win' ? maxSeconds : -1;
}

ok(LEVELS.length === 60, `主线关卡总数为 60（实际 ${LEVELS.length}）`);
ok(LEVELS.every((l) => !l.timeLimit), '全部 60 关无倒计时超时限制 (timeLimit === 0)');

const rows = [];
for (let i = 0; i < LEVELS.length; i++) {
  const lv = LEVELS[i];
  const g = new Game();
  g.save.unlocked = i;
  g.startLevel(i);

  // 1) 不操作不能自动通关（静态 4s；动态至少两个运动周期 24s）
  const hasMovers = !!(lv.movers && lv.movers.length);
  const idleSec = hasMovers ? 24 : 4;
  for (let k = 0; k < Math.round(idleSec / STEP); k++) {
    g.update(STEP);
    if (g.phase === 'win') break;
  }
  const autoWin = g.phase === 'win';
  ok(!autoWin, `第 ${lv.id} 关 ${lv.name} 开局不操作 ${idleSec}s 不会通关`);

  if (lv.mode === 'beam') {
    // 2) 检查元件边界（不与底部 5 键栏 y >= 1128 重叠）
    let oob = null;
    for (const list of [lv.prisms, lv.filters, lv.combiners, lv.crystals]) {
      for (const el of list || []) {
        const r = elementRadius(el);
        if (el.x - r < PLAY_BOUNDS.x0 || el.x + r > PLAY_BOUNDS.x1 || el.y - r < PLAY_BOUNDS.y0 || el.y + r > PLAY_BOUNDS.y1) {
          oob = `${el.id}(${el.x},${el.y})`;
        }
      }
    }
    ok(!oob, `第 ${lv.id} 关 ${lv.name} 元件均在安全画板内（不压底栏）${oob ? ' -> ' + oob : ''}`);

    // 3) 按解步骤操作（动关留 12s 等待周期窗）
    for (const st of lv.solution || []) {
      if (st.move) g.beam.place(st.move, st.x, st.y);
      if (st.angle) g.beam.setAngle(st.angle, st.deg);
      if (st.wait) {
        const n = Math.ceil(st.wait / STEP);
        for (let k = 0; k < n; k++) g.update(STEP);
      } else {
        g.update(STEP);
      }
    }
    const t = holdUntilWin(g, hasMovers ? 12 : 6);
    rows.push({ id: lv.id, name: lv.name, mode: 'beam', win: g.phase === 'win', t });
    ok(g.phase === 'win', `第 ${lv.id} 关 ${lv.name} [光学] 解步骤通关（${t.toFixed(2)}s）`);
    if (lv.tutorial) {
      ok(g.beam.tutorial.done === true, `第 ${lv.id} 关 ${lv.name} 教学引导在通关前自然完成`);
    }
    if (lv.alternateSolution) {
      const ga = new Game();
      ga.save.unlocked = i;
      ga.startLevel(i);
      for (const st of lv.alternateSolution) {
        if (st.move) ga.beam.place(st.move, st.x, st.y);
        if (st.angle) ga.beam.setAngle(st.angle, st.deg);
        if (st.wait) {
          for (let k = 0; k < Math.ceil(st.wait / STEP); k++) ga.update(STEP);
        } else ga.update(STEP);
      }
      holdUntilWin(ga, hasMovers ? 12 : 6);
      ok(ga.phase === 'win', `第 ${lv.id} 关 ${lv.name} 副解路线也可通关`);
    }
    if (lv.id === 60) {
      g.next();
      ok(g.phase === 'title', '第 60 关通关后 next() 回到首页');
    }
  } else {
    // classic 1–19
    if (lv.id === 1) {
      ok(!!g.classicTut && g.classicTut.index === 0, '第 1 关初始化互动教学引导第 1 步');
    }
    const goals = g.lights.map((l) => l.goal || l.pos);
    for (let li = 0; li < g.lights.length; li++) dragLightTo(g, li, goals[li].x, goals[li].y);
    if (lv.id === 1) {
      g.update(STEP);
      ok(g.classicTut.index === 1 && !g.classicTut.steps[1].toast, '第 1 关全亮后静默推进至第 2 步（无多余结语）');
    }
    const t = holdUntilWin(g);
    rows.push({ id: lv.id, name: lv.name, mode: 'classic', win: g.phase === 'win', t });
    ok(g.phase === 'win', `第 ${lv.id} 关 ${lv.name} [经典] 真实拖动通关（${t.toFixed(2)}s）`);
  }
}

const won = rows.filter((r) => r.win).length;
console.log(`\n主线 60 关验证：${won}/${LEVELS.length} 关通过`);
console.log(`${fail ? '❌' : '✅'} 通过 ${pass} 项，失败 ${fail} 项`);
process.exit(fail ? 1 : 0);
