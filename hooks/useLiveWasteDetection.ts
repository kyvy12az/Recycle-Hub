import { useEffect, useState } from "react";
import Constants from "expo-constants";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import type { CameraView } from "expo-camera";
import { Platform } from "react-native";

import {
  createDetectionTracker,
  projectDetection,
  type Detection,
  type PreviewCrop,
  type VisibleDetection,
} from "@/utils/liveDetections";

export type { Detection } from "@/utils/liveDetections";

const retryDelays = [100, 250, 600, 1000];
const sampleInterval = 100;
const maxFrameAge = 650;
const debugFrames = process.env.EXPO_PUBLIC_AI_DEBUG === "1";
let sessionCounter = 0;

type CameraTexture = WebGLTexture & Parameters<GLView["destroyObjectAsync"]>[0];

const hostUri = Constants.expoConfig?.hostUri;
const host = hostUri?.split(":")[0];
const apiUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, "");
const directUrl = (
  process.env.EXPO_PUBLIC_AI_SERVER_URL ||
  (host ? `http://${host}:8000` : "")
).replace(/\/+$/, "");
const frameUrl = apiUrl ? `${apiUrl}/api/ai/live-frame` : directUrl && `${directUrl}/detect-frame`;

function compileShader(gl: ExpoWebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Cannot create shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? "Cannot compile shader");
  }
  return shader;
}

