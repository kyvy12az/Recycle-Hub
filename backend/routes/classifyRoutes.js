const express = require("express");
const router = express.Router();
const multer = require("multer");
const { handleClassification } = require("../controllers/classifyController");
const { yoloUrl } = require("../services/localYolo");

const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 } 
});

// api nhận diện rác
router.post("/classify", upload.single("image"), handleClassification);

router.post(
  "/live-frame",
  express.raw({ type: "application/octet-stream", limit: "1mb" }),
  async (req, res) => {
    const width = Number(req.query.width);
    const height = Number(req.query.height);
    const validDimension = (value) => Number.isInteger(value) && value >= 1 && value <= 512;
    if (
      !validDimension(width) || !validDimension(height) ||
      !Buffer.isBuffer(req.body) || req.body.length !== width * height * 4
    ) {
      return res.status(400).json({ message: "Frame RGBA không hợp lệ" });
    }

    try {
      const params = new URLSearchParams({ width: String(width), height: String(height) });
      const frameId = req.query.frame_id;
      if (typeof frameId === "string" && frameId.length <= 80) params.set("frame_id", frameId);
      const upstream = await fetch(
        `${yoloUrl}/detect-frame?${params}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: req.body,
          signal: AbortSignal.timeout(2500),
        },
      );
      return res.status(upstream.status).json(await upstream.json());
    } catch {
      return res.status(503).json({ message: "Dịch vụ YOLO chưa phản hồi" });
    }
  },
);

module.exports = router;
