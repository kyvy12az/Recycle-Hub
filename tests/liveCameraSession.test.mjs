import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { createDetectionTracker, projectDetection } from "../utils/liveDetections.ts";

const hookSource = readFileSync(new URL("../hooks/useLiveWasteDetection.ts", import.meta.url), "utf8");
const hookCode = ts.transpileModule(hookSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
let sessionTime = 0;

function session() {
  let now = 0;
  let cleanup;
  let callback;
  const requests = [];
  const overlay = [];
  const exports = {};
  runInNewContext(hookCode, {
    exports,
    process: { env: { EXPO_PUBLIC_API_URL: "http://local.test" } },
    performance: { now: () => now },
    Date: { now: () => ++sessionTime },
    AbortController,
    console,
    setTimeout: () => 1,
    clearTimeout: () => {},
    requestAnimationFrame: frame => { callback = frame; return 1; },
    cancelAnimationFrame: () => { callback = undefined; },
    fetch: (url, options) => new Promise((resolve, reject) => {
      requests.push({ url: new URL(url), options, resolve, reject });
    }),
    require(name) {
      if (name === "react") return {
        useState: initial => [initial, value => { if (Array.isArray(value)) overlay.push(value); }],
        useEffect: effect => { cleanup = effect(); },
      };
      if (name === "expo-constants") return { default: {} };
      if (name === "react-native") return { Platform: { OS: "android" } };
      return { createDetectionTracker, projectDetection };
    },
  });
  const gl = new Proxy({ drawingBufferWidth: 390, drawingBufferHeight: 800 }, {
    get: (target, name) => target[name] ?? (() => ({})),
  });
  gl.FRAMEBUFFER_COMPLETE = 1;
  gl.checkFramebufferStatus = () => gl.FRAMEBUFFER_COMPLETE;
  exports.useLiveWasteDetection({}, {
    createCameraTextureAsync: async () => ({}),
    destroyObjectAsync: async () => true,
  }, gl);
  return {
    requests,
    overlay,
    advance(time) { now = time; callback?.(time); },
    stop() { cleanup(); },
  };
}

const flush = () => new Promise(resolve => setImmediate(resolve));
function respond(request, frameId = request.url.searchParams.get("frame_id")) {
  request.resolve({
    ok: true,
    json: async () => ({
      frame_id: frameId,
      image_width: 240,
      image_height: 320,
      detections: [{
        class_id: 7, label: "plastic", confidence: 0.91,
        box: { x1: 0.3, y1: 0.3, x2: 0.6, y2: 0.7 },
      }],
    }),
  });
}

test("one frame in flight, then discards late and mismatched responses", async () => {
  const scan = session();
  await flush();
  scan.advance(120);
  scan.advance(200);
  assert.equal(scan.requests.length, 1);
  scan.advance(800);
  respond(scan.requests[0]);
  await flush();
  assert.equal(scan.overlay.length, 0);
  scan.advance(901);
  respond(scan.requests[1], scan.requests[0].url.searchParams.get("frame_id"));
  await flush();
  assert.equal(scan.overlay.length, 0);
  scan.advance(1152);
  respond(scan.requests[2]);
  await flush();
  assert.equal(scan.overlay[0][0].label, "plastic");
  scan.stop();
});

test("tries a new frame after network failure and rejects results from a closed session", async () => {
  const scan = session();
  await flush();
  scan.advance(120);
  scan.requests[0].reject(new Error("offline"));
  await flush();
  scan.advance(219);
  assert.equal(scan.requests.length, 1);
  scan.advance(220);
  assert.equal(scan.requests.length, 2);
  scan.stop();
  assert.equal(scan.requests[1].options.signal.aborted, true);
  respond(scan.requests[1]);
  await flush();
  assert.equal(scan.overlay.length, 0);

  const reopened = session();
  await flush();
  reopened.advance(120);
  assert.notEqual(reopened.requests[0].url.searchParams.get("frame_id"),
    scan.requests[0].url.searchParams.get("frame_id"));
  respond(reopened.requests[0]);
  await flush();
  assert.equal(reopened.overlay[0][0].label, "plastic");
  reopened.stop();
});
