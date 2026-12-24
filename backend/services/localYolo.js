const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

const aiDirectory = path.resolve(__dirname, "../../ai-server");
const yoloUrl = (process.env.YOLO_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

function pythonExecutable() {
  const local = process.env.LOCALAPPDATA;
  const candidates = [
    path.join(aiDirectory, ".venv", "Scripts", "python.exe"),
    ...["311", "312"].map(version =>
      local && path.join(local, "Programs", "Python", `Python${version}`, "python.exe"),
    ),
  ];
  return process.env.YOLO_PYTHON || candidates.find(candidate => candidate && existsSync(candidate)) || "python";
}

function startLocalYolo() {
  if (process.platform !== "win32" || process.env.NODE_ENV === "production" ||
      process.env.YOLO_URL || process.env.YOLO_MANAGED === "0") return;

  let child;
  let probing = false;
  let nextLaunchAt = 0;

  async function probe() {
    if (probing || child || Date.now() < nextLaunchAt) return;
    probing = true;
    try {
      const response = await fetch(`${yoloUrl}/health`, { signal: AbortSignal.timeout(1000) });
      await response.body?.cancel();
    } catch (error) {
      if (error.cause?.code !== "ECONNREFUSED") return;

      nextLaunchAt = Date.now() + 6000;
      const worker = spawn(pythonExecutable(), [
        "-B", "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000",
      ], { cwd: aiDirectory, windowsHide: true, stdio: ["ignore", "inherit", "inherit"] });
      child = worker;
      worker.once("error", error => {
        console.error("[YOLO] Không khởi động được Python:", error.message);
      });
      worker.once("close", code => {
        child = undefined;
        console.warn(`[YOLO] Tiến trình đã dừng (${code}). Backend sẽ thử khởi động lại.`);
      });
    } finally {
      probing = false;
    }
  }

  void probe();
  setInterval(() => void probe(), 2000).unref();
  process.once("exit", () => child?.kill());
}

module.exports = { startLocalYolo, yoloUrl };
