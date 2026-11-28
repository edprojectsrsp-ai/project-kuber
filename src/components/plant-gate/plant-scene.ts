// Dusk skyline of an integrated steel plant, drawn on a 2D canvas.
// World units: x runs left to right across the plant, y runs up from the horizon,
// and one unit equals the height budget of the skyline (`u` pixels on screen).
// Static silhouettes are painted once per resize into two offscreen layers; each
// frame only adds light: furnace glow, lamps, beacons, the gas flare, smoke, sparks.

const WORLD = 5.6;
const FPS = 32;

type Lamp = { x: number; y: number; tone: "warm" | "cool"; on: number; flicker: number; far: boolean };
type Beacon = { x: number; y: number; on: number; phase: number };
type Emitter = { x: number; y: number; steam: boolean; rate: number; acc: number; size: number };
type Glow = { x: number; y: number; r: number; base: number; speed: number; phase: number };
type Puff = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; steam: boolean };
type Spark = { x: number; y: number; vx: number; vy: number; age: number; life: number };

type SceneOptions = { motion: () => boolean; intro: boolean };

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function sprite(size: number, stops: [number, string][]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([at, color]) => gradient.addColorStop(at, color));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export class PlantScene {
  private ctx: CanvasRenderingContext2D;
  private back = document.createElement("canvas");
  private front = document.createElement("canvas");
  private sprites = {
    warm: sprite(64, [[0, "rgba(255,214,150,1)"], [0.18, "rgba(255,170,80,0.55)"], [1, "rgba(255,140,40,0)"]]),
    cool: sprite(64, [[0, "rgba(235,244,255,1)"], [0.18, "rgba(170,205,255,0.5)"], [1, "rgba(120,170,255,0)"]]),
    red: sprite(64, [[0, "rgba(255,190,180,1)"], [0.2, "rgba(255,40,30,0.65)"], [1, "rgba(255,0,0,0)"]]),
    smoke: sprite(64, [[0, "rgba(120,132,152,0.55)"], [0.6, "rgba(96,108,130,0.22)"], [1, "rgba(80,92,112,0)"]]),
    steam: sprite(64, [[0, "rgba(226,232,242,0.6)"], [0.6, "rgba(200,210,226,0.24)"], [1, "rgba(190,200,220,0)"]]),
  };
  private width = 0;
  private height = 0;
  private dpr = 1;
  private u = 1;
  private ox = 0;
  private horizon = 0;
  private lamps: Lamp[] = [];
  private beacons: Beacon[] = [];
  private emitters: Emitter[] = [];
  private glows: Glow[] = [];
  private flareTip = { x: 0, y: 0 };
  private casthouse = { x: 0, y: 0 };
  private puffs: Puff[] = [];
  private sparks: Spark[] = [];
  private nextBurst = 1.5;
  private pointer = 0;
  private pointerTarget = 0;
  private time = 0;
  private last = 0;
  private raf = 0;
  private lightsOn: number;
  private flash = 0;
  private flashing = false;
  private random = seeded(1959);

  constructor(
    private canvas: HTMLCanvasElement,
    private options: SceneOptions,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas unavailable");
    this.ctx = ctx;
    this.lightsOn = options.intro && options.motion() ? 0 : 0.98;
    this.raf = requestAnimationFrame(this.tick);
  }

  resize(width: number, height: number) {
    if (width < 2 || height < 2) return;
    this.width = width;
    this.height = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    const narrow = width < 700;
    this.horizon = height * (narrow ? 0.86 : 0.8);
    this.u = Math.max(120, Math.min(height * (narrow ? 0.3 : 0.36), 420));
    // Phones show the middle of the plant, centred between the furnace and the converter shop.
    const focus = narrow ? 2.6 : WORLD / 2;
    this.ox = width / 2 - focus * this.u;
    this.puffs = [];
    this.sparks = [];
    this.build();
    if (!this.options.motion()) this.draw(0);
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

  private sx(x: number) {
    return this.ox + x * this.u;
  }

  private sy(y: number) {
    return this.horizon - y * this.u;
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    if (!this.width) return;
    const motion = this.options.motion();
    if (!motion) {
      if (this.lightsOn < 0.98) {
        this.lightsOn = 0.98;
        this.draw(0);
      }
      return;
    }
    if (now - this.last < 1000 / FPS) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 1 / FPS;
    this.last = now;
    this.time += dt;
    this.lightsOn = Math.min(0.98, this.lightsOn + dt / 2.6);
    if (this.flashing) this.flash = Math.min(1, this.flash + dt / 0.6);
    this.pointer += (this.pointerTarget - this.pointer) * Math.min(1, dt * 3);
    this.step(dt);
    this.draw(dt);
  };

  // ---------------------------------------------------------------- build

  private build() {
    this.lamps = [];
    this.beacons = [];
    this.emitters = [];
    this.glows = [];
    this.random = seeded(1959);
    const pad = 24;
    for (const layer of [this.back, this.front]) {
      layer.width = Math.round((this.width + pad * 2) * this.dpr);
      layer.height = Math.round(this.height * this.dpr);
    }
    this.paintBack(pad);
    this.paintFront(pad);
  }

  private worldTransform(ctx: CanvasRenderingContext2D, pad: number) {
    ctx.setTransform(this.dpr * this.u, 0, 0, -this.dpr * this.u, this.dpr * (this.ox + pad), this.dpr * this.horizon);
  }

  private paintBack(pad: number) {
    const ctx = this.back.getContext("2d")!;
    const w = this.width + pad * 2;
    const h = this.height;
    const hz = this.horizon;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const sky = ctx.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, "#060d1a");
    sky.addColorStop(0.45, "#102341");
    sky.addColorStop(0.78, "#2c4168");
    sky.addColorStop(0.93, "#8a5c5a");
    sky.addColorStop(1, "#e0945a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, hz + 1);

    const rand = seeded(7);
    ctx.fillStyle = "rgba(220,230,255,0.7)";
    for (let i = 0; i < 90; i++) {
      const x = rand() * w;
      const y = rand() * hz * 0.5;
      const r = rand() < 0.1 ? 1.1 : 0.6;
      ctx.globalAlpha = 0.2 + rand() * 0.5 * (1 - y / (hz * 0.5));
      ctx.fillRect(x, y, r, r);
    }
    ctx.globalAlpha = 1;

    // Long, soft dusk clouds catching the last light from below.
    for (let i = 0; i < 6; i++) {
      const cx = w * (0.1 + rand() * 0.8);
      const cy = hz * (0.5 + rand() * 0.32);
      const rx = w * (0.14 + rand() * 0.18);
      const ry = 10 + rand() * 18;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx / ry, 1);
      const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
      const warm = cy / hz;
      cloud.addColorStop(0, `rgba(${Math.round(90 + 110 * warm)},${Math.round(90 + 30 * warm)},${Math.round(130 - 20 * warm)},${0.1 + 0.12 * warm})`);
      cloud.addColorStop(1, "rgba(90,90,130,0)");
      ctx.fillStyle = cloud;
      ctx.fillRect(-ry, -ry, ry * 2, ry * 2);
      ctx.restore();
    }

    this.worldTransform(ctx, pad);
    const left = -this.ox / this.u - 1;
    const right = (this.width - this.ox) / this.u + 1;

    // The hills that ring Rourkela.
    ctx.fillStyle = "#1b2840";
    ctx.beginPath();
    ctx.moveTo(left, 0);
    for (let x = left; x <= right; x += 0.05) {
      const y = 0.26 + Math.sin(x * 1.3 + 0.4) * 0.09 + Math.sin(x * 3.1 + 1.2) * 0.04 + Math.sin(x * 0.45) * 0.08;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(right, 0);
    ctx.fill();

    // Distant mills and stacks.
    ctx.fillStyle = "#18233a";
    for (let x = left; x < right; ) {
      const bw = 0.1 + rand() * 0.3;
      const bh = 0.05 + rand() * 0.18;
      ctx.fillRect(x, 0, bw, bh);
      if (rand() < 0.22) {
        const sx = x + bw * rand();
        ctx.fillRect(sx, 0, 0.025, 0.3 + rand() * 0.28);
      }
      if (rand() < 0.5) this.lamps.push(this.lamp(x + bw * rand(), bh * rand(), rand() < 0.7 ? "warm" : "cool", true));
      x += bw + rand() * 0.08;
    }

    // River below the horizon.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const water = ctx.createLinearGradient(0, hz, 0, h);
    water.addColorStop(0, "#14213a");
    water.addColorStop(0.15, "#0a1426");
    water.addColorStop(1, "#040810");
    ctx.fillStyle = water;
    ctx.fillRect(0, hz, w, h - hz);
    const sheen = ctx.createLinearGradient(0, hz, 0, hz + (h - hz) * 0.35);
    sheen.addColorStop(0, "rgba(224,148,90,0.16)");
    sheen.addColorStop(1, "rgba(224,148,90,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, hz, w, (h - hz) * 0.35);
    // Ripple lines, denser toward the far bank.
    for (let i = 0; i < 60; i++) {
      const k = rand();
      const y = hz + 2 + Math.pow(k, 1.8) * (h - hz);
      ctx.fillStyle = `rgba(160,180,215,${0.05 + 0.06 * (1 - k)})`;
      ctx.fillRect(rand() * w, y, 20 + rand() * 120 * (0.4 + k), 1);
    }
  }

  private paintFront(pad: number) {
    const ctx = this.front.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.front.width, this.front.height);
    this.worldTransform(ctx, pad);
    ctx.fillStyle = "#0a111d";
    ctx.strokeStyle = "#0a111d";
    ctx.lineCap = "butt";

    const left = -this.ox / this.u - 1;
    const right = (this.width - this.ox) / this.u + 1;
    this.filler(ctx, left, -0.05);
    this.filler(ctx, WORLD + 0.05, right);

    this.cokeOvens(ctx, 0.05);
    this.conveyor(ctx, 0.92, 0.04, 1.34, 0.52);
    this.blastFurnace(ctx, 1.75, 1);
    this.stack(ctx, 2.4, 1.25, 0.1, true);
    this.mill(ctx, 2.52, 0.8);
    this.stack(ctx, 3.18, 0.62, 0.06, false);
    this.converterShop(ctx, 3.32);
    this.gasHolder(ctx, 4.16);
    this.coolingTower(ctx, 4.5);
    this.blastFurnace(ctx, 4.98, 0.78);
    this.stack(ctx, 5.36, 0.95, 0.08, true);
    this.stack(ctx, 5.5, 0.82, 0.07, false);

    // Dusk catches the upper steelwork; the bases sink into shadow. This is what reads as depth.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-atop";
    const top = this.dpr * (this.horizon - this.u * 1.25);
    const rim = ctx.createLinearGradient(0, top, 0, this.dpr * this.horizon);
    rim.addColorStop(0, "rgba(120,140,185,0.34)");
    rim.addColorStop(0.45, "rgba(70,85,120,0.14)");
    rim.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, this.front.width, this.front.height);
    ctx.globalCompositeOperation = "source-over";
  }

  private lamp(x: number, y: number, tone: Lamp["tone"], far = false): Lamp {
    return { x: this.sx(x), y: this.sy(y), tone, on: this.random() * 0.9, flicker: this.random() < 0.12 ? 0.5 : 0, far };
  }

  private addLamp(x: number, y: number, tone: Lamp["tone"] = "warm") {
    this.lamps.push(this.lamp(x, y, tone));
  }

  private addBeacon(x: number, y: number) {
    this.beacons.push({ x: this.sx(x), y: this.sy(y), on: this.random() * 0.6, phase: this.random() * Math.PI * 2 });
  }

  private addEmitter(x: number, y: number, steam: boolean, rate: number, size: number) {
    this.emitters.push({ x: this.sx(x), y: this.sy(y), steam, rate, acc: this.random(), size });
  }

  private addGlow(x: number, y: number, r: number, base: number, speed: number) {
    this.glows.push({ x: this.sx(x), y: this.sy(y), r: r * this.u, base, speed, phase: this.random() * 6 });
  }

  private poly(ctx: CanvasRenderingContext2D, points: number[]) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fill();
  }

  private filler(ctx: CanvasRenderingContext2D, from: number, to: number) {
    for (let x = from; x < to; ) {
      const bw = 0.15 + this.random() * 0.35;
      const bh = 0.06 + this.random() * 0.14;
      ctx.fillRect(x, 0, bw, bh);
      if (this.random() < 0.5) this.addLamp(x + bw * this.random(), bh * 0.5, this.random() < 0.6 ? "warm" : "cool");
      if (this.random() < 0.25) {
        ctx.fillRect(x + bw * 0.6, 0, 0.04, 0.4 + this.random() * 0.3);
      }
      x += bw + this.random() * 0.05;
    }
  }

  private cokeOvens(ctx: CanvasRenderingContext2D, x: number) {
    ctx.fillRect(x, 0, 0.72, 0.16);
    ctx.fillRect(x - 0.02, 0.16, 0.76, 0.025);
    for (let i = 0; i < 9; i++) ctx.fillRect(x + 0.04 + i * 0.08, 0.185, 0.02, 0.04);
    for (let i = 0; i < 10; i++) this.addLamp(x + 0.03 + i * 0.072, 0.09, i % 3 === 0 ? "cool" : "warm");
    this.stack(ctx, x + 0.6, 0.92, 0.085, true);
    // Quench tower: periodic bursts of white steam.
    ctx.fillRect(x + 0.76, 0, 0.12, 0.36);
    ctx.fillRect(x + 0.78, 0.36, 0.08, 0.06);
    this.addEmitter(x + 0.82, 0.43, true, 0.9, 1.3);
    this.addGlow(x + 0.36, 0.06, 0.45, 0.22, 0.4);
  }

  private conveyor(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.lineWidth = 0.008;
    for (let t = 0.12; t < 1; t += 0.16) {
      const x = x0 + (x1 - x0) * t;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, y0 + (y1 - y0) * t);
      ctx.stroke();
    }
    ctx.fillRect(x1 - 0.02, 0, 0.13, y1 + 0.06);
    this.addLamp(x1 + 0.04, y1 - 0.06, "cool");
  }

  private blastFurnace(ctx: CanvasRenderingContext2D, cx: number, s: number) {
    // Cast house at the foot of the furnace.
    this.poly(ctx, [cx - 0.26 * s, 0, cx - 0.26 * s, 0.2 * s, cx, 0.28 * s, cx + 0.26 * s, 0.2 * s, cx + 0.26 * s, 0]);
    // Furnace shell: hearth, bosh, stack, throat.
    this.poly(ctx, [
      cx - 0.09 * s, 0.2 * s,
      cx - 0.11 * s, 0.42 * s,
      cx - 0.07 * s, 0.64 * s,
      cx - 0.045 * s, 0.73 * s,
      cx + 0.045 * s, 0.73 * s,
      cx + 0.07 * s, 0.64 * s,
      cx + 0.11 * s, 0.42 * s,
      cx + 0.09 * s, 0.2 * s,
    ]);
    // Top structure and headframe.
    ctx.fillRect(cx - 0.06 * s, 0.72 * s, 0.12 * s, 0.1 * s);
    ctx.fillRect(cx - 0.05 * s, 0.82 * s, 0.012 * s, 0.17 * s);
    ctx.fillRect(cx + 0.038 * s, 0.82 * s, 0.012 * s, 0.17 * s);
    ctx.fillRect(cx - 0.065 * s, 0.97 * s, 0.13 * s, 0.022 * s);
    // Uptakes and downcomer to the dust catcher.
    ctx.lineWidth = 0.026 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 0.02 * s, 0.86 * s);
    ctx.quadraticCurveTo(cx - 0.18 * s, 1.0 * s, cx - 0.27 * s, 0.6 * s);
    ctx.lineTo(cx - 0.3 * s, 0.5 * s);
    ctx.stroke();
    ctx.fillRect(cx - 0.36 * s, 0.3 * s, 0.11 * s, 0.22 * s);
    this.poly(ctx, [cx - 0.36 * s, 0.3 * s, cx - 0.25 * s, 0.3 * s, cx - 0.3 * s, 0.2 * s]);
    ctx.lineWidth = 0.012 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 0.3 * s, 0.2 * s);
    ctx.lineTo(cx - 0.3 * s, 0);
    ctx.stroke();
    // Skip bridge.
    ctx.lineWidth = 0.022 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 0.48 * s, 0.04 * s);
    ctx.lineTo(cx - 0.03 * s, 0.8 * s);
    ctx.stroke();
    // Hot stoves and hot-blast main.
    for (let i = 0; i < 3; i++) {
      const x = cx + (0.2 + i * 0.1) * s;
      ctx.fillRect(x - 0.04 * s, 0, 0.08 * s, 0.6 * s);
      ctx.beginPath();
      ctx.ellipse(x, 0.6 * s, 0.04 * s, 0.05 * s, 0, 0, Math.PI);
      ctx.fill();
      this.addLamp(x, 0.3 * s, "warm");
    }
    ctx.fillRect(cx + 0.08 * s, 0.36 * s, 0.38 * s, 0.026 * s);

    this.addLamp(cx - 0.1 * s, 0.42 * s);
    this.addLamp(cx + 0.1 * s, 0.42 * s);
    this.addLamp(cx, 0.64 * s, "cool");
    this.addLamp(cx - 0.03 * s, 0.8 * s);
    this.addLamp(cx - 0.18 * s, 0.12 * s);
    this.addLamp(cx + 0.18 * s, 0.12 * s);
    this.addBeacon(cx, 1.0 * s);
    this.addEmitter(cx, 1.0 * s, false, 0.5, 0.8 * s);
    this.addGlow(cx, 0.1 * s, 0.85 * s, 0.75 * s, 0.7);
    if (s === 1) this.casthouse = { x: this.sx(cx - 0.14), y: this.sy(0.2) };
  }

  private stack(ctx: CanvasRenderingContext2D, x: number, h: number, w: number, banded: boolean) {
    this.poly(ctx, [x - w / 2, 0, x - w * 0.34, h, x + w * 0.34, h, x + w / 2, 0]);
    if (banded) {
      // Red-and-white aviation bands, muted by dusk.
      for (let i = 0; i < 4; i++) {
        const y0 = h - 0.05 * (i + 1);
        const half = w / 2 - ((w / 2 - w * 0.34) * y0) / h;
        ctx.fillStyle = i % 2 === 0 ? "#4a1c22" : "#2a3446";
        ctx.fillRect(x - half, y0, half * 2, 0.05);
      }
      ctx.fillStyle = "#0a111d";
      this.addBeacon(x, h * 0.6);
    }
    this.addBeacon(x, h + 0.01);
    this.addEmitter(x, h, false, 0.9, 1);
  }

  private mill(ctx: CanvasRenderingContext2D, x: number, w: number) {
    ctx.fillRect(x, 0, w, 0.2);
    this.poly(ctx, [x, 0.2, x + w / 2, 0.25, x + w, 0.2]);
    ctx.fillRect(x + w * 0.15, 0.23, w * 0.7, 0.035);
    for (let i = 0; i < 12; i++) this.addLamp(x + 0.04 + i * (w - 0.08) / 11, 0.1 + (i % 2) * 0.04, "cool");
  }

  private converterShop(ctx: CanvasRenderingContext2D, x: number) {
    ctx.fillRect(x, 0, 0.62, 0.42);
    ctx.fillRect(x + 0.1, 0.42, 0.42, 0.14);
    ctx.fillRect(x + 0.2, 0.56, 0.22, 0.08);
    ctx.fillRect(x + 0.58, 0, 0.04, 0.5);
    for (let i = 0; i < 6; i++) this.addLamp(x + 0.06 + i * 0.1, 0.32, i % 2 ? "warm" : "cool");
    this.addLamp(x + 0.2, 0.5);
    this.addLamp(x + 0.42, 0.5);
    this.addGlow(x + 0.31, 0.12, 0.7, 0.55, 1.1);
    // Gas flare stack beside the shop.
    const fx = x + 0.74;
    ctx.fillRect(fx - 0.012, 0, 0.024, 0.92);
    ctx.lineWidth = 0.006;
    ctx.beginPath();
    ctx.moveTo(fx - 0.08, 0);
    ctx.lineTo(fx, 0.6);
    ctx.lineTo(fx + 0.08, 0);
    ctx.stroke();
    this.flareTip = { x: this.sx(fx), y: this.sy(0.93) };
    this.addBeacon(fx, 0.7);
  }

  private gasHolder(ctx: CanvasRenderingContext2D, x: number) {
    ctx.fillRect(x - 0.09, 0, 0.18, 0.48);
    ctx.beginPath();
    ctx.ellipse(x, 0.48, 0.09, 0.035, 0, 0, Math.PI);
    ctx.fill();
    this.addBeacon(x, 0.52);
    this.addLamp(x - 0.05, 0.2, "cool");
  }

  private coolingTower(ctx: CanvasRenderingContext2D, x: number) {
    ctx.beginPath();
    ctx.moveTo(x - 0.19, 0);
    ctx.quadraticCurveTo(x - 0.07, 0.24, x - 0.11, 0.46);
    ctx.lineTo(x + 0.11, 0.46);
    ctx.quadraticCurveTo(x + 0.07, 0.24, x + 0.19, 0);
    ctx.closePath();
    ctx.fill();
    this.addEmitter(x, 0.46, true, 2.4, 1.8);
    this.addBeacon(x + 0.1, 0.46);
  }

  // ---------------------------------------------------------------- motion

  private step(dt: number) {
    const u = this.u;
    for (const e of this.emitters) {
      e.acc += dt * e.rate;
      while (e.acc >= 1) {
        e.acc -= 1;
        if (this.puffs.length > 180) continue;
        const size = u * 0.05 * e.size * (0.7 + Math.random() * 0.6);
        this.puffs.push({
          x: e.x + (Math.random() - 0.5) * size * 0.4,
          y: e.y,
          vx: u * (0.03 + Math.random() * 0.03),
          vy: -u * (e.steam ? 0.12 : 0.08) * (0.8 + Math.random() * 0.4),
          age: 0,
          life: e.steam ? 4.5 : 6.5,
          size,
          steam: e.steam,
        });
      }
    }
    for (const p of this.puffs) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy *= 1 - dt * 0.25;
      p.vx += u * 0.012 * dt;
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life);

    this.nextBurst -= dt;
    if (this.nextBurst <= 0 && this.casthouse.x) {
      this.nextBurst = 2.5 + Math.random() * 4;
      for (let i = 0; i < 26; i++) {
        this.sparks.push({
          x: this.casthouse.x + (Math.random() - 0.5) * u * 0.06,
          y: this.casthouse.y,
          vx: (Math.random() - 0.5) * u * 0.5,
          vy: -u * (0.35 + Math.random() * 0.55),
          age: 0,
          life: 0.8 + Math.random() * 0.9,
        });
      }
    }
    for (const s of this.sparks) {
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += u * 0.9 * dt;
    }
    this.sparks = this.sparks.filter((s) => s.age < s.life);
  }

  // A slow dolly: the near plant moves more than the hills, which gives the depth.
  private camera(ctx: CanvasRenderingContext2D, zoom: number, shift: number) {
    const cx = this.width / 2;
    const cy = this.horizon;
    const d = this.dpr;
    ctx.setTransform(d * zoom, 0, 0, d * zoom, d * (cx - cx * zoom + shift * zoom), d * (cy - cy * zoom));
  }

  private draw(dt: number) {
    void dt;
    const ctx = this.ctx;
    const t = this.time;
    const pad = 24;
    const lit = this.lightsOn;
    const p = lit / 0.98;
    const ease = 1 - Math.pow(1 - p, 3);
    const breathe = this.options.motion() ? Math.sin(t * 0.12) * 0.006 : 0;
    const backZoom = 1 + 0.05 * (1 - ease) + breathe * 0.5;
    const frontZoom = 1 + 0.14 * (1 - ease) + breathe + this.flash * 0.08;
    const backShift = -this.pointer * 6;
    const frontShift = -this.pointer * 16;
    const dot = Math.max(1.6, this.u * 0.014);
    const hz = this.horizon;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#050a13";
    ctx.fillRect(0, 0, this.width, this.height);

    this.camera(ctx, backZoom, backShift);
    ctx.drawImage(this.back, -pad, 0, this.back.width / this.dpr, this.height);
    ctx.globalCompositeOperation = "lighter";
    for (const l of this.lamps) {
      if (!l.far || l.on > lit) continue;
      ctx.globalAlpha = 0.45;
      ctx.drawImage(l.tone === "warm" ? this.sprites.warm : this.sprites.cool, l.x - dot * 1.4, l.y - dot * 1.4, dot * 2.8, dot * 2.8);
    }

    this.camera(ctx, frontZoom, frontShift);
    // Furnace glow sits behind the silhouettes.
    const glowScale = Math.min(1, lit * 1.4) * (1 + this.flash * 2.5);
    ctx.globalAlpha = 1;
    for (const g of this.glows) {
      const pulse = g.base * (0.75 + 0.18 * Math.sin(t * g.speed + g.phase) + 0.07 * Math.sin(t * 3.7 + g.phase));
      const gradient = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
      gradient.addColorStop(0, `rgba(255,150,60,${0.55 * pulse * glowScale})`);
      gradient.addColorStop(0.4, `rgba(240,100,40,${0.22 * pulse * glowScale})`);
      gradient.addColorStop(1, "rgba(200,60,20,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
    }

    // Low haze between the hills and the plant separates the two planes.
    ctx.globalCompositeOperation = "source-over";
    const haze = ctx.createLinearGradient(0, hz - this.u * 0.35, 0, hz);
    haze.addColorStop(0, "rgba(120,96,110,0)");
    haze.addColorStop(1, "rgba(150,110,110,0.28)");
    ctx.fillStyle = haze;
    ctx.fillRect(-this.width, hz - this.u * 0.35, this.width * 3, this.u * 0.35);

    ctx.drawImage(this.front, -pad, 0, this.front.width / this.dpr, this.height);

    // Ground haze in front of the plant, warmed by the furnaces.
    const ground = ctx.createLinearGradient(0, hz - this.u * 0.12, 0, hz);
    ground.addColorStop(0, "rgba(200,120,80,0)");
    ground.addColorStop(1, `rgba(200,120,80,${0.14 + 0.1 * glowScale})`);
    ctx.fillStyle = ground;
    ctx.fillRect(-this.width, hz - this.u * 0.12, this.width * 3, this.u * 0.12);

    for (const puff of this.puffs) {
      const k = puff.age / puff.life;
      const size = puff.size * (1 + k * 3.2);
      ctx.globalAlpha = Math.min(1, k * 6) * (1 - k) * (puff.steam ? 0.9 : 0.75);
      ctx.drawImage(puff.steam ? this.sprites.steam : this.sprites.smoke, puff.x - size / 2, puff.y - size / 2, size, size);
    }

    ctx.globalCompositeOperation = "lighter";
    for (const l of this.lamps) {
      if (l.far || l.on > lit) continue;
      const flick = l.flicker && Math.sin(t * 9 + l.x) > 0.92 ? 1 - l.flicker : 1;
      const img = l.tone === "warm" ? this.sprites.warm : this.sprites.cool;
      ctx.globalAlpha = 0.85 * flick;
      ctx.drawImage(img, l.x - dot * 2, l.y - dot * 2, dot * 4, dot * 4);
      // Shimmering reflection in the river.
      const ry = hz + (hz - l.y) * 0.4;
      if (ry < this.height) {
        ctx.globalAlpha = 0.22 * flick;
        const wobble = Math.sin(t * 2 + l.x * 0.05) * dot;
        ctx.drawImage(img, l.x - dot * 1.5 + wobble, ry - dot * 2.5, dot * 3, dot * 5);
      }
    }

    for (const b of this.beacons) {
      if (b.on > lit) continue;
      const blink = this.options.motion() ? Math.max(0, Math.sin(t * 2.2 + b.phase)) : 0.8;
      if (blink < 0.05) continue;
      ctx.globalAlpha = blink;
      ctx.drawImage(this.sprites.red, b.x - dot * 2.6, b.y - dot * 2.6, dot * 5.2, dot * 5.2);
    }

    // Gas flare.
    if (lit > 0.3 && this.flareTip.x) {
      const { x, y } = this.flareTip;
      const flick = 0.8 + 0.2 * Math.sin(t * 13) * Math.sin(t * 7.3);
      const fh = this.u * 0.08 * flick;
      ctx.globalAlpha = 0.9;
      ctx.drawImage(this.sprites.warm, x - fh * 1.2, y - fh * 2, fh * 2.4, fh * 2.4);
      ctx.globalAlpha = 0.7;
      ctx.drawImage(this.sprites.warm, x - fh * 0.4 + Math.sin(t * 5) * fh * 0.1, y - fh * 1.6, fh * 0.8, fh * 1.6);
      ctx.globalAlpha = 0.25;
      ctx.drawImage(this.sprites.warm, x - fh * 4, y - fh * 4.5, fh * 8, fh * 8);
    }

    for (const s of this.sparks) {
      const k = s.age / s.life;
      ctx.globalAlpha = 1 - k;
      const r = dot * (1.6 - k);
      ctx.drawImage(this.sprites.warm, s.x - r, s.y - r, r * 2, r * 2);
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    // First visit: the plant comes on under a lifting dusk veil.
    if (p < 1) {
      ctx.fillStyle = `rgba(4,8,16,${0.6 * (1 - ease)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }
}
