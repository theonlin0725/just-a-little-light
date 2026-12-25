// V2 光学 Demo 轻量瞬态动效引擎：粒子池（上限 120）、扩散环、拿起上浮/回弹/错色抖动与短时气泡。
// 纯数据 + 时间推进，不碰 DOM / Canvas API。

export const MAX_PARTICLES = 120;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class BeamFx {
  constructor() {
    this.particles = [];
    this.rings = [];
    this.anim = new Map();
    this.bubble = null;
    this.pressed = null;
    this.winOrigin = null;
    this.winWaveT = 0;
    this.winTheme = 'a';
  }

  reset() {
    this.particles = [];
    this.rings = [];
    this.anim.clear();
    this.bubble = null;
    this.pressed = null;
    this.winOrigin = null;
    this.winWaveT = 0;
  }

  ensureAnim(id) {
    let st = this.anim.get(id);
    if (!st) {
      st = { lift: 0 };
      this.anim.set(id, st);
    }
    return st;
  }

  getAnim(id) {
    return this.anim.get(id) || { lift: 0 };
  }

  press(id, t) {
    if (!id) return;
    this.pressed = { id, startAt: t, until: t + 0.16 };
  }

  pressRatio(id, t) {
    if (!this.pressed || this.pressed.id !== id || t >= this.pressed.until) return 0;
    const dur = Math.max(0.01, this.pressed.until - this.pressed.startAt);
    const u = clamp((t - this.pressed.startAt) / dur, 0, 1);
    return Math.sin(u * Math.PI);
  }

  showBubble(x, y, text, color = '#F4ECE0', dur = 1.5) {
    if (!text) return;
    this.bubble = {
      x: clamp(x, 120, 600),
      y: clamp(y - 54, 224, 1100),
      text,
      color,
      life: dur,
      maxLife: dur,
    };
  }

  pushParticle(p) {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  emitBurst(x, y, count, color, speedMin = 40, speedMax = 150, life = 0.45, size = 3.2) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / Math.max(1, count) + (i % 3) * 0.21;
      const sp = speedMin + ((i * 37) % 100) * 0.01 * (speedMax - speedMin);
      this.pushParticle({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: size + (i % 2) * 1.1,
        color,
        life,
        maxLife: life,
      });
    }
  }

  onSnap(id, x, y, color = 'rgba(143, 245, 223, 0.85)') {
    this.rings.push({
      x,
      y,
      r0: 32,
      r1: 32,
      color,
      lineWidth: 2,
      life: 0.18,
      maxLife: 0.18,
    });
  }

  onCrystalLit(id, x, y, color = 'rgba(255, 228, 150, 0.85)') {
    this.rings.push({
      x,
      y,
      r0: 30,
      r1: 30,
      color,
      lineWidth: 2,
      life: 0.22,
      maxLife: 0.22,
    });
  }

  onGateOpen(gate, doorCenter, color = 'rgba(130, 255, 200, 0.88)') {
    if (gate) {
      this.rings.push({
        x: gate.x,
        y: gate.y,
        r0: 34,
        r1: 34,
        color,
        lineWidth: 2.2,
        life: 0.24,
        maxLife: 0.24,
      });
    }
  }

  onAbsorb(id, x, y, r = 28) {
    // 固定位置柔和同心珊瑚环，180ms 淡出，零震颤零粒子
    this.rings.push({
      x,
      y,
      r0: r + 5,
      r1: r + 5,
      color: 'rgba(255, 118, 102, 0.45)',
      lineWidth: 2,
      life: 0.18,
      maxLife: 0.18,
    });
  }

  onWin(originX, originY, themeId = 'a') {
    this.winOrigin = { x: originX || 360, y: originY || 540 };
    this.winWaveT = 0;
    this.winTheme = themeId;
    this.particles = [];
    this.rings = [];
    this.bubble = null;
  }

  update(dt, dragId, t) {
    const step = Math.max(0, Number(dt) || 0);
    if (this.pressed && t >= this.pressed.until) {
      this.pressed = null;
    }
    if (this.winWaveT > 0) {
      this.winWaveT += step;
    }
    if (this.bubble) {
      this.bubble.life -= step;
      if (this.bubble.life <= 0) this.bubble = null;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= step;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vx *= 0.96;
      p.vy *= 0.96;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= step;
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (const [id, st] of this.anim) {
      const targetLift = dragId === id ? 1 : 0;
      const rate = Math.min(1, step * 16);
      st.lift += (targetLift - st.lift) * rate;
      if (Math.abs(st.lift) < 0.005 && targetLift === 0) st.lift = 0;
      if (st.lift === 0) {
        this.anim.delete(id);
      }
    }
    if (dragId && !this.anim.has(dragId)) {
      this.ensureAnim(dragId).lift = Math.min(1, step * 16);
    }
  }
}
