import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  BEAM,
  FRAMES,
  LAMP,
  PLACEMENTS,
  STACK_SPREAD,
  SURFACE_Y,
  placementX,
  type LayoutId,
  type PortalId,
  type ShotId,
} from "./frame";

export type DawnAnchors = Partial<Record<PortalId, HTMLElement | null>>;

type DawnOptions = {
  motion: () => boolean;
  onReady: () => void;
  onPick: (portal: PortalId) => void;
};

const PORTALS: PortalId[] = ["store", "employee", "admin"];

function smoothstep(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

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

// ConeGeometry's tip is local +y and its wide base is local −y.
// Align +y with the direction from the counter up to the lamp.
function pointConeAtLamp(cone: THREE.Object3D) {
  const tip = new THREE.Vector3(LAMP.x - BEAM.x, LAMP.y - BEAM.y, LAMP.z - BEAM.z).normalize();
  cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip);
  cone.position.set((LAMP.x + BEAM.x) / 2, (LAMP.y + BEAM.y) / 2, (LAMP.z + BEAM.z) / 2);
}

export class StoreDawn {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private dead = false;
  private raf = 0;
  private last = performance.now();
  private intro = 0;
  private shot: ShotId = "wide";
  private layout: LayoutId = "desk";
  private highlight: PortalId | null = null;
  private ray: PortalId | null = null;
  private pointer = new THREE.Vector2();
  private desiredPos = new THREE.Vector3();
  private desiredLook = new THREE.Vector3();
  private frameA = new THREE.Vector3();
  private frameB = new THREE.Vector3();
  private ndc = new THREE.Vector2();
  private displayedPos = new THREE.Vector3();
  private displayedLook = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private anchors: DawnAnchors = {};
  private projectScratch = new THREE.Vector3();
  private groups = new Map<PortalId, THREE.Group>();
  private lift: Record<PortalId, number> = { store: 0, employee: 0, admin: 0 };
  private dust!: THREE.BufferGeometry;
  private dustProgress!: Float32Array;
  private dustSpeed!: Float32Array;
  private spot!: THREE.SpotLight;
  private shade!: THREE.MeshStandardMaterial;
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
    private options: DawnOptions,
  ) {
    const cores = navigator.hardwareConcurrency || 8;
    const save = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    this.low = Boolean(save) || cores <= 4;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.low,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.setClearColor(0x100c09, 1);
    this.camera = new THREE.PerspectiveCamera(33, 1, 0.08, 40);
    this.scene.background = new THREE.Color(0x100c09);
    this.scene.fog = new THREE.FogExp2(0x100c09, 0.055);
    this.buildLights();
    this.buildRoom();
    this.buildProps();
    this.buildDust();
    const intro = FRAMES.desk.intro;
    this.displayedPos.set(...intro.pos);
    this.displayedLook.set(...intro.look);
    this.camera.position.copy(this.displayedPos);
    this.camera.lookAt(this.displayedLook);
    if (!options.motion()) this.intro = 1;
    document.addEventListener("visibilitychange", this.onVis);
    this.raf = requestAnimationFrame(this.loop);
  }

  setShot(shot: ShotId) {
    if (shot !== "wide") this.intro = 1;
    this.shot = shot;
  }

  setHighlight(portal: PortalId | null) {
    this.highlight = portal;
  }

  setAnchors(anchors: DawnAnchors) {
    this.anchors = anchors;
  }

  setPointer(x: number, y: number) {
    this.pointer.set(x, y);
    this.ray = this.hitPortal(x, y);
  }

  pick(x: number, y: number) {
    return this.hitPortal(x, y);
  }

  resize(width: number, height: number) {
    if (width < 2 || height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, this.low || width < 760 ? 1 : 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < 760 ? 54 : 33;
    this.camera.updateProjectionMatrix();
    this.layout = width < 760 ? "stack" : "desk";
    this.layoutGroups();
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
    this.stepCamera(dt, motion, now / 1000);
    this.stepProps(dt);
    if (motion) this.stepDust(dt, now / 1000);
    this.renderer.render(this.scene, this.camera);
    this.writeAnchors();
    if (!this.readySent) {
      this.readySent = true;
      this.options.onReady();
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private stepCamera(dt: number, motion: boolean, time: number) {
    const frames = FRAMES[this.layout];
    if (this.intro < 1 && this.shot === "wide") {
      this.intro = motion ? Math.min(1, this.intro + dt / 1.7) : 1;
      const t = smoothstep(this.intro);
      this.frameA.set(...frames.intro.pos);
      this.frameB.set(...frames.wide.pos);
      this.desiredPos.lerpVectors(this.frameA, this.frameB, t);
      this.desiredPos.y += Math.sin(Math.PI * t) * 0.05;
      this.frameA.set(...frames.intro.look);
      this.frameB.set(...frames.wide.look);
      this.desiredLook.lerpVectors(this.frameA, this.frameB, t);
      this.displayedPos.copy(this.desiredPos);
      this.displayedLook.copy(this.desiredLook);
      this.camera.position.copy(this.displayedPos);
      this.camera.lookAt(this.displayedLook);
      return;
    }

    const frame = frames[this.shot === "wide" ? "wide" : this.shot];
    this.desiredPos.set(...frame.pos);
    this.desiredLook.set(...frame.look);
    if (motion && this.shot === "wide") {
      this.desiredLook.x += Math.sin(time * 0.28) * 0.04;
    }
    const parallax = motion ? (this.shot === "wide" ? 1 : 0.22) : 0;
    this.desiredLook.x += this.pointer.x * 0.07 * parallax;
    this.desiredLook.y += this.pointer.y * 0.035 * parallax;
    const tau = motion ? 0.48 : 0;
    const k = tau === 0 ? 1 : 1 - Math.exp(-dt / tau);
    this.displayedPos.lerp(this.desiredPos, k);
    this.displayedLook.lerp(this.desiredLook, k);
    this.camera.position.copy(this.displayedPos);
    this.camera.lookAt(this.displayedLook);
  }

  private stepProps(dt: number) {
    const active = this.highlight ?? (this.shot === "wide" ? this.ray : this.shot);
    const k = 1 - Math.exp(-dt / 0.16);
    for (const id of PORTALS) {
      const target = active === id ? 1 : 0;
      this.lift[id] += (target - this.lift[id]) * (this.options.motion() ? k : 1);
      const group = this.groups.get(id);
      if (!group) continue;
      const baseY = group.userData.baseY as number;
      const baseScale = group.userData.baseScale as number;
      group.position.y = baseY + this.lift[id] * 0.045;
      const s = baseScale * (1 + this.lift[id] * 0.04);
      group.scale.setScalar(s);
    }
  }

  private stepDust(dt: number, time: number) {
    const attr = this.dust.getAttribute("position") as THREE.BufferAttribute;
    const pos = attr.array as Float32Array;
    for (let i = 0; i < this.dustProgress.length; i++) {
      this.dustProgress[i] += dt * this.dustSpeed[i];
      if (this.dustProgress[i] > 1) this.dustProgress[i] -= 1;
      placeMote(i, this.dustProgress[i], pos);
    }
    attr.needsUpdate = true;
    if (this.shade) this.shade.emissiveIntensity = 0.9 + Math.sin(time * 1.7) * 0.06;
    if (this.spot) this.spot.intensity = 260 * (1 + Math.sin(time * 2.2) * 0.03);
  }

  private writeAnchors() {
    const width = this.renderer.domElement.clientWidth;
    const height = this.renderer.domElement.clientHeight;
    const show = this.shot === "wide" && this.layout === "desk" && this.intro > 0.35;
    for (const id of PORTALS) {
      const el = this.anchors[id];
      if (!el) continue;
      if (!show) {
        el.style.opacity = "0";
        continue;
      }
      const labelY = SURFACE_Y + (id === "employee" ? 0.16 : 0.08);
      this.projectScratch.set(placementX(id, this.layout), labelY, PLACEMENTS[id].z);
      this.projectScratch.project(this.camera);
      if (this.projectScratch.z > 1) {
        el.style.opacity = "0";
        continue;
      }
      const x = (this.projectScratch.x * 0.5 + 0.5) * width;
      const y = (-this.projectScratch.y * 0.5 + 0.5) * height;
      if (y < height * 0.18 || y > height * 0.72) {
        el.style.opacity = "0";
        continue;
      }
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -130%)`;
      el.style.opacity = "1";
    }
  }

  private hitPortal(x: number, y: number) {
    this.ndc.set(x, y);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects([...this.groups.values()], true);
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node) {
        const portal = node.userData.portal as PortalId | undefined;
        if (portal) return portal;
        node = node.parent;
      }
    }
    return null;
  }

  private trackGeo(geo: THREE.BufferGeometry) {
    this.geos.add(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T) {
    this.mats.add(mat);
    return mat;
  }

  private trackTex(tex: THREE.Texture) {
    this.texs.add(tex);
    return tex;
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true) {
    const mesh = new THREE.Mesh(this.trackGeo(geo), mat);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    return mesh;
  }

  private buildLights() {
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTexture = this.pmrem.fromScene(room, 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.42;
    room.dispose();

    this.scene.add(new THREE.HemisphereLight(0xffe2c0, 0x1a100c, 0.55));
    this.scene.add(new THREE.AmbientLight(0x3a2a22, 0.35));
    const cool = new THREE.DirectionalLight(0xc5d2e2, 1.4);
    cool.position.set(-2.4, 2.6, -1.6);
    this.scene.add(cool);

    this.spot = new THREE.SpotLight(0xffb56a, 260, 9, 0.62, 0.82, 2);
    this.spot.position.set(LAMP.x, LAMP.y, LAMP.z);
    this.spot.castShadow = !this.low;
    this.spot.shadow.mapSize.set(this.low ? 512 : 1024, this.low ? 512 : 1024);
    this.spot.shadow.bias = -0.0004;
    this.spot.shadow.normalBias = 0.03;
    this.spot.target.position.set(BEAM.x, BEAM.y, BEAM.z);
    this.scene.add(this.spot);
    this.scene.add(this.spot.target);

    const bulb = new THREE.PointLight(0xffc48a, 6, 3.2, 2);
    bulb.position.set(LAMP.x, LAMP.y - 0.05, LAMP.z);
    this.scene.add(bulb);
  }

  private buildRoom() {
    const wood = this.trackTex(woodTexture());
    wood.wrapS = THREE.RepeatWrapping;
    wood.wrapT = THREE.RepeatWrapping;
    wood.repeat.set(2.4, 1);
    const top = this.trackMat(
      new THREE.MeshStandardMaterial({ map: wood, roughness: 0.62, metalness: 0.05 }),
    );
    const side = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4a301f, roughness: 0.84, metalness: 0.02 }),
    );
    const counter = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.6, 0.09, 1.46)), [
      side, side, top, side, side, side,
    ]);
    counter.position.set(0, 0.695, 0.02);
    counter.receiveShadow = true;
    counter.castShadow = false;
    this.scene.add(counter);

    const fascia = this.mesh(new THREE.BoxGeometry(3.6, 0.58, 0.08), side, false);
    fascia.position.set(0, 0.36, 0.73);
    fascia.receiveShadow = true;
    this.scene.add(fascia);

    const lip = this.mesh(
      new THREE.BoxGeometry(3.6, 0.015, 0.03),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0xc6a15e, metalness: 0.85, roughness: 0.32 })),
      false,
    );
    lip.position.set(0, 0.735, 0.745);
    this.scene.add(lip);

    const wallMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x16100c, roughness: 1 }));
    const wall = this.mesh(new THREE.BoxGeometry(6.2, 3.2, 0.08), wallMat, false);
    wall.position.set(0, 1.45, -1.42);
    this.scene.add(wall);

    const shelfMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.8 }));
    [1.12, 1.52, 1.92].forEach((y) => {
      const shelf = this.mesh(new THREE.BoxGeometry(3.3, 0.035, 0.28), shelfMat, false);
      shelf.position.set(0, y, -1.12);
      shelf.castShadow = true;
      shelf.receiveShadow = true;
      this.scene.add(shelf);
    });

    const stock = [
      { x: -1.15, y: 1.2, z: -1.12, w: 0.22, h: 0.1, d: 0.16, color: 0xcbb89a },
      { x: -0.7, y: 1.24, z: -1.1, w: 0.16, h: 0.16, d: 0.14, color: 0x6e4a32 },
      { x: 0.85, y: 1.58, z: -1.12, w: 0.28, h: 0.08, d: 0.18, color: 0xd9c7a4 },
      { x: 1.15, y: 1.66, z: -1.1, w: 0.12, h: 0.2, d: 0.12, color: 0x3d4a44 },
      { x: -0.95, y: 1.98, z: -1.12, w: 0.2, h: 0.07, d: 0.14, color: 0x8d6848 },
    ];
    for (const item of stock) {
      const box = this.mesh(
        new THREE.BoxGeometry(item.w, item.h, item.d),
        this.trackMat(new THREE.MeshStandardMaterial({ color: item.color, roughness: 0.78 })),
        false,
      );
      box.position.set(item.x, item.y, item.z);
      box.castShadow = true;
      this.scene.add(box);
    }

    this.shade = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2a2118,
        emissive: 0xffb15a,
        emissiveIntensity: 0.9,
        roughness: 0.55,
        metalness: 0.35,
        side: THREE.DoubleSide,
      }),
    );
    const shade = this.mesh(new THREE.CylinderGeometry(0.07, 0.13, 0.11, 24, 1, true), this.shade, false);
    shade.position.set(LAMP.x, LAMP.y, LAMP.z);
    this.scene.add(shade);
    const bulbMesh = this.mesh(
      new THREE.SphereGeometry(0.035, 16, 12),
      this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffe2b8 })),
      false,
    );
    bulbMesh.position.set(LAMP.x, LAMP.y - 0.02, LAMP.z);
    this.scene.add(bulbMesh);
    const arm = this.mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.7, 8),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x24180f, roughness: 0.6, metalness: 0.4 })),
      false,
    );
    arm.position.set(LAMP.x - 0.22, LAMP.y + 0.18, LAMP.z - 0.28);
    arm.rotation.z = 0.7;
    arm.rotation.x = 0.5;
    this.scene.add(arm);

    const shaft = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        void main() {
          float along = sin(vUv.y * 3.14159);
          float alpha = along * smoothstep(0.0, 0.12, vUv.y) * 0.11;
          gl_FragColor = vec4(1.0, 0.72, 0.42, alpha);
        }
      `,
    });
    const coneLen = Math.hypot(LAMP.x - BEAM.x, LAMP.y - BEAM.y, LAMP.z - BEAM.z);
    const cone = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.58, coneLen, 28, 1, true)), this.trackMat(shaft));
    pointConeAtLamp(cone);
    this.scene.add(cone);

    const floor = this.mesh(
      new THREE.PlaneGeometry(12, 8),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x0c0907, roughness: 1 })),
      false,
    );
    // PlaneGeometry faces +z. rotation.x = −π/2 turns that normal to +y so the floor faces up.
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  private buildProps() {
    const brass = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe0b86a, metalness: 1, roughness: 0.28 }),
    );
    const shadowTex = this.trackTex(contactTexture());
    const shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    );

    this.groups.set("store", this.buildKey(brass, shadowMat));
    this.groups.set("employee", this.buildIndent(brass, shadowMat));
    this.groups.set("admin", this.buildLedger(brass, shadowMat));
    for (const group of this.groups.values()) this.scene.add(group);
    this.layoutGroups();
  }

  private layoutGroups() {
    const spread = this.layout === "stack" ? STACK_SPREAD : 1;
    for (const id of PORTALS) {
      const group = this.groups.get(id);
      if (!group) continue;
      group.position.x = PLACEMENTS[id].x * spread;
    }
  }

  private buildKey(brass: THREE.Material, shadowMat: THREE.Material) {
    const group = new THREE.Group();
    group.userData.portal = "store";
    const place = PLACEMENTS.store;
    group.position.set(place.x, place.y, place.z);
    group.userData.baseY = place.y;
    group.userData.baseScale = 1;
    group.rotation.y = 0.62;

    const cardTex = this.trackTex(
      canvasTexture((ctx) => {
        ctx.fillStyle = "#f4ecdc";
        ctx.fillRect(0, 0, 512, 320);
        ctx.strokeStyle = "rgba(90, 58, 32, 0.18)";
        ctx.lineWidth = 2;
        for (let y = 56; y < 300; y += 28) {
          ctx.beginPath();
          ctx.moveTo(36, y);
          ctx.lineTo(476, y);
          ctx.stroke();
        }
        ctx.fillStyle = "#8c6239";
        ctx.font = "600 54px Georgia, serif";
        ctx.fillText("STOCK", 36, 78);
      }, 512, 320),
    );
    const card = this.mesh(
      new THREE.BoxGeometry(0.28, 0.006, 0.18),
      this.trackMat(new THREE.MeshStandardMaterial({ map: cardTex, roughness: 0.9 })),
    );
    card.position.y = 0.004;
    group.add(card);

    const bow = this.mesh(new THREE.TorusGeometry(0.058, 0.011, 14, 28), brass);
    // Torus lies in XY. −π/2 on X lays the ring flat, hole along +y.
    bow.rotation.x = -Math.PI / 2;
    bow.position.set(-0.12, 0.018, 0);
    group.add(bow);
    const shaft = this.mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.24, 16), brass);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.set(0.02, 0.018, 0);
    group.add(shaft);
    const bit = this.mesh(new THREE.BoxGeometry(0.075, 0.012, 0.04), brass);
    bit.position.set(0.125, 0.018, 0.012);
    group.add(bit);
    for (const x of [0.1, 0.132]) {
      const tooth = this.mesh(new THREE.BoxGeometry(0.016, 0.01, 0.028), brass);
      tooth.position.set(x, 0.018, 0.038);
      group.add(tooth);
    }
    group.add(this.contact(shadowMat, 0.34));
    group.add(this.hitVolume());
    return group;
  }

  private buildIndent(brass: THREE.Material, shadowMat: THREE.Material) {
    const group = new THREE.Group();
    group.userData.portal = "employee";
    const place = PLACEMENTS.employee;
    group.position.set(place.x, place.y + 0.02, place.z);
    group.userData.baseY = place.y + 0.02;
    group.userData.baseScale = 1;

    const paperTex = this.trackTex(
      canvasTexture((ctx) => {
        ctx.fillStyle = "#f7f1e4";
        ctx.fillRect(0, 0, 512, 720);
        ctx.fillStyle = "#8c2f2f";
        ctx.fillRect(40, 0, 6, 720);
        ctx.fillStyle = "#1c1915";
        ctx.font = "600 58px Georgia, serif";
        ctx.fillText("INDENT", 72, 92);
        ctx.strokeStyle = "rgba(70, 52, 32, 0.22)";
        ctx.lineWidth = 2;
        for (let y = 150; y < 660; y += 36) {
          ctx.beginPath();
          ctx.moveTo(72, y);
          ctx.lineTo(460, y);
          ctx.stroke();
        }
      }, 512, 720),
    );
    const paper = this.mesh(
      new THREE.BoxGeometry(0.3, 0.008, 0.42),
      this.trackMat(new THREE.MeshStandardMaterial({ map: paperTex, roughness: 0.9 })),
    );
    // Positive X rotation leans the top face toward the camera on +z.
    paper.rotation.x = 0.28;
    paper.rotation.y = -0.22;
    paper.position.y = 0.03;
    group.add(paper);

    const wax = this.mesh(
      new THREE.SphereGeometry(0.028, 20, 14),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x8c2430, roughness: 0.38, metalness: 0.08 })),
    );
    wax.scale.y = 0.38;
    wax.position.set(0.07, 0.055, 0.1);
    group.add(wax);

    const pen = this.mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 10), brass);
    pen.rotation.z = Math.PI / 2;
    pen.rotation.y = 0.4;
    pen.position.set(0.2, 0.02, 0.02);
    group.add(pen);
    group.add(this.contact(shadowMat, 0.4));
    group.add(this.hitVolume());
    return group;
  }

  private buildLedger(brass: THREE.Material, shadowMat: THREE.Material) {
    const group = new THREE.Group();
    group.userData.portal = "admin";
    const place = PLACEMENTS.admin;
    group.position.set(place.x, place.y, place.z);
    group.userData.baseY = place.y;
    group.userData.baseScale = 0.96;
    group.rotation.y = 0.42;

    const cloth = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x24344a, roughness: 0.86 }));
    const cover = this.mesh(new THREE.BoxGeometry(0.36, 0.06, 0.5), cloth);
    cover.position.y = 0.03;
    group.add(cover);
    const pages = this.mesh(
      new THREE.BoxGeometry(0.32, 0.042, 0.46),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf3ead7, roughness: 0.92 })),
    );
    pages.position.y = 0.034;
    group.add(pages);
    const ribbon = this.mesh(
      new THREE.BoxGeometry(0.026, 0.008, 0.64),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x8c2f2f, roughness: 0.55 })),
    );
    ribbon.position.set(0.05, 0.062, 0.08);
    group.add(ribbon);
    const spine = this.mesh(new THREE.BoxGeometry(0.012, 0.064, 0.5), brass);
    spine.position.set(-0.176, 0.032, 0);
    group.add(spine);
    group.add(this.contact(shadowMat, 0.42));
    group.add(this.hitVolume());
    return group;
  }

  private contact(material: THREE.Material, width: number) {
    const mesh = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(width, width * 0.72)), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.004;
    mesh.renderOrder = 2;
    return mesh;
  }

  private hitVolume() {
    const mesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.48, 0.28, 0.5)),
      this.trackMat(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })),
    );
    mesh.position.y = 0.12;
    return mesh;
  }

  private buildDust() {
    const count = this.low ? 80 : 220;
    this.dustProgress = new Float32Array(count);
    this.dustSpeed = new Float32Array(count);
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.dustProgress[i] = (i * 0.037) % 1;
      this.dustSpeed[i] = 0.035 + (i % 7) * 0.008;
      placeMote(i, this.dustProgress[i], positions);
    }
    this.dust = this.trackGeo(new THREE.BufferGeometry());
    this.dust.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(
      this.dust,
      this.trackMat(
        new THREE.PointsMaterial({
          color: 0xffe1b8,
          size: this.low ? 0.045 : 0.03,
          map: this.trackTex(moteTexture()),
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          sizeAttenuation: true,
        }),
      ),
    );
    points.frustumCulled = false;
    this.scene.add(points);
  }
}