function createFrameRenderer(gl: ExpoWebGLRenderingContext) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, `
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      uv = position * 0.5 + 0.5;
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, `
    precision mediump float;
    uniform sampler2D camera;
    uniform vec2 crop;
    varying vec2 uv;
    void main() {
      vec2 p = (uv - 0.5) * crop + 0.5;
      gl_FragColor = texture2D(camera, ${Platform.OS === "android" || Platform.OS === "ios" ? "1.0 - p" : "p"});
    }
  `);
  const program = gl.createProgram();
  const vertices = gl.createBuffer();
  const framebuffer = gl.createFramebuffer();
  const target = gl.createTexture();
  if (!program || !vertices || !framebuffer || !target) {
    throw new Error("Cannot initialize camera frame renderer");
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? "Cannot link camera program");
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const attribute = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(attribute);
  gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1i(gl.getUniformLocation(program, "camera"), 0);
  const crop = gl.getUniformLocation(program, "crop");

  const width = gl.drawingBufferWidth;
  const height = gl.drawingBufferHeight;
  const cameraAspect = 3 / 4;
  const aspect = width / height;
  const previewCrop = {
    x: Math.min(1, aspect / cameraAspect),
    y: Math.min(1, cameraAspect / aspect),
  };
  const frameHeight = 320;
  const frameWidth = Math.round(frameHeight * cameraAspect);
  const pixels = new Uint8Array(frameWidth * frameHeight * 4);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, target);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, frameWidth, frameHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error("Camera frame buffer unavailable");
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  return {
    frameWidth,
    frameHeight,
    pixels,
    previewCrop,
    render(texture: WebGLTexture, readFrame: boolean) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform2f(crop, previewCrop.x, previewCrop.y);
      gl.viewport(0, 0, width, height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (readFrame) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.uniform2f(crop, 1, 1);
        gl.viewport(0, 0, frameWidth, frameHeight);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.readPixels(0, 0, frameWidth, frameHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      gl.endFrameEXP();
    },
  };
}

export function useLiveWasteDetection(
  camera: CameraView | null,
  glView: GLView | null,
  gl: ExpoWebGLRenderingContext | null,
) {
  const [detections, setDetections] = useState<VisibleDetection[]>([]);
  const [status, setStatus] = useState("Đang mở camera…");

  useEffect(() => {
    if (!camera || !glView || !gl) return;

    let stopped = false;
    let animation: number;
    let texture: CameraTexture | undefined;
    let pending: AbortController | undefined;
    let nextInference = 0;
    const session = `${Date.now()}-${++sessionCounter}`;
    const tracker = createDetectionTracker();
    let sequence = 0;
    let hasOverlay = false;
    let lastResultAt = 0;
    let failures = 0;

    function retryFrame(message: string, invalidRequest = false) {
      if (stopped) return;
      failures++;
      if (debugFrames) console.log("[camera-ai] retry", { session, sequence, failures, message });
      const delay = retryDelays[Math.min(failures - 1, retryDelays.length - 1)];
      nextInference = performance.now() + delay;
      if (invalidRequest || failures >= 3) setStatus(message);
    }

    async function detect(
      pixels: Uint8Array<ArrayBuffer>,
      width: number,
      height: number,
      crop: PreviewCrop,
    ) {
      const frame = ++sequence;
      const frameId = `${session}-${frame}`;
      const started = performance.now();
      nextInference = started + sampleInterval;
      const controller = new AbortController();
      pending = controller;
      const timeout = setTimeout(() => controller.abort(), 3500);
      try {
        const response = await fetch(`${frameUrl}?width=${width}&height=${height}&frame_id=${frameId}`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: pixels.buffer,
          signal: controller.signal,
        });
        if (!response.ok) {
          retryFrame(
            response.status >= 500
              ? "Máy chủ YOLO chưa phản hồi. Đang kết nối lại…"
              : `Máy chủ từ chối khung hình (mã lỗi ${response.status}).`,
            response.status < 500,
          );
          return;
        }
        const result: {
          frame_id: string;
          image_width: number;
          image_height: number;
          inference_ms: number;
          detections: Detection[];
        } = await response.json();
        if (stopped) return;
        if (result.frame_id !== frameId || result.image_width !== width || result.image_height !== height) {
          retryFrame("Phản hồi YOLO không khớp với khung hình đã gửi.", true);
          return;
        }
        const received = performance.now();
        const age = received - started;
        if (age > maxFrameAge) {
          retryFrame("Kết quả YOLO đến muộn. Đang chờ khung hình mới…");
          return;
        }

        const tracked = tracker.update(frame, result.detections);
        if (!tracked) return;
        const overlay = tracked.flatMap(item => projectDetection(item, crop));
        failures = 0;
        lastResultAt = received;
        hasOverlay = overlay.length > 0;
        setDetections(overlay);
        setStatus("Đưa vật thể vào khung hình.");
        if (debugFrames) {
          console.log("[camera-ai] frame", JSON.stringify({
            frame_id: frameId, width, height,
            rotation: Platform.OS === "android" || Platform.OS === "ios" ? 180 : 0,
            crop, request_ms: Math.round(age), inference_ms: result.inference_ms,
            raw: result.detections, overlay,
          }));
        }
      } catch {
        retryFrame(controller.signal.aborted
          ? "Máy chủ AI phản hồi chậm. Đang kết nối lại…"
          : "Kết nối AI bị gián đoạn. Đang kết nối lại…");
      } finally {
        clearTimeout(timeout);
        pending = undefined;
      }
    }

    async function start(cameraView: CameraView, view: GLView, context: ExpoWebGLRenderingContext) {
      const cameraTexture = await view.createCameraTextureAsync(cameraView) as CameraTexture;
      if (stopped) {
        await view.destroyObjectAsync(cameraTexture);
        return;
      }
      texture = cameraTexture;
      const renderer = createFrameRenderer(context);
      nextInference = performance.now() + 120;
      setStatus(frameUrl ? "Đang kết nối máy chủ AI…" : "Chưa có địa chỉ máy chủ AI.");

      function draw(now: number) {
        if (stopped) return;
        if (hasOverlay && now - lastResultAt > maxFrameAge) {
          hasOverlay = false;
          setDetections([]);
        }
        const infer = !!frameUrl && !pending && now >= nextInference;
        renderer.render(cameraTexture, infer);
        animation = requestAnimationFrame(draw);
        if (infer) {
          void detect(renderer.pixels, renderer.frameWidth, renderer.frameHeight, renderer.previewCrop);
        }
      }
      animation = requestAnimationFrame(draw);
    }

    void start(camera, glView, gl).catch(() => {
      if (!stopped) setStatus("Không mở được luồng video camera.");
    });
    return () => {
      stopped = true;
      cancelAnimationFrame(animation);
      pending?.abort();
      if (texture) void glView.destroyObjectAsync(texture).catch(() => undefined);
    };
  }, [camera, glView, gl]);

  return { detections, status };
}
