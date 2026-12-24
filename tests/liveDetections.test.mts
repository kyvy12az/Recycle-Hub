import assert from "node:assert/strict";
import test from "node:test";
import {
  createDetectionTracker,
  projectDetection,
  type Detection,
} from "../utils/liveDetections.ts";

function object(class_id: number, label: string, x1: number, confidence = 0.9): Detection {
  return { class_id, label, confidence, box: { x1, x2: x1 + 0.24, y1: 0.2, y2: 0.65 } };
}

test("keeps a separate label history and original detection for each object", () => {
  const tracker = createDetectionTracker();
  const bottle = object(7, "plastic", 0.1);
  const can = object(5, "metal", 0.29);
  const paper = object(6, "paper", 0.68);
  const first = tracker.update(1, [bottle, can, paper])!;
  const mistaken = object(5, "metal", 0.12, 0.98);
  const movedCan = object(5, "metal", 0.32, 0.88);
  const movedPaper = object(6, "paper", 0.65, 0.87);
  const next = tracker.update(2, [movedCan, movedPaper, mistaken])!;
  assert.deepEqual(next, [
    { ...movedCan, id: first[1].id },
    { ...movedPaper, id: first[2].id },
    first[0],
  ]);
  const resolved = tracker.update(3, [bottle, movedCan, movedPaper])!;
  assert.deepEqual(resolved.map(item => item.label), ["plastic", "metal", "paper"]);
  const switches = [first[0], next[2], resolved[0]].slice(1)
    .filter(item => item.label !== first[0].label);
  assert.equal(switches.length, 0);
});

test("accepts a sustained class change on its second response and ignores stale responses", () => {
  const tracker = createDetectionTracker();
  const bottle = object(7, "plastic", 0.2);
  const change = object(5, "metal", 0.21, 0.81);
  const first = tracker.update(1, [bottle])![0];
  assert.deepEqual(tracker.update(2, [change]), [first]);
  assert.equal(tracker.update(1, [bottle]), undefined);
  assert.deepEqual(tracker.update(3, [change]), [{ ...change, id: first.id }]);
  assert.equal(createDetectionTracker().update(1, [change])![0].label, "metal");
});

test("removes an occluded box and reacquires its identity within one result", () => {
  const tracker = createDetectionTracker();
  const bottle = object(7, "plastic", 0.15);
  const can = object(5, "metal", 0.33);
  const first = tracker.update(1, [bottle, can])!;
  assert.deepEqual(tracker.update(2, [can]), [first[1]]);
  assert.deepEqual(tracker.update(3, [can, bottle]), [first[1], first[0]]);
});

test("does not transfer label history when two associations are equally plausible", () => {
  const tracker = createDetectionTracker();
  const first = tracker.update(1, [object(7, "plastic", 0.1), object(5, "metal", 0.3)])!;
  const shared = object(6, "paper", 0.2);
  const [visible] = tracker.update(2, [shared])!;
  assert.equal(visible.label, "paper");
  assert.ok(first.every(item => item.id !== visible.id));
});

test("projects the center and four visible corners, clipping outside the preview", () => {
  const crop = { x: 0.65, y: 1 };
  const detection = { ...object(7, "plastic", 0.2), id: 1 };
  const toFull = (x: number) => 0.5 + (x - 0.5) * crop.x;
  for (const [x, y] of [[0.04, 0.04], [0.80, 0.04], [0.04, 0.80], [0.80, 0.80], [0.45, 0.45]]) {
    const [result] = projectDetection({
      ...detection, box: { x1: toFull(x), x2: toFull(x + 0.1), y1: y, y2: y + 0.1 },
    }, crop);
    assert.ok(Math.abs(result.box.x1 - x) < 1e-9);
    assert.ok(Math.abs(result.box.x2 - x - 0.1) < 1e-9);
    assert.ok(Math.abs(result.box.y1 - y) < 1e-9);
    assert.equal(result.label, detection.label);
    assert.equal(result.confidence, detection.confidence);
  }
  assert.deepEqual(projectDetection({
    ...detection, box: { ...detection.box, x1: 0.01, x2: 0.1 },
  }, crop), []);
});
