import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { assertFlowFrames, beatFrame, projectFrame, SILHOUETTE, STATIONS, VIEW } from "./flow-frame.ts";

test("plant-line camera keeps process order and one view direction", () => {
  assert.doesNotThrow(() => assertFlowFrames());
});

test("plant-line projection matches three.js lookAt", () => {
  const frame = beatFrame("wide", "desk");
  const camera = new THREE.PerspectiveCamera(VIEW.desk.fov, VIEW.desk.aspect, 0.08, 60);
  camera.position.set(frame.pos[0], frame.pos[1], frame.pos[2]);
  camera.lookAt(frame.look[0], frame.look[1], frame.look[2]);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const point = new THREE.Vector3(STATIONS.furnace.x, SILHOUETTE.furnace.top, STATIONS.furnace.z);
  point.project(camera);
  const got = projectFrame(frame, [STATIONS.furnace.x, SILHOUETTE.furnace.top, STATIONS.furnace.z], VIEW.desk.fov, VIEW.desk.aspect);
  assert.ok(Math.abs(got.x - point.x) < 0.01, `x ${got.x} vs ${point.x}`);
  assert.ok(Math.abs(got.y - point.y) < 0.01, `y ${got.y} vs ${point.y}`);
});
