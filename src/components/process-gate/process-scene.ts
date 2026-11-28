// A cinematic tour of the Rourkela Steel Plant route, drawn on a 2D canvas:
// raw material yard → blast furnace → torpedo ladle → SMS-2 LD converter →
// continuous caster → slab cutting → plate mill → hot strip mill.
//
// World units: x runs along the route, y runs up from the shop floor, and one unit
// is `u` pixels on screen. Stages sit SPACING apart; the camera dwells on each one,
// then glides to the next while pulling back slightly, like a crane shot.

import { STAGES } from "./stages";

export { STAGES };

const N = STAGES.length;
const SPACING = 3.2;
const DWELL = 4.8;
const TRAVEL = 2.6;
const SEG = DWELL + TRAVEL;
const LOOP = N * SEG;
const FPS = 32;

const BF = SPACING;
const SMS = SPACING * 3;
const TORPEDO_AT_BF = BF + 0.42;
const TORPEDO_AT_SMS = SMS - 1.35;

const C = {
  steel: "#1f2d44",
  steelHi: "#34496b",
  steelDk: "#141d2d",
  shell: "#0e1522",
  interior: "#131d2e",
  rail: "#3a4458",
};

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  kind: "smoke" | "steam" | "spark";
};

type Slab = { x: number; born: number; len: number };

type SpriteKind = "warm" | "hot" | "cool" | "red" | "green" | "smoke" | "steam";

type Options = {
  motion: () => boolean;
  intro: boolean;
  onStage: (index: number) => void;
};

const HEAT: [number, [number, number, number]][] = [
  [0, [48, 34, 36]],
  [0.2, [128, 32, 20]],
  [0.4, [214, 72, 24]],
  [0.6, [255, 142, 40]],
  [0.8, [255, 206, 112]],
  [1, [255, 246, 214]],
];

function heat(k: number, alpha = 1) {
  const v = Math.max(0, Math.min(1, k));
  for (let i = 1; i < HEAT.length; i++) {
    if (v <= HEAT[i][0]) {
      const [a, ca] = HEAT[i - 1];
      const [b, cb] = HEAT[i];
      const f = (v - a) / (b - a);
      const c = ca.map((x, j) => Math.round(x + (cb[j] - x) * f));
      return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
    }
  }
  return `rgba(255,246,214,${alpha})`;
}

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

