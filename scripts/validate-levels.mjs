// 60 关全量体检：经典 1–19 走几何解区/保持检查，光学 20–60 走 BeamSession 初态/边界/solution 回放。
//
//   node scripts/validate-levels.mjs [步长]

import { LEVELS } from '../src/levels-live.js';
import { HOLD_TIME, BOUNDS } from '../src/config.js';
import { regionForLight, components, shortestDistance, holdCheck } from './lib/solve.mjs';
import { BeamSession, PLAY_BOUNDS } from '../src/beam-game.js';
import { elementRadius } from '../src/optics.js';
import { handlePoint } from '../src/joystick.js';

const STEP = Number(process.argv[2] || 5);
const areaOfBounds = (b) => (b.x1 - b.x0) * (b.y1 - b.y0);
const areaOf = (r) => r.count * r.step * r.step;
let bad = 0;

function replayBeam(lv, steps, dt = 1 / 60) {
  const s = new BeamSession({ levels: [lv], start: 0, embedded: true, theme: 'a' });
  const maxIdle = lv.movers && lv.movers.length ? 12 : 6;
  for (const step of steps) {
    if (step.wait) {
      for (let i = 0; i < Math.ceil(step.wait / dt); i++) s.update(dt);
      continue;
    }
    if (step.move) {
      s.place(step.move, step.x, step.y);
      s.update(dt);
      continue;
    }
    if (step.angle) {
      s.setAngle(step.angle, step.deg);
      s.update(dt);
      continue;
    }
  }
  for (let i = 0; i < Math.ceil(maxIdle / dt); i++) {
    s.update(dt);
    if (s.phase === 'win') break;
  }
  return s;
}

function checkBeamBounds(lv) {
  const errs = [];
  const checkPt = (label, x, y, r = 0) => {
    if (x - r < PLAY_BOUNDS.x0 - 1 || x + r > PLAY_BOUNDS.x1 + 1 || y - r < PLAY_BOUNDS.y0 - 1 || y + r > PLAY_BOUNDS.y1 + 1) {
      errs.push(`${label} 越界 (${x.toFixed(0)},${y.toFixed(0)},r=${r})`);
    }
  };
  for (const p of lv.prisms || []) checkPt(p.id, p.x, p.y, elementRadius(p));
  for (const f of lv.filters || []) checkPt(f.id, f.x, f.y, elementRadius(f));
  for (const m of lv.combiners || []) checkPt(m.id, m.x, m.y, elementRadius(m));
  for (const c of lv.crystals || []) checkPt(c.id, c.x, c.y, c.r || 20);
  for (const l of lv.lights || []) {
    checkPt(l.id, l.x, l.y, 18);
    if (l.rotatable) {
      const hp = handlePoint(l);
      checkPt(`${l.id}.handle`, hp.x, hp.y, 16);
    }
  }
  return errs;
}

let classicCount = 0;
let beamCount = 0;

for (const lv of LEVELS) {
  const notes = [];
  if (lv.mode === 'beam') {
    beamCount++;
    const hasMovers = !!(lv.movers && lv.movers.length);
    const startCheck = new BeamSession({ levels: [lv], start: 0, embedded: true, theme: 'a' });
    const idleSec = hasMovers ? 24 : 4;
    for (let i = 0; i < Math.ceil(idleSec * 60); i++) {
      startCheck.update(1 / 60);
      if (startCheck.phase === 'win') break;
    }
    if (startCheck.phase === 'win') notes.push('❌ 开局即通关');

    for (const e of checkBeamBounds(lv)) notes.push(`❌ ${e}`);

    const run = replayBeam(lv, lv.solution || []);
    if (run.phase !== 'win') notes.push(`❌ solution 未能通关 (hold=${run.hold.toFixed(2)})`);
    if (lv.alternateSolution) {
      const alt = replayBeam(lv, lv.alternateSolution);
      if (alt.phase !== 'win') notes.push('❌ alternateSolution 未能通关');
    }

    console.log(
      `${String(lv.id).padStart(2)}. ${lv.name.padEnd(7, '　')} ` +
        `[光学] 灯${(lv.lights || []).length} 晶${(lv.crystals || []).length} 镜${(lv.prisms || []).length} ` +
        `滤${(lv.filters || []).length} 门${(lv.gates || []).length} 动${(lv.movers || []).length}` +
        `${notes.length ? '\n     ' + notes.join('   ') : ''}`
    );
    if (notes.some((n) => n.startsWith('❌'))) bad++;
    continue;
  }

  classicCount++;
  const hold = holdCheck(lv, lv.lights.map((l) => l.goal), 99).best;
  if (hold < HOLD_TIME) notes.push(`❌ 设计解保持 ${hold.toFixed(1)}s`);

  const startHold = holdCheck(lv, lv.lights.map((l) => l.start), 99).best;
  if (startHold >= HOLD_TIME) notes.push('❌ 开局即通关');

  const B = lv.bounds || BOUNDS;
  const AREA_TOTAL = areaOfBounds(B);
  const regions = [];
  const comps = [];
  for (let i = 0; i < lv.lights.length; i++) {
    const r = regionForLight(lv, i, { step: STEP });
    regions.push(r);
    const c = components(r);
    comps.push(c);
    const a = areaOf(r);
    if (a === 0) notes.push(`❌ 第${i + 1}盏灯无解`);
    else if (a < 1400) notes.push(`⚠️ 第${i + 1}盏灯解区过小 ${(a / 1000).toFixed(1)}k`);
    else if (lv.tier > 1 && a / AREA_TOTAL > 0.62) notes.push(`⚠️ 第${i + 1}盏灯解区过大 ${Math.round((a / AREA_TOTAL) * 100)}%`);
  }

  if (lv.distance) {
    let total = 0;
    let reachable = true;
    lv.lights.forEach((_, i) => {
      const r = regionForLight(lv, i, { step: 4 });
      const d = shortestDistance(lv, i, lv.lights[i].start, r);
      if (!isFinite(d)) reachable = false;
      total += d;
    });
    if (!reachable) notes.push('❌ 距离不可达');
    else {
      const tol = lv.mirrored ? Math.max(4, lv.distance.optimal * 0.01) : 2;
      if (Math.abs(total - lv.distance.optimal) > tol) {
        notes.push(`❌ 最优距离不符：存档 ${lv.distance.optimal} / 复算 ${total.toFixed(1)}`);
      }
    }
    if (!comps.some((c) => c.length >= 2)) notes.push('❌ 多解关只剩一个解区');
  }

  const areas = regions.map((r) => `${(areaOf(r) / 1000).toFixed(1)}k`).join(' ');
  const cc = comps.map((c) => c.length).join(' ');
  console.log(
    `${String(lv.id).padStart(2)}. ${lv.name.padEnd(7, '　')} ` +
      `[经典] 灯${lv.lights.length} 晶${lv.crystals.length}(${lv.crystals.filter((c) => c.side === 'l').length}左) 障${lv.blocks.length} 动${lv.movers.length} ` +
      `| 保持 ${hold === Infinity ? '∞' : hold.toFixed(1) + 's'} ` +
      `| 解区 ${areas}（块 ${cc}）` +
      `${notes.length ? '\n     ' + notes.join('   ') : ''}`
  );
  if (notes.some((n) => n.startsWith('❌'))) bad++;
}

console.log(`\n共 ${LEVELS.length} 关（经典 ${classicCount} + 光学 ${beamCount}），${bad ? bad + ' 关有问题' : '全部通过'}（步长 ${STEP}px）`);
process.exit(bad ? 1 : 0);
