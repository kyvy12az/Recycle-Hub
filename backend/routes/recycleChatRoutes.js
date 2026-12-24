const express = require("express");
const axios = require("axios");
const { authMiddleware } = require("../controllers/authController");

const router = express.Router();
const serviceUrl = (process.env.RECYCLE_CHAT_SERVICE_URL || "http://127.0.0.1:8001").replace(/\/$/, "");

function forward(path) {
  return async (req, res) => {
    try {
      const response = await axios({
        method: req.method,
        url: serviceUrl + path(req),
        data: req.method === "POST" ? req.body : undefined,
        params: req.method === "GET" ? req.query : undefined,
        headers: { Authorization: req.headers.authorization },
        timeout: 90000,
        maxRedirects: 0,
        validateStatus: () => true,
      });
      return res.status(response.status).json(response.data);
    } catch (error) {
      console.error("Recycle chat service unavailable:", error.code);
      return res.status(503).json({ detail: "Trợ lý tái chế đang không khả dụng. Vui lòng thử lại." });
    }
  };
}

router.use(authMiddleware);
router.post("/", forward(() => "/api/chat"));
router.get("/state", forward(() => "/api/chat/state"));

module.exports = router;