function placeMote(i: number, t: number, positions: Float32Array) {
  const spread = 0.015 + t * t * 0.7;
  const angle = i * 2.399963;
  const radius = spread * ((i * 17) % 100) / 100;
  positions[i * 3] = LAMP.x + (BEAM.x - LAMP.x) * t + Math.cos(angle) * radius;
  positions[i * 3 + 1] = LAMP.y + (BEAM.y - LAMP.y) * t;
  positions[i * 3 + 2] = LAMP.z + (BEAM.z - LAMP.z) * t + Math.sin(angle) * radius;
}

function woodTexture() {
  return canvasTexture((ctx, canvas) => {
    const grain = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grain.addColorStop(0, "#7d5436");
    grain.addColorStop(0.45, "#694229");
    grain.addColorStop(1, "#55351f");
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < 70; i++) {
      const y = (i / 70) * canvas.height;
      ctx.strokeStyle = `rgba(${46 + (i % 5) * 10}, ${26 + (i % 3) * 6}, 14, ${0.08 + (i % 4) * 0.035})`;
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(280, y + Math.sin(i) * 8, 740, y - Math.cos(i) * 6, canvas.width, y + 2);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(42, 22, 10, 0.28)";
    ctx.beginPath();
    ctx.ellipse(760, 160, 34, 18, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }, 1024, 512);
}

function moteTexture() {
  return canvasTexture((ctx) => {
    const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, "rgba(255,244,220,1)");
    glow.addColorStop(0.35, "rgba(255,220,170,0.55)");
    glow.addColorStop(1, "rgba(255,220,170,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 64, 64);
  }, 64, 64);
}

function contactTexture() {
  return canvasTexture((ctx) => {
    const glow = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
    glow.addColorStop(0, "rgba(0,0,0,0.45)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 128, 128);
  }, 128, 128);
}
