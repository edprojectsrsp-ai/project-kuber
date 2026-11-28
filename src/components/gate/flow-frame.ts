// Spatial frame for the plant-line scene only. The counter scene keeps its own frame.ts.
// Three.js is Y-up and right-handed. The camera sits on +z and looks toward −z,
// so the route reads left to right as x increases.
// The wide shot is the picture: every station stays above the sign-in cards.
// Other beats only lean toward a station. They do not crop the route.

export type LayoutId = "desk" | "stack";
export type StationId = "raw" | "furnace" | "sms" | "slab" | "plate" | "strip";
export type BeatId = "raw" | "furnace" | "sms" | "slab" | "mills" | "wide";

export const FLOOR_Y = 0;
export const FLOW_SPREAD = 0.5;
export const BEAT_ORDER: BeatId[] = ["raw", "furnace", "sms", "slab", "mills", "wide"];
export const BEAT_SECONDS = 3.1;

export const STATIONS: Record<StationId, { x: number; z: number; labelY: number }> = {
  raw: { x: -3.05, z: 0.04, labelY: 1.02 },
  furnace: { x: -1.45, z: 0, labelY: 1.9 },
  sms: { x: 0.1, z: 0.02, labelY: 1.32 },
  slab: { x: 1.55, z: 0.05, labelY: 1.02 },
  plate: { x: 2.9, z: 0.14, labelY: 1.22 },
  strip: { x: 4.05, z: -0.08, labelY: 1.28 },
};

// Tops and half-widths the meshes must stay inside. flow-scene.ts builds to these.
export const SILHOUETTE: Record<StationId, { top: number; half: number }> = {
  raw: { top: 0.84, half: 1.05 },
  furnace: { top: 1.72, half: 0.55 },
  sms: { top: 1.12, half: 0.68 },
  slab: { top: 0.84, half: 0.8 },
  plate: { top: 1.02, half: 0.55 },
  strip: { top: 1.02, half: 0.72 },
};

export const VIEW = {
  desk: { fov: 32, aspect: 1.6 },
  stack: { fov: 52, aspect: 390 / 844 },
};

export type Frame = { pos: [number, number, number]; look: [number, number, number] };

export function stationX(id: StationId, layout: LayoutId) {
  return STATIONS[id].x * (layout === "stack" ? FLOW_SPREAD : 1);
}

function wideFrame(layout: LayoutId): Frame {
  const mid = (STATIONS.raw.x + STATIONS.strip.x) / 2;
  if (layout === "stack") {
    const x = mid * FLOW_SPREAD;
    return { pos: [x, 3.85, 10.6], look: [x, -0.2, 0] };
  }
  return { pos: [mid, 2.95, 11.5], look: [mid, 0.16, 0] };
}

export function beatFrame(id: BeatId, layout: LayoutId): Frame {
  const wide = wideFrame(layout);
  if (id === "wide") return wide;
  const focus =
    id === "mills" ? (stationX("plate", layout) + stationX("strip", layout)) / 2 : stationX(id, layout);
  const pull = layout === "stack" ? 0.14 : 0.18;
  const x = wide.look[0] + (focus - wide.look[0]) * pull;
  return {
    pos: [x, wide.pos[1] * 0.96, wide.pos[2] * 0.96],
    look: [x, wide.look[1] + (id === "furnace" ? 0.16 : 0.05), 0],
  };
}

// Hot metal runs from the raw-material end toward the hot-strip coil, then repeats.
export function flowProgress(time: number, duration: number) {
  const span = STATIONS.strip.x - STATIONS.raw.x;
  const u = (((time % duration) + duration) % duration) / duration;
  return STATIONS.raw.x + span * u;
}

// Matches PerspectiveCamera.project for a camera on this frame. Y-up, lookAt(look).
export function projectFrame(frame: Frame, point: [number, number, number], fovDeg: number, aspect: number) {
  const eye = frame.pos;
  const lx = frame.look[0] - eye[0];
  const ly = frame.look[1] - eye[1];
  const lz = frame.look[2] - eye[2];
  const fl = Math.hypot(lx, ly, lz);
  const forward = [lx / fl, ly / fl, lz / fl];
  const rx = -forward[2];
  const rz = forward[0];
  const rl = Math.hypot(rx, rz);
  const right = [rx / rl, 0, rz / rl];
  const up = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const dx = point[0] - eye[0];
  const dy = point[1] - eye[1];
  const dz = point[2] - eye[2];
  const x = dx * right[0] + dy * right[1] + dz * right[2];
  const y = dx * up[0] + dy * up[1] + dz * up[2];
  const z = dx * forward[0] + dy * forward[1] + dz * forward[2];
  const t = Math.tan((fovDeg * Math.PI) / 360);
  return { x: x / z / (t * aspect), y: y / z / t };
}

