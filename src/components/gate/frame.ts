// One spatial frame for the sign-in diorama.
// Three.js is Y-up and right-handed. The camera always sits on +z and looks toward −z
// (pos.z > look.z). Local +y is up. Objects read left to right: store, user, administrator.

export type PortalId = "store" | "employee" | "admin";
export type ShotId = "intro" | "wide" | "store" | "employee" | "admin";
export type LayoutId = "desk" | "stack";

export const SURFACE_Y = 0.74;

export const LAMP = { x: 1.05, y: 1.64, z: 0.2 };
export const BEAM = { x: 0.02, y: 0.8, z: 0.12 };
export const STACK_SPREAD = 0.5;

export function placementX(id: PortalId, layout: LayoutId) {
  return PLACEMENTS[id].x * (layout === "stack" ? STACK_SPREAD : 1);
}

export const PLACEMENTS: Record<PortalId, { x: number; y: number; z: number }> = {
  store: { x: -0.68, y: SURFACE_Y, z: 0.14 },
  employee: { x: 0.04, y: SURFACE_Y, z: 0.24 },
  admin: { x: 0.74, y: SURFACE_Y, z: -0.04 },
};

export type Frame = { pos: [number, number, number]; look: [number, number, number] };

export const FRAMES: Record<LayoutId, Record<ShotId, Frame>> = {
  desk: {
    intro: { pos: [0.02, 1.16, 2.22], look: [0.0, 0.72, 0.1] },
    wide: { pos: [0.04, 1.42, 3.18], look: [0.0, 0.82, 0.05] },
    store: { pos: [-0.12, 1.14, 2.02], look: [-0.5, 0.78, 0.12] },
    employee: { pos: [0.18, 1.12, 1.96], look: [0.02, 0.76, 0.18] },
    admin: { pos: [0.58, 1.16, 2.08], look: [0.6, 0.8, 0.0] },
  },
  stack: {
    intro: { pos: [0.0, 1.55, 2.55], look: [0.0, 0.28, 0.08] },
    wide: { pos: [0.0, 1.78, 3.15], look: [0.0, 0.22, 0.06] },
    store: { pos: [-0.05, 1.62, 2.45], look: [-0.22, 0.2, 0.08] },
    employee: { pos: [0.08, 1.58, 2.35], look: [0.0, 0.18, 0.1] },
    admin: { pos: [0.22, 1.62, 2.48], look: [0.24, 0.2, 0.02] },
  },
};

export function assertFrames() {
  (["desk", "stack"] as const).forEach((layout) => {
    (Object.entries(FRAMES[layout]) as [ShotId, Frame][]).forEach(([name, frame]) => {
      if (!(frame.pos[2] > frame.look[2] + 0.4)) {
        throw new Error(`${layout}.${name}: camera must sit in front of its look point (+z looking toward −z)`);
      }
      if (!(frame.pos[1] > SURFACE_Y)) {
        throw new Error(`${layout}.${name}: camera must sit above the counter`);
      }
      if (!(frame.look[1] < frame.pos[1])) {
        throw new Error(`${layout}.${name}: camera should look slightly downward`);
      }
    });
  });

  if (!(PLACEMENTS.store.x < PLACEMENTS.employee.x && PLACEMENTS.employee.x < PLACEMENTS.admin.x)) {
    throw new Error("objects must read store, user, administrator from left to right");
  }

  (["store", "employee", "admin"] as const).forEach((id) => {
    if (Math.abs(FRAMES.desk[id].look[0] - PLACEMENTS[id].x) > 0.45) {
      throw new Error(`desk ${id} camera is not aimed at its object`);
    }
    if (!(FRAMES.stack[id].look[1] < SURFACE_Y - 0.15)) {
      throw new Error(`stack ${id} objects would sit under the sign-in sheet`);
    }
  });

  (["intro", "wide"] as const).forEach((id) => {
    if (!(FRAMES.stack[id].look[1] < SURFACE_Y - 0.15)) {
      throw new Error(`stack ${id} objects would sit under the choices`);
    }
  });
}
