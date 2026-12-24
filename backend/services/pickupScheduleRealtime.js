const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

let namespace;

function initializePickupRealtime(io) {
  namespace = io.of("/pickup-schedules");
  namespace.use((socket, next) => {
    const secret = process.env.JWT_SECRET;
    const token = socket.handshake.auth?.token;
    if (!secret || typeof token !== "string") return next(new Error("Unauthorized"));

    try {
      const claims = jwt.verify(token, secret, { algorithms: ["HS256"] });
      if (claims.type || !Number.isFinite(claims.exp) || !mongoose.isObjectIdOrHexString(claims.id)) {
        return next(new Error("Unauthorized"));
      }
      socket.data.userId = String(new mongoose.Types.ObjectId(claims.id));
      socket.data.expiresAt = claims.exp * 1000;
      return next();
    } catch {
      return next(new Error("Unauthorized"));
    }
  });
  namespace.on("connection", socket => {
    socket.join(socket.data.userId);
    const expiryTimer = setTimeout(() => socket.disconnect(), Math.max(0, socket.data.expiresAt - Date.now()));
    socket.once("disconnect", () => clearTimeout(expiryTimer));
  });
}

function notifyPickupChanged(schedule) {
  if (!namespace) return;
  namespace.to([String(schedule.sellerId), String(schedule.buyerId)]).emit("pickup:changed");
}

module.exports = { initializePickupRealtime, notifyPickupChanged };
