const axios = require("axios");

const TIME_ZONE = "Asia/Ho_Chi_Minh";

function parsePickupTime(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\+07:00$/.test(value)) {
    return null;
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const local = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 19) === value.slice(0, 19) ? date : null;
}

async function draftPickupSchedule(text, messageAt, authorization) {
  const serviceUrl = (process.env.RECYCLE_CHAT_SERVICE_URL || "http://127.0.0.1:8001").replace(/\/$/, "");
  const { data } = await axios.post(
    `${serviceUrl}/api/pickup-schedule/draft`,
    { text, message_at: messageAt.toISOString() },
    { headers: { Authorization: authorization }, timeout: 35000, maxRedirects: 0 },
  );
  if (!data || !Object.hasOwn(data, "scheduledAt") || !Object.hasOwn(data, "address")) {
    throw new Error("Pickup graph returned an invalid draft");
  }
  return data;
}

module.exports = { draftPickupSchedule, parsePickupTime, TIME_ZONE };