export function assertFlowFrames() {
  (["desk", "stack"] as const).forEach((layout) => {
    BEAT_ORDER.forEach((id) => {
      const frame = beatFrame(id, layout);
      if (!(frame.pos[2] > frame.look[2] + 0.4)) {
        throw new Error(`${layout}.${id}: camera must sit in front of its look point (+z looking toward −z)`);
      }
      if (!(frame.pos[1] > frame.look[1])) {
        throw new Error(`${layout}.${id}: camera should look downward`);
      }
      if (!(frame.pos[1] > FLOOR_Y + 0.8)) {
        throw new Error(`${layout}.${id}: camera must sit above the shop floor`);
      }
      if (Math.abs(frame.pos[0] - frame.look[0]) > 0.001) {
        throw new Error(`${layout}.${id}: camera x must match its look x so screen-right stays world +x`);
      }
    });
  });

  const order: StationId[] = ["raw", "furnace", "sms", "slab", "plate", "strip"];
  for (let i = 1; i < order.length; i++) {
    if (!(STATIONS[order[i]].x > STATIONS[order[i - 1]].x)) {
      throw new Error("stations must read left to right: raw material, furnace, SMS-2, slab, plate mill, hot strip");
    }
  }
  if (!(STATIONS.plate.z > STATIONS.strip.z)) {
    throw new Error("plate mill sits closer to the camera than the hot strip mill");
  }

  (["desk", "stack"] as const).forEach((layout) => {
    const frame = beatFrame("wide", layout);
    const view = VIEW[layout];
    const spread = layout === "stack" ? FLOW_SPREAD : 1;
    order.forEach((id) => {
      const station = STATIONS[id];
      const shape = SILHOUETTE[id];
      for (const side of [-1, 1]) {
        const edge = projectFrame(
          frame,
          [station.x * spread + side * shape.half * spread, shape.top, station.z],
          view.fov,
          view.aspect,
        );
        if (!(edge.x > -0.97 && edge.x < 0.97)) {
          throw new Error(`${layout} wide crops ${id} (ndc x ${edge.x.toFixed(2)})`);
        }
      }
      const top = projectFrame(frame, [station.x * spread, shape.top, station.z], view.fov, view.aspect);
      const base = projectFrame(frame, [station.x * spread, 0.02, station.z], view.fov, view.aspect);
      if (!(top.y < 0.62 && top.y > -0.05)) {
        throw new Error(`${layout} wide puts ${id} out of the clear band (ndc y ${top.y.toFixed(2)})`);
      }
      if (!(base.y > -0.2)) {
        throw new Error(`${layout} wide drops ${id} behind the sign-in cards (ndc y ${base.y.toFixed(2)})`);
      }
    });
  });

  (["raw", "furnace", "sms", "slab"] as const).forEach((id) => {
    const frame = beatFrame(id, "desk");
    const wide = beatFrame("wide", "desk");
    const focus = STATIONS[id].x;
    const toward = Math.sign(focus - wide.look[0]);
    if (toward > 0 && !(frame.look[0] > wide.look[0] && frame.look[0] < focus)) {
      throw new Error(`${id} beat should lean toward its station without leaving the line`);
    }
    if (toward < 0 && !(frame.look[0] < wide.look[0] && frame.look[0] > focus)) {
      throw new Error(`${id} beat should lean toward its station without leaving the line`);
    }
  });

  const mills = beatFrame("mills", "desk");
  const wide = beatFrame("wide", "desk");
  const mid = (STATIONS.plate.x + STATIONS.strip.x) / 2;
  if (!(mills.look[0] > wide.look[0] && mills.look[0] < mid)) {
    throw new Error("mills beat should lean toward the plate mill and the hot strip mill");
  }

  if (!(flowProgress(0, 10) === STATIONS.raw.x)) {
    throw new Error("hot metal must start at the raw material");
  }
  const late = flowProgress(9.999, 10);
  if (!(late > STATIONS.plate.x && late < STATIONS.strip.x + 0.05)) {
    throw new Error("hot metal must arrive at the mills");
  }
}
