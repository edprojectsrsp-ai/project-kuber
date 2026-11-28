import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  BEAT_ORDER,
  BEAT_SECONDS,
  FLOOR_Y,
  FLOW_SPREAD,
  SILHOUETTE,
  STATIONS,
  VIEW,
  beatFrame,
  flowProgress,
  type BeatId,
  type LayoutId,
  type StationId,
} from "./flow-frame";

export type FlowAnchors = Partial<Record<StationId, HTMLElement | null>>;

type FlowOptions = {
  motion: () => boolean;
  onReady: () => void;
  onBeat: (beat: BeatId) => void;
};

const METAL_RUN = 16;

function canvasTexture(draw: (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => void, w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  draw(ctx, canvas);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export class FlowScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private dead = false;
  private raf = 0;
  private last = performance.now();
  private elapsed = 0;
  private layout: LayoutId = "desk";
  private beat: BeatId = "raw";
  private pointer = new THREE.Vector2();
  private displayedPos = new THREE.Vector3();
  private displayedLook = new THREE.Vector3();
  private desiredPos = new THREE.Vector3();
  private desiredLook = new THREE.Vector3();
  private scratch = new THREE.Vector3();
  private line = new THREE.Group();
  private bead!: THREE.Mesh;
  private smoke!: THREE.BufferGeometry;
  private smokeLife!: Float32Array;
  private sparks!: THREE.BufferGeometry;
  private sparkLife!: Float32Array;
  private anchors: FlowAnchors = {};
  private geos = new Set<THREE.BufferGeometry>();
  private mats = new Set<THREE.Material>();
  private texs = new Set<THREE.Texture>();
  private pmrem: THREE.PMREMGenerator | null = null;
  private envTexture: THREE.Texture | null = null;
  private low: boolean;
  private readySent = false;
  private readonly onVis = () => {
    if (this.dead) return;
    if (document.hidden) {
      cancelAnimationFrame(this.raf);
      return;
    }
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  };

  constructor(
    canvas: HTMLCanvasElement,
    private options: FlowOptions,
  ) {
    const cores = navigator.hardwareConcurrency || 8;
    const save = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    this.low = Boolean(save) || cores <= 4;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.low, alpha: false, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.setClearColor(0x100c09, 1);
    this.camera = new THREE.PerspectiveCamera(VIEW.desk.fov, 1, 0.08, 60);
    this.scene.background = new THREE.Color(0x14110e);
    this.scene.fog = new THREE.Fog(0x14110e, 18, 32);
    this.buildLights();
    this.scene.add(this.line);
    this.buildFloor();
    this.buildRaw();
    this.buildFurnace();
    this.buildSms();
    this.buildSlab();
    this.buildMills();
    this.buildDrift();
    const first = beatFrame(options.motion() ? "raw" : "wide", "desk");
    this.displayedPos.set(...first.pos);
    this.displayedLook.set(...first.look);
    this.camera.position.copy(this.displayedPos);
    this.camera.lookAt(this.displayedLook);
    document.addEventListener("visibilitychange", this.onVis);
    this.raf = requestAnimationFrame(this.loop);
  }

  setAnchors(anchors: FlowAnchors) {
    this.anchors = anchors;
  }

  setPointer(x: number, y: number) {
    this.pointer.set(x, y);
  }

  resize(width: number, height: number) {
    if (width < 2 || height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, this.low || width < 760 ? 1 : 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < 760 ? VIEW.stack.fov : VIEW.desk.fov;
    this.camera.updateProjectionMatrix();
    this.layout = width < 760 ? "stack" : "desk";
    this.line.scale.x = this.layout === "stack" ? FLOW_SPREAD : 1;
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    document.removeEventListener("visibilitychange", this.onVis);
    this.geos.forEach((geo) => geo.dispose());
    this.mats.forEach((mat) => mat.dispose());
    this.texs.forEach((tex) => tex.dispose());
    this.envTexture?.dispose();
    this.pmrem?.dispose();
    this.renderer.dispose();
  }

  private loop = (now: number) => {
    if (this.dead) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const motion = this.options.motion();
    if (motion) this.elapsed += dt;
    this.stepCamera(dt, motion);
    this.stepDrift(dt, motion);
    this.renderer.render(this.scene, this.camera);
    this.writeAnchors();
    if (!this.readySent) {
      this.readySent = true;
      this.options.onReady();
      this.options.onBeat(this.beat);
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private stepCamera(dt: number, motion: boolean) {
    const index = motion ? Math.min(BEAT_ORDER.length - 1, Math.floor(this.elapsed / BEAT_SECONDS)) : BEAT_ORDER.length - 1;
    const beat = BEAT_ORDER[index];
    if (beat !== this.beat) {
      this.beat = beat;
      this.options.onBeat(beat);
    }
    const frame = beatFrame(beat, this.layout);
    this.desiredPos.set(...frame.pos);
    this.desiredLook.set(...frame.look);
    if (beat === "wide") {
      this.desiredPos.x += this.pointer.x * 0.18;
      this.desiredLook.y += this.pointer.y * 0.06;
    }
    const tau = motion ? 0.9 : 1;
    const k = 1 - Math.exp(-dt / tau);
    this.displayedPos.lerp(this.desiredPos, motion ? k : 1);
    this.displayedLook.lerp(this.desiredLook, motion ? k : 1);
    this.camera.position.copy(this.displayedPos);
    this.camera.lookAt(this.displayedLook);
  }

  private stepDrift(dt: number, motion: boolean) {
    const x = flowProgress(motion ? this.elapsed : 4, METAL_RUN);
    this.bead.position.x = x;
    this.bead.position.y = FLOOR_Y + 0.09;
    if (!motion) return;
    const smokePos = this.smoke.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.smokeLife.length; i++) {
      this.smokeLife[i] += dt * (0.12 + (i % 5) * 0.02);
      if (this.smokeLife[i] > 1) this.smokeLife[i] -= 1;
      const t = this.smokeLife[i];
      smokePos.setXYZ(i, STATIONS.furnace.x + Math.sin(i + t * 6) * 0.08, SILHOUETTE.furnace.top + 0.05 + t * 0.9, Math.cos(i * 1.7) * 0.08);
    }
    smokePos.needsUpdate = true;
    const sparkPos = this.sparks.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.sparkLife.length; i++) {
      this.sparkLife[i] += dt * 0.8;
      if (this.sparkLife[i] > 1) this.sparkLife[i] -= 1;
      const t = this.sparkLife[i];
      sparkPos.setXYZ(i, STATIONS.slab.x + 0.15 + t * 0.45, 0.42 + Math.sin(i * 2) * 0.05 * (1 - t), STATIONS.slab.z + (i % 2 === 0 ? 0.12 : -0.12) * t);
    }
    sparkPos.needsUpdate = true;
    this.bead.position.z = 0.02 + Math.sin(this.elapsed * 3) * 0.01;
  }

  private writeAnchors() {
    const width = this.renderer.domElement.clientWidth;
    const height = this.renderer.domElement.clientHeight;
    if (width < 2 || height < 2) return;
    (Object.keys(STATIONS) as StationId[]).forEach((id) => {
      const el = this.anchors[id];
      if (!el) return;
      const station = STATIONS[id];
      const x = station.x * this.line.scale.x;
      this.scratch.set(x, station.labelY, station.z);
      this.scratch.project(this.camera);
      const visible = this.scratch.z > -1 && this.scratch.z < 1;
      const sx = (this.scratch.x * 0.5 + 0.5) * width;
      const sy = (-this.scratch.y * 0.5 + 0.5) * height;
      const onScreen = sx > 8 && sx < width - 8 && sy > height * 0.06 && sy < height * 0.72;
      el.style.opacity = visible && onScreen ? "1" : "0";
      el.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -130%)`;
    });
  }

  private buildLights() {
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTexture = this.pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.38;
    this.scene.add(new THREE.HemisphereLight(0xb7c4d6, 0x2a1c14, 0.55));
    this.scene.add(new THREE.AmbientLight(0xfff2e2, 0.28));
    const sun = new THREE.DirectionalLight(0xd5e2f2, 1.15);
    sun.position.set(-3, 6, 4);
    this.scene.add(sun);
    const furnace = new THREE.PointLight(0xff7a2a, 18, 7, 2);
    furnace.position.set(STATIONS.furnace.x, 0.7, 0.4);
    this.line.add(furnace);
    const caster = new THREE.PointLight(0xffb15a, 10, 5, 2);
    caster.position.set(STATIONS.slab.x, 0.6, 0.6);
    this.line.add(caster);
  }

  private buildFloor() {
    const yard = this.mesh(
      new THREE.PlaneGeometry(11.5, 3.8),
      new THREE.MeshStandardMaterial({ color: 0x2a241e, roughness: 0.92, metalness: 0.04 }),
    );
    // PlaneGeometry faces +z. rotation.x = −π/2 turns that normal to +y, so the yard faces up.
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(0.5, FLOOR_Y, 0);
    this.line.add(yard);
    const rail = this.mesh(
      new THREE.BoxGeometry(7.5, 0.035, 0.07),
      new THREE.MeshStandardMaterial({ color: 0x8a7560, roughness: 0.4, metalness: 0.55 }),
    );
    rail.position.set(0.5, 0.04, 0.02);
    this.line.add(rail);
    this.bead = this.mesh(
      new THREE.SphereGeometry(0.085, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xffb15a, emissive: 0xff6a1a, emissiveIntensity: 2.4, roughness: 0.35 }),
    );
    this.line.add(this.bead);
  }

  private buildRaw() {
    const root = this.place("raw");
    // Tops stay under SILHOUETTE.raw.top. The wagon and piles stay inside half 1.05.
    this.pile(root, -0.28, 0.02, 0.4, 0.82, 0x8a3e22);
    this.pile(root, 0.22, -0.06, 0.32, 0.58, 0x161618);
    this.pile(root, 0.55, 0.14, 0.22, 0.36, 0xddd6c8);
    const bed = this.mesh(
      new THREE.BoxGeometry(0.62, 0.22, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x6e2e24, roughness: 0.55, metalness: 0.25 }),
    );
    bed.position.set(-0.72, 0.24, 0.08);
    root.add(bed);
    const load = this.mesh(
      new THREE.BoxGeometry(0.48, 0.12, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x8a3e22, roughness: 0.9 }),
    );
    load.position.set(-0.72, 0.38, 0.08);
    root.add(load);
    const wheel = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.7, metalness: 0.4 });
    for (const x of [-0.9, -0.54]) {
      const disc = this.mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 12), wheel);
      disc.rotation.z = Math.PI / 2;
      disc.position.set(x, 0.09, 0.08);
      root.add(disc);
    }
  }

  private buildFurnace() {
    const root = this.place("furnace");
    const shell = new THREE.MeshStandardMaterial({ color: 0x3e3832, roughness: 0.7, metalness: 0.4 });
    const hearth = this.mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.36, 20), shell);
    hearth.position.y = 0.18;
    root.add(hearth);
    const shaft = this.mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.4, 20), shell);
    shaft.position.y = 0.52;
    root.add(shaft);
    const glow = this.mesh(
      new THREE.SphereGeometry(0.16, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xff7a32, emissive: 0xff5a12, emissiveIntensity: 1.1, roughness: 0.35 }),
    );
    glow.scale.y = 0.6;
    glow.position.set(0.36, 0.22, 0.16);
    root.add(glow);
    const chimney = this.mesh(
      new THREE.CylinderGeometry(0.09, 0.11, 0.86, 16),
      new THREE.MeshStandardMaterial({ map: this.trackTex(bandTexture()), roughness: 0.5, metalness: 0.2 }),
    );
    chimney.position.y = 1.22;
    root.add(chimney);
    const lip = this.mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.06, 16),
      new THREE.MeshStandardMaterial({ color: 0x2c2926, roughness: 0.5, metalness: 0.45 }),
    );
    // Lip crown is SILHOUETTE.furnace.top so the wide shot keeps the stack under the wordmark.
    lip.position.y = SILHOUETTE.furnace.top - 0.03;
    root.add(lip);
  }

  private buildSms() {
    const root = this.place("sms");
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3834, roughness: 0.65, metalness: 0.45 });
    for (const x of [-0.46, 0.46]) {
      const column = this.mesh(new THREE.BoxGeometry(0.1, 0.92, 0.1), steel);
      column.position.set(x, 0.46, 0);
      root.add(column);
    }
    const roof = this.mesh(
      new THREE.BoxGeometry(1.2, 0.08, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x8c3b2a, roughness: 0.6, metalness: 0.25 }),
    );
    roof.position.y = 0.96;
    root.add(roof);
    const back = this.mesh(new THREE.BoxGeometry(1.05, 0.55, 0.06), steel);
    back.position.set(0, 0.4, -0.28);
    root.add(back);
    const vessel = this.mesh(
      new THREE.SphereGeometry(0.24, 20, 16),
      new THREE.MeshStandardMaterial({ color: 0x6a543c, roughness: 0.38, metalness: 0.7 }),
    );
    vessel.scale.set(1, 1.2, 1);
    vessel.position.set(0, 0.4, 0.06);
    root.add(vessel);
    const melt = this.mesh(
      new THREE.CircleGeometry(0.12, 18),
      new THREE.MeshStandardMaterial({ color: 0xffb15a, emissive: 0xff6a1a, emissiveIntensity: 1.8, roughness: 0.28 }),
    );
    // CircleGeometry faces +z. rotation.x = −π/2 turns the melt up, toward +y.
    melt.rotation.x = -Math.PI / 2;
    melt.position.set(0, 0.66, 0.06);
    root.add(melt);
  }

  private buildSlab() {
    const root = this.place("slab");
    const hot = new THREE.MeshStandardMaterial({ color: 0xff7a3a, emissive: 0xff4d12, emissiveIntensity: 0.85, roughness: 0.4, metalness: 0.2 });
    const left = this.mesh(new THREE.BoxGeometry(0.62, 0.1, 0.38), hot);
    left.position.set(-0.42, 0.18, 0);
    root.add(left);
    const right = this.mesh(new THREE.BoxGeometry(0.62, 0.1, 0.38), hot);
    right.position.set(0.46, 0.18, 0);
    root.add(right);
    const steel = new THREE.MeshStandardMaterial({ color: 0x2c3136, roughness: 0.5, metalness: 0.55 });
    for (const x of [-0.62, 0.62]) {
      const post = this.mesh(new THREE.BoxGeometry(0.06, 0.62, 0.06), steel);
      post.position.set(x, 0.46, 0);
      root.add(post);
    }
    const beam = this.mesh(new THREE.BoxGeometry(1.36, 0.06, 0.08), steel);
    beam.position.y = 0.78;
    root.add(beam);
    const torch = this.mesh(
      new THREE.ConeGeometry(0.04, 0.2, 10),
      new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc14a, emissiveIntensity: 2.2, roughness: 0.3 }),
    );
    // Cone tip is local +y. A half turn about z points the flame down into the cut.
    torch.position.set(0.02, 0.58, 0.02);
    torch.rotation.z = Math.PI;
    root.add(torch);
    const table = this.mesh(
      new THREE.BoxGeometry(1.55, 0.08, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x3a342e, roughness: 0.7, metalness: 0.35 }),
    );
    table.position.y = 0.08;
    root.add(table);
  }

  private buildMills() {
    this.mill(this.place("plate"), 0xc9844a, false);
    const strip = this.place("strip");
    this.mill(strip, 0xc5c0b6, true);
    const coil = this.mesh(
      new THREE.TorusGeometry(0.2, 0.065, 12, 24),
      new THREE.MeshStandardMaterial({ color: 0xb7b1a8, roughness: 0.32, metalness: 0.8 }),
    );
    // Default torus faces +z, so the coil is seen face-on from the camera on +z.
    coil.position.set(0.4, 0.32, -0.02);
    strip.add(coil);
  }

  private mill(root: THREE.Group, plateColor: number, strip: boolean) {
    const stand = this.mesh(
      new THREE.BoxGeometry(strip ? 0.42 : 0.5, 0.78, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x2e3338, roughness: 0.5, metalness: 0.55 }),
    );
    stand.position.y = 0.39;
    root.add(stand);
    const rollMat = new THREE.MeshStandardMaterial({ color: 0xd5dde4, roughness: 0.22, metalness: 0.85 });
    for (const y of [0.4, 0.62]) {
      const roll = this.mesh(new THREE.CylinderGeometry(0.075, 0.075, strip ? 0.55 : 0.72, 16), rollMat);
      // Local +y is the cylinder axis. A quarter turn about z lays that axis along x.
      roll.rotation.z = Math.PI / 2;
      roll.position.set(0, y, 0.16);
      root.add(roll);
    }
    const product = this.mesh(
      new THREE.BoxGeometry(strip ? 0.5 : 0.85, 0.03, strip ? 0.42 : 0.55),
      new THREE.MeshStandardMaterial({
        color: plateColor,
        emissive: strip ? 0x000000 : 0x7a3412,
        emissiveIntensity: strip ? 0 : 0.4,
        roughness: 0.38,
        metalness: 0.5,
      }),
    );
    product.position.set(strip ? -0.05 : 0, 0.5, 0.42);
    root.add(product);
  }

  private pile(root: THREE.Group, x: number, z: number, radius: number, height: number, color: number) {
    const pile = this.mesh(
      new THREE.ConeGeometry(radius, height, 14),
      new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 }),
    );
    // Cone tip is local +y, so the pile points up and its base sits on the floor.
    pile.position.set(x, height / 2, z);
    root.add(pile);
  }

  private place(id: StationId) {
    const group = new THREE.Group();
    const station = STATIONS[id];
    group.position.set(station.x, FLOOR_Y, station.z);
    this.line.add(group);
    return group;
  }

  private buildDrift() {
    const count = this.low ? 18 : 36;
    this.smokeLife = new Float32Array(count);
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) this.smokeLife[i] = i / count;
    this.smoke = this.trackGeo(new THREE.BufferGeometry());
    this.smoke.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const smoke = new THREE.Points(
      this.smoke,
      this.trackMat(
        new THREE.PointsMaterial({
          color: 0xd9d3cc,
          size: 0.16,
          map: this.trackTex(softTexture()),
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          sizeAttenuation: true,
        }),
      ),
    );
    smoke.frustumCulled = false;
    this.line.add(smoke);

    const sparks = this.low ? 12 : 24;
    this.sparkLife = new Float32Array(sparks);
    const sparkPos = new Float32Array(sparks * 3);
    for (let i = 0; i < sparks; i++) this.sparkLife[i] = i / sparks;
    this.sparks = this.trackGeo(new THREE.BufferGeometry());
    this.sparks.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
    const sparkPoints = new THREE.Points(
      this.sparks,
      this.trackMat(
        new THREE.PointsMaterial({
          color: 0xffe0a8,
          size: 0.06,
          map: this.trackTex(softTexture()),
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          sizeAttenuation: true,
        }),
      ),
    );
    sparkPoints.frustumCulled = false;
    this.line.add(sparkPoints);
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material) {
    return new THREE.Mesh(this.trackGeo(geo), this.trackMat(mat));
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T) {
    this.geos.add(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T) {
    this.mats.add(mat);
    return mat;
  }

  private trackTex<T extends THREE.Texture>(tex: T) {
    this.texs.add(tex);
    return tex;
  }
}

function bandTexture() {
  return canvasTexture((ctx, canvas) => {
    const bands = 10;
    for (let i = 0; i < bands; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#c0392b" : "#f4f0e8";
      ctx.fillRect(0, (i * canvas.height) / bands, canvas.width, canvas.height / bands + 1);
    }
  }, 32, 256);
}

function softTexture() {
  return canvasTexture((ctx) => {
    const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, "rgba(255,255,255,1)");
    glow.addColorStop(0.4, "rgba(255,255,255,0.45)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 64, 64);
  }, 64, 64);
}