function sprite(size: number, stops: [number, string][]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([at, color]) => g.addColorStop(at, color));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export class ProcessScene {
  private ctx: CanvasRenderingContext2D;
  private sky = document.createElement("canvas");
  private far = document.createElement("canvas");
  private sprites: Record<SpriteKind, HTMLCanvasElement> = {
    warm: sprite(64, [[0, "rgba(255,220,160,1)"], [0.2, "rgba(255,160,70,0.55)"], [1, "rgba(255,120,30,0)"]]),
    hot: sprite(64, [[0, "rgba(255,255,235,1)"], [0.25, "rgba(255,200,110,0.7)"], [1, "rgba(255,120,30,0)"]]),
    cool: sprite(64, [[0, "rgba(235,244,255,1)"], [0.2, "rgba(170,205,255,0.5)"], [1, "rgba(120,170,255,0)"]]),
    red: sprite(64, [[0, "rgba(255,200,190,1)"], [0.2, "rgba(255,40,30,0.65)"], [1, "rgba(255,0,0,0)"]]),
    green: sprite(64, [[0, "rgba(210,255,220,1)"], [0.2, "rgba(40,220,110,0.6)"], [1, "rgba(0,200,80,0)"]]),
    smoke: sprite(64, [[0, "rgba(118,128,148,0.55)"], [0.6, "rgba(96,106,128,0.22)"], [1, "rgba(80,90,110,0)"]]),
    steam: sprite(64, [[0, "rgba(228,234,244,0.62)"], [0.6, "rgba(204,214,230,0.25)"], [1, "rgba(190,200,220,0)"]]),
  };
  private width = 0;
  private height = 0;
  private dpr = 1;
  private u = 1;
  private horizon = 0;
  private focusX = 0;
  private T = SEG * 0.15;
  private time = 0;
  private last = 0;
  private raf = 0;
  private camX = 0;
  private zoom = 1;
  private fade = 0;
  private stage = -1;
  private intro: number;
  private flash = 0;
  private flashing = false;
  private pointer = 0;
  private pointerTarget = 0;
  private particles: Particle[] = [];
  private slabs: Slab[] = [];
  private lastCut = -1;

  constructor(
    private canvas: HTMLCanvasElement,
    private options: Options,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas unavailable");
    this.ctx = ctx;
    this.intro = options.intro && options.motion() ? 0 : 1;
    if (!options.motion()) this.T = SEG + 1;
    this.raf = requestAnimationFrame(this.tick);
  }

  resize(width: number, height: number, focusRatio: number, stacked: boolean) {
    if (width < 2 || height < 2) return;
    this.width = width;
    this.height = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.horizon = height * (stacked ? 0.4 : 0.74);
    this.u = stacked ? Math.max(90, Math.min(height * 0.17, width * 0.3)) : Math.max(140, Math.min(height * 0.3, 360));
    this.focusX = width * focusRatio;
    this.paintSky();
    this.paintFar();
    this.render();
  }

  jump(index: number) {
    this.T = index * SEG + 0.01;
    this.particles = [];
    this.render();
  }

  setPointer(x: number) {
    this.pointerTarget = Math.max(-1, Math.min(1, x));
  }

  flare() {
    this.flashing = true;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    if (!this.width || !this.options.motion()) return;
    if (now - this.last < 1000 / FPS) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 1 / FPS;
    this.last = now;
    this.time += dt;
    this.T = (this.T + dt) % LOOP;
    this.intro = Math.min(1, this.intro + dt / 2.4);
    if (this.flashing) this.flash = Math.min(1, this.flash + dt / 0.6);
    this.pointer += (this.pointerTarget - this.pointer) * Math.min(1, dt * 3);
    this.step(dt);
    this.render();
  };

  // ---------------------------------------------------------------- camera

  private camera() {
    const T = this.T;
    const i = Math.min(N - 1, Math.floor(T / SEG));
    const local = T - i * SEG;
    let x = i * SPACING;
    let z = 1 + 0.035 * Math.sin((Math.PI * Math.min(local, DWELL)) / DWELL);
    let fade = 0;
    if (local >= DWELL) {
      const k = (local - DWELL) / TRAVEL;
      if (i < N - 1) {
        x = lerp(i * SPACING, (i + 1) * SPACING, ease(k));
        z = 1 - 0.07 * Math.sin(Math.PI * k);
      } else {
        // The loop closes with a dip to black, then the yard again.
        fade = Math.sin(Math.PI * k);
        x = k < 0.5 ? i * SPACING : 0;
        z = 1;
      }
    }
    const introZoom = 1 + 0.18 * (1 - ease(this.intro));
    this.camX = x + this.pointer * 0.08;
    this.zoom = z * introZoom;
    this.fade = fade;
    const shown = local < DWELL + TRAVEL * 0.5 ? i : (i + 1) % N;
    if (shown !== this.stage) {
      this.stage = shown;
      this.options.onStage(shown);
    }
  }

  private world(parallax = 1) {
    const s = this.u * this.zoom;
    const d = this.dpr;
    const tx = this.focusX - this.camX * parallax * s;
    this.ctx.setTransform(d * s, 0, 0, -d * s, d * tx, d * this.horizon);
  }

  private visible(cx: number, reach = 1.8) {
    const half = this.width / (2 * this.u * this.zoom);
    const left = this.camX - (this.focusX / this.width) * 2 * half - reach;
    const right = this.camX + (1 - this.focusX / this.width) * 2 * half + reach;
    return cx > left && cx < right;
  }

  // ---------------------------------------------------------------- backdrop

  private paintSky() {
    const w = this.width;
    const hz = this.horizon;
    this.sky.width = Math.round(w * this.dpr);
    this.sky.height = Math.round(this.height * this.dpr);
    const ctx = this.sky.getContext("2d")!;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, hz);
    g.addColorStop(0, "#050c18");
    g.addColorStop(0.5, "#0f2140");
    g.addColorStop(0.8, "#2a3d63");
    g.addColorStop(0.94, "#7d5662");
    g.addColorStop(1, "#d98b58");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, hz + 1);
    let seed = 11;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    ctx.fillStyle = "rgba(220,230,255,0.8)";
    for (let i = 0; i < 110; i++) {
      const y = rand() * hz * 0.55;
      ctx.globalAlpha = 0.15 + rand() * 0.5 * (1 - y / (hz * 0.55));
      ctx.fillRect(rand() * w, y, rand() < 0.1 ? 1.2 : 0.7, rand() < 0.1 ? 1.2 : 0.7);
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 6; i++) {
      const cy = hz * (0.45 + rand() * 0.4);
      const rx = w * (0.12 + rand() * 0.2);
      const ry = 8 + rand() * 16;
      ctx.save();
      ctx.translate(w * rand(), cy);
      ctx.scale(rx / ry, 1);
      const warm = cy / hz;
      const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
      cloud.addColorStop(0, `rgba(${Math.round(90 + 110 * warm)},${Math.round(90 + 30 * warm)},${Math.round(130 - 20 * warm)},${0.1 + 0.12 * warm})`);
      cloud.addColorStop(1, "rgba(90,90,130,0)");
      ctx.fillStyle = cloud;
      ctx.fillRect(-ry, -ry, ry * 2, ry * 2);
      ctx.restore();
    }
    const ground = ctx.createLinearGradient(0, hz, 0, this.height);
    ground.addColorStop(0, "#151d2c");
    ground.addColorStop(0.06, "#0b111c");
    ground.addColorStop(1, "#04070d");
    ctx.fillStyle = ground;
    ctx.fillRect(0, hz, w, this.height - hz);
  }

  // A tile of distant mills and stacks, repeated behind the route.
  private paintFar() {
    const tile = 7;
    const h = 1.1;
    const s = this.u;
    this.far.width = Math.round(tile * s);
    this.far.height = Math.round(h * s);
    const ctx = this.far.getContext("2d")!;
    ctx.setTransform(s, 0, 0, -s, 0, h * s);
    let seed = 5;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    ctx.fillStyle = "#1c2a42";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= tile; x += 0.05) {
      const p = (x / tile) * Math.PI * 2;
      ctx.lineTo(x, 0.3 + Math.sin(p * 2 + 0.6) * 0.08 + Math.sin(p * 5 + 1.4) * 0.035 + Math.sin(p) * 0.06);
    }
    ctx.lineTo(tile, 0);
    ctx.fill();
    ctx.fillStyle = "#17233a";
    for (let x = 0; x < tile - 0.3; ) {
      const bw = 0.12 + rand() * 0.32;
      const bh = 0.06 + rand() * 0.2;
      ctx.fillRect(x, 0, bw, bh);
      if (rand() < 0.25) ctx.fillRect(x + bw * rand(), 0, 0.028, 0.32 + rand() * 0.35);
      x += bw + rand() * 0.1;
    }
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 40; i++) {
      ctx.globalAlpha = 0.35;
      const x = rand() * tile;
      const y = 0.02 + rand() * 0.16;
      ctx.drawImage(rand() < 0.65 ? this.sprites.warm : this.sprites.cool, x - 0.02, y - 0.02, 0.04, 0.04);
    }
  }

  // ---------------------------------------------------------------- simulation

  private emit(kind: Particle["kind"], x: number, y: number, vx: number, vy: number, size: number, life: number) {
    if (this.particles.length > 260) return;
    this.particles.push({ x, y, vx, vy, age: 0, life, size, kind });
  }

  private step(dt: number) {
    const t = this.time;
    const near = (x: number) => this.visible(x, 0.5);
    const chance = (rate: number) => Math.random() < rate * dt;

    // Chimney and stack smoke.
    for (const [x, y, rate] of [
      [BF + 0.86, 1.78, 3],
      [SMS + 1.42, 1.55, 1.5],
      [SPACING * 6 - 1.15, 0.62, 1.2],
    ] as const) {
      if (near(x) && chance(rate)) this.emit("smoke", x + (Math.random() - 0.5) * 0.03, y, 0.04 + Math.random() * 0.03, 0.09, 0.06, 6);
    }
    // Coke quench tower bursts.
    if (near(1.45) && t % 9 < 1.2 && chance(5)) this.emit("steam", 1.45 + (Math.random() - 0.5) * 0.06, 0.38, 0.03, 0.16 + Math.random() * 0.08, 0.045, 3);

    // Tapping sparks at the blast furnace when the torpedo is under the spout.
    if (near(BF) && this.tapping() && chance(40)) {
      this.emit("spark", BF + 0.1, 0.29, 0.2 + Math.random() * 0.5, 0.2 + Math.random() * 0.6, 0.012, 0.6 + Math.random() * 0.5);
    }

    // Oxygen blow in the converter.
    const bof = this.bofState();
    if (near(SMS) && bof.blow > 0) {
      for (let i = 0; i < 3; i++) {
        if (chance(30 * bof.blow)) {
          const a = Math.PI / 2 + (Math.random() - 0.5) * 1.6;
          const v = 0.6 + Math.random() * 0.9;
          this.emit("spark", bof.mouth.x, bof.mouth.y, Math.cos(a) * v, Math.sin(a) * v, 0.013, 0.5 + Math.random() * 0.6);
        }
      }
      if (chance(6)) this.emit("smoke", SMS + (Math.random() - 0.5) * 0.1, 1.1, 0.02, 0.12, 0.07, 3);
    }

    // Spray-chamber steam along the caster strand.
    const caster = SPACING * 4;
    if (near(caster) && chance(9)) {
      const a = Math.PI + Math.random() * (Math.PI / 2);
      this.emit("steam", caster + 0.08 + Math.cos(a) * 0.4, 0.48 + Math.sin(a) * 0.4, 0.02, 0.1, 0.05, 2.6);
    }

    // Slab cutting: torch sparks and released slabs.
    const cutX = SPACING * 5;
    const cut = this.cutState();
    if (near(cutX) && cut.cutting && chance(45)) {
      this.emit("spark", cut.torch, 0.08, (Math.random() - 0.5) * 0.3, -0.2 - Math.random() * 0.4, 0.01, 0.5);
    }
    const cycle = Math.floor(this.time / 9);
    if (cut.released && cycle !== this.lastCut) {
      this.lastCut = cycle;
      this.slabs.push({ x: cut.cutAt, born: this.time, len: 0.45 });
    }
    this.slabs = this.slabs.filter((s) => s.x + (this.time - s.born) * 0.28 < cutX + 1.05);

    // Plate mill descaling steam as the plate passes the stand.
    const plate = this.plateState();
    const plateX = SPACING * 6;
    if (near(plateX) && plate.inStand && chance(18)) {
      this.emit("steam", plateX + (Math.random() - 0.5) * 0.1, 0.16, (Math.random() - 0.5) * 0.1, 0.16, 0.05, 2);
    }

    // Laminar cooling on the strip mill run-out table.
    const hsm = SPACING * 7;
    if (near(hsm) && chance(16)) {
      this.emit("steam", hsm + 0.15 + Math.random() * 0.6, 0.1, 0.02, 0.14 + Math.random() * 0.05, 0.05, 2.4);
    }

    const wind = 0.035;
    for (const p of this.particles) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "spark") {
        p.vy -= 1.6 * dt;
      } else {
        p.vx += wind * dt;
        p.vy *= 1 - dt * 0.2;
      }
    }
    this.particles = this.particles.filter((p) => p.age < p.life && p.y > -0.05);
  }

  // Torpedo position is tied to the camera timeline so the car rides through the shot.
  private torpedo() {
    const T = this.T;
    const leave = BF / SPACING * SEG + DWELL;
    const arrive = 3 * SEG + 0.6;
    if (T < SEG * 0.7) return { x: lerp(TORPEDO_AT_SMS, TORPEDO_AT_BF, ease(T / (SEG * 0.7))), fill: 0 };
    if (T < leave) return { x: TORPEDO_AT_BF, fill: clamp01((T - SEG * 0.7) / (leave - SEG * 0.7)) };
    if (T < arrive) return { x: lerp(TORPEDO_AT_BF, TORPEDO_AT_SMS, ease((T - leave) / (arrive - leave))), fill: 1 };
    return { x: TORPEDO_AT_SMS, fill: 1 - clamp01((T - arrive) / 6) };
  }

  private tapping() {
    const tp = this.torpedo();
    return tp.x === TORPEDO_AT_BF && tp.fill > 0 && tp.fill < 1;
  }

  private bofState() {
    const k = this.time % 14;
    let angle = 0;
    let charge = 0;
    let lance = 0;
    let blow = 0;
    let tap = 0;
    if (k < 1.2) angle = -1.0 * ease(k / 1.2);
    else if (k < 3.6) {
      angle = -1.0;
      charge = Math.sin(Math.PI * clamp01((k - 1.2) / 2.4));
    } else if (k < 4.6) angle = -1.0 * (1 - ease((k - 3.6) / 1));
    else if (k < 5.4) lance = ease((k - 4.6) / 0.8);
    else if (k < 9.4) {
      lance = 1;
      blow = Math.min(1, (k - 5.4) * 2, (9.4 - k) * 2);
    } else if (k < 10) lance = 1 - ease((k - 9.4) / 0.6);
    else if (k < 11.2) angle = 1.65 * ease((k - 10) / 1.2);
    else if (k < 13) {
      angle = 1.65;
      tap = Math.sin(Math.PI * clamp01((k - 11.2) / 1.8));
    } else angle = 1.65 * (1 - ease(k - 13));
    const pivot = { x: SMS, y: 0.62 };
    const rot = (lx: number, ly: number) => ({
      x: pivot.x + lx * Math.cos(angle) + ly * Math.sin(angle),
      y: pivot.y - lx * Math.sin(angle) + ly * Math.cos(angle),
    });
    return { angle, charge, lance, blow, tap, pivot, mouth: rot(0, 0.3), taphole: rot(0.13, 0.2), rot };
  }

  private cutState() {
    const c = SPACING * 5;
    const p = this.time % 9;
    const v = 0.05;
    const start = c - 0.3;
    if (p < 8) return { torch: start + v * p, end: start + v * p + 0.45, cutting: p > 0.6, released: false, cutAt: start + v * 8 };
    const back = 1 - ease(p - 8);
    return { torch: start + v * 8 * back, end: start + v * 8 + v * (p - 8), cutting: false, released: true, cutAt: start + v * 8 };
  }

  private plateState() {
    const c = SPACING * 6;
    const k = this.time % 15;
    const passes = 5;
    const passTime = 1.9;
    if (k < 2.2) {
      const len = 0.38;
      return { x: lerp(c - 0.95, c - 0.08 - len / 2, ease(k / 2.2)), len, thick: 0.05, heat: 0.86, inStand: false, roll: 0 };
    }
    const p = (k - 2.2) / passTime;
    if (p < passes) {
      const i = Math.floor(p);
      const f = ease(p - i);
      const len = 0.38 * Math.pow(1.3, i + f);
      const thick = Math.max(0.014, 0.05 / Math.pow(1.3, i + f));
      const from = c - 0.08 - (0.38 * Math.pow(1.3, i)) / 2;
      const to = c + 0.08 + len / 2;
      const forward = i % 2 === 0;
      const x = forward ? lerp(from, to, f) : lerp(c + 0.08 + len / 2, c - 0.08 - len / 2, f);
      return { x, len, thick, heat: 0.84 - i * 0.06, inStand: Math.abs(x - c) < len / 2, roll: forward ? 1 : -1 };
    }
    const len = 0.38 * Math.pow(1.3, passes);
    const out = clamp01((k - 2.2 - passes * passTime) / 2.6);
    const exitFrom = passes % 2 === 0 ? c - 0.08 - len / 2 : c + 0.08 + len / 2;
    return { x: lerp(exitFrom, c + 1.9, ease(out)), len, thick: 0.014, heat: 0.52 - out * 0.15, inStand: false, roll: 0 };
  }

  // ---------------------------------------------------------------- drawing helpers

  private box(x: number, y: number, w: number, h: number, fill: string, hi = false) {
    const ctx = this.ctx;
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    if (hi) {
      ctx.fillStyle = C.steelHi;
      ctx.fillRect(x, y + h - 0.008, w, 0.008);
    }
  }

  private poly(points: number[], fill: string) {
    const ctx = this.ctx;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fill();
  }

  private line(x0: number, y0: number, x1: number, y1: number, width: number, color: string) {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  private glow(x: number, y: number, r: number, alpha: number, kind: SpriteKind = "warm") {
    if (alpha <= 0.01) return;
    const ctx = this.ctx;
    const op = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(this.sprites[kind], x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = op;
  }

  // A molten stream: a glowing core that flickers as it falls.
  private stream(x0: number, y0: number, x1: number, y1: number, width: number, k: number, bend = 0) {
    if (width <= 0.001) return;
    const ctx = this.ctx;
    const t = this.time;
    ctx.lineCap = "round";
    ctx.strokeStyle = heat(0.85, 0.9);
    ctx.lineWidth = width * (1 + 0.15 * Math.sin(t * 23));
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(lerp(x0, x1, 0.5) + bend, lerp(y0, y1, 0.5), x1, y1);
    ctx.stroke();
    ctx.strokeStyle = heat(1, 0.9);
    ctx.lineWidth = width * 0.4;
    ctx.stroke();
    ctx.lineCap = "butt";
    this.glow(x1, y1, 0.12 * k + 0.05, 0.6 * k, "hot");
    this.glow(lerp(x0, x1, 0.5), lerp(y0, y1, 0.5), 0.1, 0.35 * k);
  }

  private shop(x0: number, x1: number, h: number) {
    const ctx = this.ctx;
    const inside = ctx.createLinearGradient(0, 0, 0, h);
    inside.addColorStop(0, "#2a2630");
    inside.addColorStop(0.35, C.interior);
    inside.addColorStop(1, "#0f1828");
    ctx.fillStyle = inside;
    ctx.fillRect(x0, 0, x1 - x0, h);
    // Clerestory windows high on the back wall.
    ctx.fillStyle = "rgba(120,150,200,0.16)";
    for (let x = x0 + 0.06; x < x1 - 0.1; x += 0.175) ctx.fillRect(x, h - 0.26, 0.11, 0.1);
    for (let x = x0; x <= x1 + 0.001; x += 0.35) this.box(x - 0.018, 0, 0.036, h, C.steelDk);
    this.box(x0 - 0.04, h, x1 - x0 + 0.08, 0.05, C.steel, true);
    this.poly([x0 + (x1 - x0) * 0.3, h + 0.05, x0 + (x1 - x0) * 0.35, h + 0.12, x0 + (x1 - x0) * 0.65, h + 0.12, x0 + (x1 - x0) * 0.7, h + 0.05], C.steel);
    ctx.strokeStyle = C.steelDk;
    ctx.lineWidth = 0.008;
    ctx.beginPath();
    for (let x = x0; x < x1; x += 0.12) {
      ctx.moveTo(x, h - 0.08);
      ctx.lineTo(x + 0.06, h);
      ctx.lineTo(x + 0.12, h - 0.08);
    }
    ctx.stroke();
    this.box(x0, h - 0.1, x1 - x0, 0.012, C.steelDk);
  }

  private wheel(x: number, y: number, r: number, spin: number, color = C.rail) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    // A bright rim and one rotating marker read as a turning roll.
    ctx.strokeStyle = "rgba(160,180,210,0.35)";
    ctx.lineWidth = r * 0.12;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.9, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.fillStyle = C.steelDk;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(200,215,235,0.55)";
    ctx.beginPath();
    ctx.arc(x + Math.cos(spin) * r * 0.65, y + Math.sin(spin) * r * 0.65, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  private beacon(x: number, y: number, phase: number) {
    const blink = Math.max(0, Math.sin(this.time * 2.2 + phase));
    this.glow(x, y, 0.035, blink, "red");
  }

  private lamp(x: number, y: number, kind: "warm" | "cool" = "warm") {
    this.glow(x, y, 0.03, 0.9, kind);
  }

  // ---------------------------------------------------------------- stages

  private yard(c: number) {
    const t = this.time;
    this.box(c + 0.75, 0, 0.62, 0.17, C.steelDk, true);
    for (let i = 0; i < 8; i++) this.box(c + 0.79 + i * 0.075, 0.17, 0.018, 0.05, C.steelDk);
    this.box(c + 1.4, 0, 0.1, 0.34, C.steel, true);
    if (t % 11 < 2) this.glow(c + 0.95 + ((t % 11) / 2) * 0.3, 0.08, 0.14, 0.7);

    const pile = (x0: number, x1: number, h: number, col: string, hi: string) => {
      const m = (x0 + x1) / 2;
      this.poly([x0, 0, m - (x1 - x0) * 0.1, h, m + (x1 - x0) * 0.1, h, x1, 0], col);
      this.poly([x0, 0, m - (x1 - x0) * 0.1, h, m - (x1 - x0) * 0.02, h, m - (x1 - x0) * 0.05, 0], hi);
    };
    pile(c - 1.5, c - 0.6, 0.32, "#4f271e", "#6e3a2a");
    pile(c - 0.85, c - 0.05, 0.28, "#0e1014", "#22252d");
    pile(c - 0.15, c + 0.45, 0.22, "#53565c", "#72767e");

    // Stacker-reclaimer slewing over the ore bed.
    const px = c - 0.6;
    const py = 0.42;
    this.box(px - 0.13, 0, 0.26, 0.07, C.steel, true);
    this.poly([px - 0.08, 0.07, px - 0.03, py, px + 0.03, py, px + 0.08, 0.07], C.steel);
    const a = 0.32 + 0.16 * Math.sin(t * 0.3);
    const ex = px - Math.cos(a) * 0.82;
    const ey = py - Math.sin(a) * 0.5;
    this.line(px + 0.3, py + 0.06, ex, ey, 0.026, C.steelHi);
    this.box(px + 0.24, py - 0.02, 0.1, 0.09, C.steel);
    const wheelSpin = t * 2;
    this.wheel(ex, ey, 0.07, wheelSpin, C.steelHi);
    this.wheel(ex, ey, 0.07, wheelSpin + Math.PI / 2, C.steelHi);
    this.lamp(px, py + 0.03, "cool");

    // Conveyor gallery climbing to the furnace top, carrying the burden.
    const x0 = c + 0.5;
    const y0 = 0.12;
    const x1 = BF - 0.08;
    const y1 = 1.03;
    this.box(x0 - 0.06, 0, 0.14, 0.2, C.steel, true);
    for (let k = 0.1; k < 0.97; k += 0.12) {
      const x = lerp(x0, x1, k);
      this.box(x - 0.008, 0, 0.016, lerp(y0, y1, k), C.steelDk);
    }
    this.line(x0, y0, x1, y1, 0.04, C.steel);
    this.line(x0, y0 + 0.022, x1, y1 + 0.022, 0.006, C.steelHi);
    const ctx = this.ctx;
    for (let i = 0; i < 46; i++) {
      const k = (i / 46 + t * 0.035) % 1;
      ctx.fillStyle = i % 3 === 0 ? "#2a2c33" : i % 3 === 1 ? "#7b4430" : "#8a8d94";
      ctx.fillRect(lerp(x0, x1, k) - 0.012, lerp(y0, y1, k) + 0.02, 0.024, 0.014);
    }
  }

  private blastFurnace(c: number) {
    const t = this.time;
    const tp = this.torpedo();
    const tapping = this.tapping();
    const k = 0.75 + 0.1 * Math.sin(t * 1.3) + this.flash * 2;

    this.glow(c + 0.1, 0.2, 0.9, 0.45 * k);

    // Dust catcher and downcomer.
    this.box(c - 0.62, 0.32, 0.13, 0.26, C.steel, true);
    this.poly([c - 0.62, 0.32, c - 0.49, 0.32, c - 0.555, 0.2], C.steel);
    this.line(c - 0.555, 0.2, c - 0.555, 0, 0.014, C.steelDk);
    const ctx = this.ctx;
    ctx.strokeStyle = C.steel;
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.moveTo(c - 0.03, 1.06);
    ctx.quadraticCurveTo(c - 0.3, 1.2, c - 0.555, 0.58);
    ctx.stroke();

    // Stoves and hot blast main.
    for (let i = 0; i < 3; i++) {
      const x = c + 0.38 + i * 0.12;
      this.box(x - 0.05, 0, 0.1, 0.72, C.steel);
      this.box(x - 0.05, 0, 0.018, 0.72, C.steelHi);
      ctx.fillStyle = C.steel;
      ctx.beginPath();
      ctx.ellipse(x, 0.72, 0.05, 0.06, 0, 0, Math.PI);
      ctx.fill();
      this.lamp(x, 0.36);
    }
    this.box(c + 0.14, 0.43, 0.56, 0.032, C.steelHi);

    // Chimney.
    const sx = c + 0.86;
    this.poly([sx - 0.065, 0, sx - 0.042, 1.78, sx + 0.042, 1.78, sx + 0.065, 0], C.steel);
    this.poly([sx - 0.065, 0, sx - 0.042, 1.78, sx - 0.028, 1.78, sx - 0.045, 0], C.steelHi);
    for (let i = 0; i < 4; i++) this.box(sx - 0.044, 1.78 - 0.07 * (i + 1), 0.088, 0.07, i % 2 ? "#3a4559" : "#6a242a");
    this.beacon(sx, 1.8, 0);
    this.beacon(sx, 1.1, 1.4);

    // Cast house deck.
    this.box(c - 0.45, 0, 0.03, 0.25, C.steelDk);
    this.box(c + 0.52, 0, 0.03, 0.25, C.steelDk);
    this.box(c - 0.48, 0.24, 1.04, 0.035, C.steel, true);

    // Furnace shell, bustle main, tuyeres.
    this.poly(
      [c - 0.13, 0.275, c - 0.16, 0.46, c - 0.1, 0.8, c - 0.065, 0.94, c + 0.065, 0.94, c + 0.1, 0.8, c + 0.16, 0.46, c + 0.13, 0.275],
      C.steel,
    );
    this.poly([c - 0.13, 0.275, c - 0.16, 0.46, c - 0.1, 0.8, c - 0.065, 0.94, c - 0.035, 0.94, c - 0.06, 0.8, c - 0.1, 0.46, c - 0.08, 0.275], C.steelHi);
    this.box(c - 0.2, 0.43, 0.4, 0.03, C.steelDk);
    for (let i = 0; i < 7; i++) {
      const x = c - 0.13 + i * 0.043;
      this.glow(x, 0.37, 0.028, 0.65 + 0.3 * Math.sin(t * 5 + i * 1.7), "hot");
    }
    this.box(c - 0.075, 0.94, 0.15, 0.08, C.steel, true);
    this.box(c - 0.06, 1.02, 0.014, 0.2, C.steelDk);
    this.box(c + 0.046, 1.02, 0.014, 0.2, C.steelDk);
    this.box(c - 0.08, 1.2, 0.16, 0.024, C.steel, true);
    this.beacon(c, 1.24, 2.1);

    // Runner on the cast house floor, and the spout into the torpedo below.
    const flowing = tapping ? 1 : 0.25;
    ctx.strokeStyle = heat(0.82, 0.9 * flowing);
    ctx.lineWidth = 0.016;
    ctx.beginPath();
    ctx.moveTo(c + 0.11, 0.285);
    ctx.lineTo(c + 0.42, 0.285);
    ctx.stroke();
    if (flowing > 0.5) {
      for (let i = 0; i < 6; i++) {
        const f = (i / 6 + t * 0.9) % 1;
        this.glow(lerp(c + 0.11, c + 0.42, f), 0.285, 0.02, 0.8, "hot");
      }
    }
    this.glow(c + 0.12, 0.29, 0.1, 0.6 * flowing + 0.2, "hot");
    if (tapping && Math.abs(tp.x - TORPEDO_AT_BF) < 0.01) this.stream(c + 0.42, 0.26, c + 0.42, 0.13, 0.022, 1);
    this.lamp(c - 0.3, 0.2, "cool");
    this.lamp(c + 0.3, 0.2);
  }

  private track(x0: number, x1: number) {
    this.box(x0, 0, x1 - x0, 0.012, C.rail);
    const ctx = this.ctx;
    ctx.fillStyle = C.steelDk;
    for (let x = Math.ceil(x0 / 0.06) * 0.06; x < x1; x += 0.06) ctx.fillRect(x, -0.012, 0.025, 0.012);
  }

  private torpedoCar() {
    const { x, fill } = this.torpedo();
    if (!this.visible(x, 1)) return;
    const moving = x !== TORPEDO_AT_BF && x !== TORPEDO_AT_SMS;
    const spin = x * 18;
    const ctx = this.ctx;
    // Bogies.
    for (const dx of [-0.2, 0.2]) {
      this.box(x + dx - 0.07, 0.025, 0.14, 0.03, C.steelDk);
      this.wheel(x + dx - 0.04, 0.03, 0.022, spin);
      this.wheel(x + dx + 0.04, 0.03, 0.022, spin);
    }
    // The torpedo vessel: a long cylinder with tapered, rounded ends.
    ctx.fillStyle = "#3a404c";
    ctx.beginPath();
    ctx.moveTo(x - 0.15, 0.165);
    ctx.lineTo(x + 0.15, 0.165);
    ctx.quadraticCurveTo(x + 0.31, 0.155, x + 0.33, 0.11);
    ctx.quadraticCurveTo(x + 0.31, 0.065, x + 0.15, 0.055);
    ctx.lineTo(x - 0.15, 0.055);
    ctx.quadraticCurveTo(x - 0.31, 0.065, x - 0.33, 0.11);
    ctx.quadraticCurveTo(x - 0.31, 0.155, x - 0.15, 0.165);
    ctx.fill();
    this.box(x - 0.15, 0.135, 0.3, 0.018, "#566074");
    for (const dx of [-0.17, 0.17]) this.box(x + dx - 0.008, 0.055, 0.016, 0.11, "#2a2f39");
    this.box(x - 0.05, 0.165, 0.1, 0.022, "#2a2f39");
    this.glow(x, 0.18, 0.1, 0.25 + fill * 0.75, "hot");
    if (fill > 0.05) this.glow(x, 0.11, 0.35, 0.18 * fill);
    // Locomotive on the SMS side.
    const lx = x + 0.48;
    this.box(lx - 0.13, 0.03, 0.26, 0.09, "#2d3b55", true);
    this.box(lx + 0.02, 0.12, 0.1, 0.06, "#2d3b55", true);
    this.wheel(lx - 0.07, 0.03, 0.024, spin);
    this.wheel(lx + 0.07, 0.03, 0.024, spin);
    this.glow(lx + 0.14, 0.08, moving ? 0.07 : 0.04, 0.9, "cool");
    this.glow(lx + 0.06, 0.16, 0.02, 0.7);
  }

  private transport(c: number) {
    const ctx = this.ctx;
    // Overhead gas main bridging the yard.
    for (const x of [c - 1.2, c - 0.4, c + 0.4, c + 1.2]) {
      this.box(x - 0.015, 0, 0.03, 0.62, C.steelDk);
      this.box(x - 0.07, 0.6, 0.14, 0.02, C.steelDk);
    }
    this.box(c - 1.6, 0.63, 3.2, 0.05, C.steel, true);
    this.box(c - 1.6, 0.7, 3.2, 0.025, C.steelDk);
    // Light masts.
    for (const x of [c - 0.9, c + 0.9]) {
      this.box(x - 0.01, 0, 0.02, 0.9, C.steelDk);
      this.lamp(x, 0.9);
      this.glow(x, 0.05, 0.3, 0.12);
    }
    // Signals: green toward the steel shop while a full ladle is coming.
    const { fill } = this.torpedo();
    for (const x of [c - 0.6, c + 0.7]) {
      this.box(x - 0.008, 0, 0.016, 0.24, C.steelDk);
      this.box(x - 0.025, 0.2, 0.05, 0.08, "#0b0f18");
      this.glow(x, 0.25, 0.03, 0.9, fill > 0.5 ? "green" : "red");
    }
    // Small buildings along the line.
    this.box(c - 1.45, 0, 0.35, 0.22, C.steelDk, true);
    this.box(c + 1.1, 0, 0.3, 0.3, C.steelDk, true);
    ctx.globalAlpha = 1;
    this.lamp(c - 1.35, 0.12, "cool");
    this.lamp(c + 1.25, 0.18);
  }

  private converter(c: number) {
    const ctx = this.ctx;
    const t = this.time;
    const s = this.bofState();
    const k = 1 + this.flash * 2;

    this.shop(c - 1.05, c + 1.05, 1.3);
    // Gas-cleaning duct to the flare stack outside.
    this.box(c - 0.15, 1.0, 0.3, 0.08, C.steel, true);
    this.box(c + 0.1, 1.06, 1.25, 0.06, C.steel, true);
    const fx = c + 1.42;
    this.box(fx - 0.03, 0, 0.06, 1.55, C.steel);
    this.box(fx - 0.03, 0, 0.015, 1.55, C.steelHi);
    const flick = 0.8 + 0.2 * Math.sin(t * 13) * Math.sin(t * 7.3);
    this.glow(fx, 1.6, 0.09 * flick, 1, "hot");
    this.glow(fx, 1.62, 0.3, 0.35 * flick);
    this.beacon(fx, 1.2, 0.6);

    // Operating floor and trunnion stands.
    this.box(c - 1.0, 0.36, 0.72, 0.03, C.steel, true);
    this.box(c + 0.28, 0.36, 0.72, 0.03, C.steel, true);
    this.box(c - 0.27, 0, 0.05, 0.64, C.steelDk);
    this.box(c + 0.22, 0, 0.05, 0.64, C.steelDk);

    // Glow from the vessel lights the whole bay.
    this.glow(s.mouth.x, s.mouth.y, 1.1, (0.25 + s.blow * 0.6 + s.tap * 0.3 + s.charge * 0.3) * k);

    // The converter, rotated about its trunnions.
    ctx.save();
    ctx.translate(s.pivot.x, s.pivot.y);
    ctx.rotate(-s.angle);
    ctx.fillStyle = "#3c4352";
    ctx.beginPath();
    ctx.moveTo(-0.17, 0.14);
    ctx.lineTo(-0.17, -0.12);
    ctx.quadraticCurveTo(-0.17, -0.24, 0, -0.24);
    ctx.quadraticCurveTo(0.17, -0.24, 0.17, -0.12);
    ctx.lineTo(0.17, 0.14);
    ctx.lineTo(0.08, 0.3);
    ctx.lineTo(-0.08, 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#566074";
    ctx.fillRect(-0.17, -0.12, 0.04, 0.26);
    ctx.fillStyle = "#2a303c";
    ctx.fillRect(-0.19, -0.02, 0.38, 0.05);
    ctx.fillStyle = heat(0.9 + 0.1 * s.blow);
    ctx.fillRect(-0.075, 0.285, 0.15, 0.02);
    ctx.restore();
    this.glow(s.mouth.x, s.mouth.y + 0.02, 0.1 + s.blow * 0.12, 0.7 + s.blow * 0.3, "hot");

    // Charging: hot-metal ladle on the crane tips into the mouth.
    const lx = c - 0.5;
    const ly = 0.95;
    this.line(lx, ly + 0.12, lx, 1.2, 0.008, C.steelDk);
    this.box(c - 1.0, 1.18, 2.0, 0.04, C.steel, true);
    this.box(lx - 0.08, 1.12, 0.16, 0.06, C.steelDk);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(-s.charge * 0.9);
    this.poly([-0.11, 0.1, -0.08, -0.08, 0.08, -0.08, 0.11, 0.1], "#474e5d");
    ctx.fillStyle = heat(0.85, 0.9);
    ctx.fillRect(-0.1, 0.085, 0.2, 0.015);
    ctx.restore();
    if (s.charge > 0.05) {
      const lip = { x: lx + 0.1 * Math.cos(s.charge * 0.9) + 0.1 * Math.sin(s.charge * 0.9), y: ly + 0.1 * Math.cos(s.charge * 0.9) - 0.1 * Math.sin(s.charge * 0.9) };
      this.stream(lip.x, lip.y, s.mouth.x, s.mouth.y, 0.028 * s.charge, s.charge, 0.05);
    }

    // Oxygen lance and blow.
    const lanceTip = lerp(1.3, s.mouth.y + 0.02, s.lance);
    this.box(c - 0.012, lanceTip, 0.024, 1.4 - lanceTip, "#7d8798");
    if (s.blow > 0) {
      const f = s.blow * (0.8 + 0.2 * Math.sin(t * 31));
      this.glow(s.mouth.x, s.mouth.y + 0.1, 0.22 * f, 0.9 * f, "hot");
      this.glow(s.mouth.x, s.mouth.y + 0.25, 0.3 * f, 0.6 * f);
    }

    // Tapping into the steel ladle on its transfer car.
    const sx = c + 0.5;
    this.track(c - 1.0, c + 1.0);
    this.box(sx - 0.14, 0.02, 0.28, 0.03, C.steelDk);
    this.wheel(sx - 0.09, 0.025, 0.02, 0);
    this.wheel(sx + 0.09, 0.025, 0.02, 0);
    this.poly([sx - 0.12, 0.25, sx - 0.09, 0.05, sx + 0.09, 0.05, sx + 0.12, 0.25], "#474e5d");
    this.box(sx - 0.115, 0.235, 0.23, 0.015, heat(0.4 + s.tap * 0.5));
    if (s.tap > 0.05) this.stream(s.taphole.x, s.taphole.y, sx, 0.25, 0.024 * s.tap, s.tap, 0.12);

    this.lamp(c - 0.8, 1.0, "cool");
    this.lamp(c + 0.8, 1.0, "cool");
    // The torpedo parks at the charging bay on the left.
    this.track(TORPEDO_AT_SMS - 0.6, c - 1.0);
  }

  private caster(c: number) {
    const ctx = this.ctx;
    const t = this.time;
    this.shop(c - 1.1, c + 1.1, 1.35);

    // Crane carrying a ladle across the bay.
    this.box(c - 1.1, 1.2, 2.2, 0.04, C.steel, true);
    const trolley = c - 0.95 + 0.3 * (0.5 - 0.5 * Math.cos((t * Math.PI) / 7));
    this.box(trolley - 0.08, 1.15, 0.16, 0.05, C.steelDk);
    this.line(trolley, 1.15, trolley, 1.02, 0.008, C.steelDk);
    this.poly([trolley - 0.08, 1.02, trolley - 0.06, 0.88, trolley + 0.06, 0.88, trolley + 0.08, 1.02], "#3e4553");

    // Ladle turret, tundish, mould.
    const lx = c - 0.42;
    this.box(lx - 0.03, 0, 0.06, 0.9, C.steel, true);
    this.box(lx - 0.2, 0.88, 0.4, 0.03, C.steelDk);
    this.poly([lx - 0.1, 1.08, lx - 0.08, 0.92, lx + 0.08, 0.92, lx + 0.1, 1.08], "#474e5d");
    this.box(lx - 0.095, 1.065, 0.19, 0.015, heat(0.8));
    this.stream(lx, 0.92, lx, 0.8, 0.014, 0.8);
    const tx = c - 0.3;
    this.poly([tx - 0.2, 0.82, tx - 0.17, 0.72, tx + 0.13, 0.72, tx + 0.16, 0.82], "#474e5d");
    this.box(tx - 0.19, 0.805, 0.34, 0.012, heat(0.85));
    this.stream(tx, 0.72, tx, 0.64, 0.012, 0.8);
    this.box(tx - 0.05, 0.58, 0.1, 0.07, "#2b6aa8");

    // Curved strand, hot at the mould and cooling as it straightens.
    const r = 0.38;
    const cx = tx + r;
    const cy = 0.48;
    const pts: [number, number][] = [[tx, 0.6]];
    for (let i = 0; i <= 24; i++) {
      const a = Math.PI + (i / 24) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    const end = c + 1.6;
    pts.push([end, 0.1]);
    ctx.lineWidth = 0.05;
    for (let i = 1; i < pts.length; i++) {
      ctx.strokeStyle = heat(0.92 - (i / pts.length) * 0.4);
      ctx.beginPath();
      ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
      ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
    }
    // Rollers along the arc, ticking as the strand withdraws.
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI + (i / 12) * (Math.PI / 2);
      for (const off of [-0.05, 0.05]) this.wheel(cx + Math.cos(a) * (r + off), cy + Math.sin(a) * (r + off), 0.016, t * 2 + i);
    }
    for (let i = 0; i < 6; i++) {
      const f = (i / 6 + t * 0.05) % 1;
      const a = Math.PI + f * (Math.PI / 2);
      this.glow(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0.04, 0.5, "hot");
    }
    this.glow(tx, 0.6, 0.22, 0.6);
    this.glow(cx - r * 0.7, cy - r * 0.7, 0.4, 0.35);
    this.lamp(c + 0.7, 1.0, "cool");
  }

  private cutting(c: number) {
    const ctx = this.ctx;
    const s = this.cutState();
    const t = this.time;
    // Roller table.
    for (let x = c - 1.6; x < c + 1.0; x += 0.08) this.wheel(x, 0.06, 0.018, -t * 3 + x * 9);
    this.box(c - 1.6, 0.03, 2.8, 0.015, C.steelDk);

    // Strand arriving from the caster, up to the piece being cut.
    const grad = ctx.createLinearGradient(c - 1.6, 0, s.end, 0);
    grad.addColorStop(0, heat(0.55));
    grad.addColorStop(1, heat(0.48));
    ctx.fillStyle = grad;
    ctx.fillRect(c - 1.6, 0.08, s.end - (c - 1.6), 0.045);
    if (s.cutting) {
      ctx.fillStyle = "rgba(10,10,14,0.85)";
      ctx.fillRect(s.torch - 0.004, 0.08, 0.008, 0.045 * Math.min(1, (t % 9) / 7.4));
    }
    this.glow(c - 0.6, 0.1, 0.6, 0.25);

    // Released slabs run to the pile.
    for (const slab of this.slabs) {
      const x = slab.x + (t - slab.born) * 0.28;
      const cool = clamp01((x - c) / 1.2);
      ctx.fillStyle = heat(0.46 - cool * 0.25);
      ctx.fillRect(x, 0.08, slab.len, 0.045);
      this.glow(x + slab.len / 2, 0.1, 0.18, 0.25 * (1 - cool));
    }
    // Slab yard stack.
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i === 5 ? heat(0.24) : i % 2 ? "#3b3f49" : "#454a55";
      ctx.fillRect(c + 1.1 + (i % 2) * 0.02, i * 0.048, 0.45, 0.044);
    }
    this.box(c + 1.08, 0.28, 0.5, 0.01, C.steelDk);

    // Torch machine riding the strand.
    const m = s.torch;
    this.box(m - 0.12, 0, 0.025, 0.3, C.steel, true);
    this.box(m + 0.095, 0, 0.025, 0.3, C.steel, true);
    this.box(m - 0.14, 0.29, 0.28, 0.05, "#2b6aa8", true);
    this.box(m - 0.01, 0.16, 0.02, 0.13, "#7d8798");
    if (s.cutting) {
      this.glow(m, 0.13, 0.08, 1, "hot");
      this.glow(m, 0.1, 0.25, 0.5);
    }
    this.lamp(c - 1.0, 0.9, "cool");
    this.box(c - 1.01, 0, 0.02, 0.9, C.steelDk);
  }

  private plateMill(c: number) {
    const ctx = this.ctx;
    const t = this.time;
    const p = this.plateState();

    // Reheating furnace.
    const fx = c - 1.3;
    this.box(fx - 0.35, 0, 0.6, 0.44, C.steel, true);
    this.box(fx - 0.35, 0, 0.6, 0.06, C.steelDk);
    this.box(fx - 0.15, 0.44, 0.06, 0.18, C.steel);
    const doorOpen = (t % 15) < 2.2 ? 1 : 0.2;
    this.box(fx + 0.25, 0.06, 0.03, 0.14, heat(0.6 + doorOpen * 0.3));
    this.glow(fx + 0.27, 0.12, 0.3, 0.4 + doorOpen * 0.5);
    for (let i = 0; i < 5; i++) this.glow(fx - 0.28 + i * 0.12, 0.03, 0.03, 0.8, "hot");

    // Roller table.
    for (let x = c - 1.0; x < c + 1.7; x += 0.08) this.wheel(x, 0.06, 0.018, p.roll * t * 4 + x * 9);
    this.box(c - 1.0, 0.03, 2.7, 0.015, C.steelDk);

    // Plate on its passes.
    ctx.fillStyle = heat(p.heat);
    ctx.fillRect(p.x - p.len / 2, 0.08, p.len, p.thick);
    this.glow(p.x, 0.1, 0.25 + p.len * 0.2, 0.45 * p.heat);

    // Four-high reversing stand.
    const spin = p.roll * t * 6;
    this.box(c - 0.12, 0, 0.05, 0.82, C.steel, true);
    this.box(c + 0.07, 0, 0.05, 0.82, C.steel, true);
    this.box(c - 0.14, 0.8, 0.28, 0.08, C.steel, true);
    this.box(c - 0.03, 0.88, 0.06, 0.14, C.steelDk);
    this.wheel(c, 0.28, 0.1, spin, "#4a5263");
    this.wheel(c, 0.08 + p.thick + 0.045, 0.045, -spin, "#6b7486");
    this.wheel(c, 0.035, 0.045, spin, "#6b7486");
    if (p.inStand) this.glow(c, 0.1, 0.18, 0.7, "hot");

    // Cooling bed.
    for (let i = 0; i < 6; i++) this.box(c + 0.95 + i * 0.12, 0, 0.02, 0.06, C.steelDk);
    this.lamp(c + 0.6, 0.95, "cool");
    this.box(c + 0.59, 0, 0.02, 0.95, C.steelDk);
    // Stack of finished plates.
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i === 4 ? "#4a4f5a" : "#3a3f4a";
      ctx.fillRect(c + 1.25, i * 0.022, 0.5, 0.018);
    }
    // Stack beyond the furnace.
    this.poly([c - 1.2, 0, c - 1.18, 0.62, c - 1.12, 0.62, c - 1.1, 0], C.steel);
  }

  private stripMill(c: number) {
    const ctx = this.ctx;
    const t = this.time;
    const k = (t % 12) / 12;

    // Roughing stand.
    const rx = c - 1.3;
    this.box(rx - 0.09, 0, 0.04, 0.6, C.steel, true);
    this.box(rx + 0.05, 0, 0.04, 0.6, C.steel, true);
    this.box(rx - 0.1, 0.58, 0.2, 0.06, C.steel, true);
    this.wheel(rx, 0.22, 0.07, -t * 3, "#4a5263");

    // Strip: thick before the finishing train, thin after it.
    const fin0 = c - 0.7;
    const fin1 = c - 0.7 + 5 * 0.15;
    const coilX = c + 1.15;
    const R = 0.05 + 0.13 * k;
    const coilY = 0.14 + R;
    ctx.fillStyle = heat(0.82);
    ctx.fillRect(c - 1.65, 0.09, fin0 - (c - 1.65), 0.035);
    for (let i = 0; i < 5; i++) {
      const x = fin0 + i * 0.15;
      ctx.fillStyle = heat(0.82 - i * 0.03);
      ctx.fillRect(x, 0.095, 0.15, 0.03 - i * 0.004);
    }
    const run = ctx.createLinearGradient(fin1, 0, coilX, 0);
    run.addColorStop(0, heat(0.66));
    run.addColorStop(1, heat(0.42));
    ctx.fillStyle = run;
    ctx.fillRect(fin1, 0.1, coilX - 0.1 - fin1, 0.01);
    ctx.strokeStyle = heat(0.42);
    ctx.lineWidth = 0.01;
    ctx.beginPath();
    ctx.moveTo(coilX - 0.1, 0.105);
    ctx.lineTo(coilX, coilY - R);
    ctx.stroke();
    // Speed ticks along the strip.
    for (let i = 0; i < 14; i++) {
      const f = (i / 14 + t * 0.5) % 1;
      this.glow(lerp(fin1, coilX - 0.12, f), 0.105, 0.02, 0.55, "hot");
    }

    // Finishing stands.
    for (let i = 0; i < 6; i++) {
      const x = fin0 + i * 0.15 - 0.02;
      this.box(x - 0.035, 0, 0.022, 0.46, C.steel, true);
      this.box(x + 0.035, 0, 0.022, 0.46, C.steel, true);
      this.box(x - 0.04, 0.44, 0.1, 0.04, C.steel, true);
      this.wheel(x + 0.012, 0.15, 0.025, -t * 8, "#6b7486");
      this.glow(x + 0.012, 0.11, 0.08, 0.5, "hot");
    }
    this.glow(c - 0.35, 0.12, 0.7, 0.35);

    // Laminar cooling headers: water curtains on the run-out table.
    this.box(fin1 + 0.1, 0.32, coilX - fin1 - 0.35, 0.025, "#2b6aa8", true);
    ctx.strokeStyle = "rgba(170,210,255,0.5)";
    ctx.lineWidth = 0.004;
    ctx.setLineDash([0.02, 0.025]);
    ctx.lineDashOffset = t * 0.4;
    ctx.beginPath();
    for (let x = fin1 + 0.13; x < coilX - 0.28; x += 0.045) {
      ctx.moveTo(x, 0.32);
      ctx.lineTo(x, 0.11);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Down coiler: the coil grows, spirals, and is ejected to the saddles.
    this.box(coilX - 0.2, 0, 0.4, 0.06, C.steelDk);
    this.wheel(coilX - 0.12, 0.12, 0.022, t * 8, "#6b7486");
    ctx.fillStyle = heat(0.45);
    ctx.beginPath();
    ctx.arc(coilX, coilY, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = heat(0.3, 0.8);
    ctx.lineWidth = 0.004;
    for (let rr = R - 0.012; rr > 0.025; rr -= 0.014) {
      ctx.beginPath();
      ctx.arc(coilX, coilY, rr, -t * 6, -t * 6 + Math.PI * 1.6);
      ctx.stroke();
    }
    ctx.fillStyle = "#1a202b";
    ctx.beginPath();
    ctx.arc(coilX, coilY, 0.022, 0, Math.PI * 2);
    ctx.fill();
    this.glow(coilX, coilY, R * 2.2, 0.35);
    // Finished coils cooling on the saddles.
    for (let i = 0; i < 3; i++) {
      const x = coilX + 0.42 + i * 0.36;
      this.box(x - 0.12, 0, 0.24, 0.03, C.steelDk);
      ctx.fillStyle = i === 0 ? heat(0.3) : "#3d434f";
      ctx.beginPath();
      ctx.arc(x, 0.03 + 0.17, 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.3)";
      for (let rr = 0.15; rr > 0.04; rr -= 0.025) {
        ctx.beginPath();
        ctx.arc(x, 0.2, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#11161f";
      ctx.beginPath();
      ctx.arc(x, 0.2, 0.04, 0, Math.PI * 2);
      ctx.fill();
    }
    this.lamp(c + 0.3, 1.0, "cool");
    this.box(c + 0.29, 0, 0.02, 1.0, C.steelDk);
  }

  // ---------------------------------------------------------------- frame

  private render() {
    if (!this.width) return;
    this.camera();
    const ctx = this.ctx;
    const d = this.dpr;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(this.sky, 0, 0);

    // Distant plant, slow parallax.
    const tileW = this.far.width;
    const offset = -((this.camX * this.u * 0.25) % tileW + tileW) % tileW;
    const fy = this.horizon - this.far.height;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    for (let x = offset; x < this.width; x += tileW) ctx.drawImage(this.far, x, fy);

    // Haze between the far plant and the route.
    const haze = ctx.createLinearGradient(0, this.horizon - this.u * 0.4, 0, this.horizon);
    haze.addColorStop(0, "rgba(130,100,110,0)");
    haze.addColorStop(1, "rgba(150,110,110,0.3)");
    ctx.fillStyle = haze;
    ctx.fillRect(0, this.horizon - this.u * 0.4, this.width, this.u * 0.4);

    // The route.
    this.world();
    const stages = [
      () => this.yard(0),
      () => this.blastFurnace(BF),
      () => this.transport(SPACING * 2),
      () => this.converter(SMS),
      () => this.caster(SPACING * 4),
      () => this.cutting(SPACING * 5),
      () => this.plateMill(SPACING * 6),
      () => this.stripMill(SPACING * 7),
    ];
    if (this.visible(SPACING * 2, 2.6)) this.track(BF - 0.2, SMS - 1.0);
    stages.forEach((draw, i) => {
      if (this.visible(i * SPACING, 2)) draw();
    });
    this.torpedoCar();

    // Particles.
    for (const p of this.particles) {
      if (!this.visible(p.x, 0.3)) continue;
      const k = p.age / p.life;
      if (p.kind === "spark") {
        this.glow(p.x, p.y, p.size * (1.6 - k) * 2, 1 - k, "hot");
      } else {
        const size = p.size * (1 + k * 3.5);
        ctx.globalAlpha = Math.min(1, k * 6) * (1 - k) * (p.kind === "steam" ? 0.85 : 0.7);
        ctx.drawImage(p.kind === "steam" ? this.sprites.steam : this.sprites.smoke, p.x - size, p.y - size, size * 2, size * 2);
        ctx.globalAlpha = 1;
      }
    }

    // Foreground pipe rack sweeping past faster than the route: the depth cue.
    this.world(1.5);
    const span = 2.6;
    const camNear = this.camX * 1.5;
    const first = Math.floor((camNear - 4) / span) * span;
    for (let x = first; x < camNear + 6; x += span) {
      this.box(x - 0.03, -0.45, 0.06, 0.4, "#04070d");
    }
    this.box(camNear - 8, -0.11, 16, 0.035, "#060a12");
    this.box(camNear - 8, -0.17, 16, 0.025, "#060a12");
    this.box(camNear - 8, -0.08, 16, 0.006, "#1b2538");

    ctx.setTransform(d, 0, 0, d, 0, 0);
    // Floor glow and vignette.
    const floor = ctx.createLinearGradient(0, this.horizon, 0, this.height);
    floor.addColorStop(0, `rgba(210,120,70,${0.1 + this.flash * 0.3})`);
    floor.addColorStop(0.3, "rgba(210,120,70,0)");
    ctx.fillStyle = floor;
    ctx.fillRect(0, this.horizon, this.width, this.height - this.horizon);

    const veil = Math.max(this.fade, 0.65 * (1 - ease(this.intro)));
    if (veil > 0.001) {
      ctx.fillStyle = `rgba(3,6,12,${veil})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }
}
