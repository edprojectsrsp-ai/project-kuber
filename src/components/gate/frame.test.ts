import assert from "node:assert/strict";
import { test } from "node:test";
import { assertFrames } from "./frame.ts";

test("sign-in camera frames keep one consistent direction", () => {
  assert.doesNotThrow(() => assertFrames());
});
