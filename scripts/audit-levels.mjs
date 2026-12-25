// 逐关审查：兼容经典（1–19）与光学（20–60）全部 60 关。
//
//   node scripts/audit-levels.mjs            # 打印表格
//   node scripts/audit-levels.mjs --md       # 输出 markdown 表格（写 docs/LEVEL-AUDIT.md）

import { writeFileSync } from 'node:fs';
import { LEVELS } from '../src/levels-live.js';
import { regionForLight, components, shortestDistance, maxHold } from './lib/solve.mjs';

const MD = process.argv.includes('--md');
const STEP = 6;

function mechOf(lv) {
  if (lv.mode === 'beam') {
    const tags = ['光学'];
    if ((lv.lights || []).length > 1) tags.push('双光源');
    if ((lv.lights || []).some((l) => l.rotatable)) tags.push('摇杆');
    if ((lv.prisms || []).some((p) => p.type === 'dispersion')) tags.push('色散');
    else if ((lv.prisms || []).some((p) => p.type === 'splitter')) tags.push('分光');
    if ((lv.filters || []).length) tags.push('滤镜');
    if ((lv.combiners || []).length) tags.push('合光');
    if ((lv.gates || []).length) tags.push('机关');
    if ((lv.movers || []).length) tags.push('动板');
    if (lv.tutorial) tags.push('引导');
    return tags.join('·');
  }
  const tags = [];
  tags.push(lv.lights.length > 1 ? '双光源' : '单光源');
  const hasL = lv.crystals.some((c) => c.side === 'l');
  const hasR = lv.crystals.some((c) => c.side !== 'l');
  tags.push(hasL && hasR ? '双侧' : '单侧');
  if (lv.movers.some((m) => m.pulse)) tags.push('干扰');
  if (lv.movers.some((m) => !m.pulse)) tags.push('移动');
  if (lv.crystals.some((c) => (c.lights || []).length > 1)) tags.push('双照');
  return tags.join('·');
}

function regionOf(lv, i) {
  const region = regionForLight(lv, i, { step: STEP });
  const comps = components(region);
  if (!comps.length) return null;
  const best = comps.slice().sort((a, b) => b.n - a.n)[0];
  if (!best || best.n < 2) return null;
  return {
    region,
    area: best.n * STEP * STEP,
    cx: best.sx / best.n,
    cy: best.sy / best.n,
    count: comps.length,
  };
}

const rows = [];
for (const lv of LEVELS) {
  if (lv.mode === 'beam') {
    rows.push({
      id: lv.id,
      name: lv.name,
      mode: 'beam',
      chapter: lv.chapter,
      mech: mechOf(lv),
      area: 0,
      dist: null,
      steps: (lv.solution || []).length,
      window: null,
    });
    continue;
  }
  const r = regionOf(lv, 0);
  const start = lv.lights[0].start;
  let dist = null;
  let win = 0;
  if (r) {
    const d = shortestDistance(lv, 0, start, r.region);
    dist = Number.isFinite(d) ? d : null;
    const positions = lv.lights.map((l) => ({ x: l.goal.x, y: l.goal.y }));
    positions[0] = { x: r.cx, y: r.cy };
    win = Math.max(0, maxHold(lv, positions) || 0);
  }
  rows.push({
    id: lv.id,
    name: lv.name,
    mode: 'classic',
    chapter: lv.chapter,
    mech: mechOf(lv),
    area: r ? Math.round(r.area) : 0,
    dist,
    steps: lv.lights.length,
    window: win,
  });
}

if (!MD) {
  console.log('id  name        mode     chapter   mech');
  for (const r of rows) {
    console.log(
      String(r.id).padStart(2),
      (r.name || '').padEnd(10),
      r.mode.padEnd(8),
      String(r.chapter || '').padEnd(9),
      r.mech
    );
  }
} else {
  const lines = [
    '# 60 关融合改版审查表',
    '',
    '> 来源：`node scripts/audit-levels.mjs --md`（经典 1–19 + 光学 20–60）。',
    '',
    '| # | 关卡 | 类型 | 章节 | 机制 | 关键指标 |',
    '|---|---|---|---|---|---|',
  ];
  for (const r of rows) {
    const metric =
      r.mode === 'beam'
        ? `solution ${r.steps} 步`
        : `解区 ${r.area} · 窗 ${r.window === Infinity ? '∞' : r.window.toFixed(1) + 's'}`;
    lines.push(`| ${r.id} | ${r.name} | ${r.mode} | ${r.chapter} | ${r.mech} | ${metric} |`);
  }
  writeFileSync(new URL('../docs/LEVEL-AUDIT.md', import.meta.url), lines.join('\n') + '\n');
  console.log('写入 docs/LEVEL-AUDIT.md：' + rows.length + ' 行');
}
