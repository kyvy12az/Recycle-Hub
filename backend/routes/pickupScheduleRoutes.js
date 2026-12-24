const express = require("express");
const mongoose = require("mongoose");
const Listing = require("../models/Listing");
const Message = require("../models/Message");
const PickupSchedule = require("../models/PickupSchedule");
const { authMiddleware } = require("../controllers/authController");
const { draftPickupSchedule, parsePickupTime } = require("../services/pickupScheduleDraft");
const { notifyPickupChanged } = require("../services/pickupScheduleRealtime");

const router = express.Router();
const scope = "/:listingId/:otherUserId";
const reminderMs = 30 * 60 * 1000;

router.use(scope, authMiddleware, async (req, res, next) => {
  const { listingId, otherUserId } = req.params;
  const userId = String(req.userId);
  if (![listingId, otherUserId, userId].every(mongoose.isObjectIdOrHexString)) {
    return res.status(400).json({ message: "ID cuộc trò chuyện không hợp lệ." });
  }
  const otherId = String(new mongoose.Types.ObjectId(otherUserId));
  const listing = await Listing.findById(listingId).select("sellerId address").lean();
  const sellerId = listing?.sellerId.toString();
  if (!sellerId || userId === otherId || (sellerId !== userId && sellerId !== otherId)) {
    return res.status(404).json({ message: "Không tìm thấy cuộc trò chuyện." });
  }
  const conversation = {
    listingId: String(listing._id),
    $or: [
      { senderId: userId, receiverId: otherId },
      { senderId: otherId, receiverId: userId },
    ],
  };
  if (!await Message.exists(conversation)) {
    return res.status(404).json({ message: "Không tìm thấy cuộc trò chuyện." });
  }
  const buyerId = sellerId === userId ? otherId : userId;
  req.pickup = { listing, conversation, sellerId, buyerId, id: `${listing._id}:${buyerId}` };
  next();
});

router.get(scope, async (req, res) => {
  const schedule = await PickupSchedule.findById(req.pickup.id).lean();
  const reminders = schedule?.remindedAt || schedule?.arrivalRemindedAt ? await Message.find({
    ...req.pickup.conversation,
    kind: "pickup_reminder",
    pickupScheduleId: schedule._id,
    pickupRevision: schedule.revision,
  }).select("text createdAt").sort({ createdAt: 1, _id: 1 }).lean() : [];
  res.json({ schedule, reminder: reminders.at(-1) ?? null, reminders });
});

router.post(`${scope}/draft`, async (req, res) => {
  const { messageId } = req.body ?? {};
  if (!mongoose.isObjectIdOrHexString(messageId)) {
    return res.status(400).json({ message: "Cần cung cấp ID tin nhắn hợp lệ." });
  }
  const message = await Message.findOne({ ...req.pickup.conversation, _id: messageId })
    .select("text createdAt kind").lean();
  if (!message || message.kind || !message.text?.trim()) {
    return res.status(404).json({ message: "Không tìm thấy tin nhắn văn bản trong cuộc trò chuyện." });
  }
  try {
    const draft = await draftPickupSchedule(
      message.text.slice(0, 2000), message.createdAt, req.headers.authorization,
    );
    return res.json({
      draft: {
        scheduledAt: draft.scheduledAt,
        address: draft.address || req.pickup.listing.address || null,
        addressSource: draft.address ? "message" : req.pickup.listing.address ? "listing" : null,
      },
    });
  } catch (error) {
    console.error("Pickup schedule draft failed:", error.code || error.name);
    return res.status(502).json({ message: "Chưa tạo được lịch nháp. Bạn có thể nhập ngày giờ và địa chỉ." });
  }
});

function conflict(res) {
  return res.status(409).json({ message: "Lịch đã thay đổi, hết hạn hoặc chưa thể thực hiện thao tác này. Hãy tải lại lịch." });
}

function sendUpdatedSchedule(res, schedule, status = 200) {
  if (!schedule) return conflict(res);
  notifyPickupChanged(schedule);
  return res.status(status).json({ schedule });
}

router.post(scope, async (req, res) => {
  const { scheduledAt, address, revision = 0 } = req.body ?? {};
  const date = parsePickupTime(scheduledAt);
  if (!date || date.getTime() <= Date.now() || typeof address !== "string" ||
      !address.trim() || address.trim().length > 400 || !Number.isSafeInteger(revision) || revision < 0) {
    return res.status(400).json({ message: "Cần ngày giờ trong tương lai (+07:00), địa chỉ và phiên bản lịch hợp lệ." });
  }
  const { id, buyerId, sellerId, listing } = req.pickup;
  const proposal = {
    scheduledAt: date, address: address.trim(), proposedBy: req.userId, status: "proposed",
    remindedAt: null, arrivalRemindedAt: null, remindAt: null,
  };
  if (revision === 0) {
    try {
      const schedule = await PickupSchedule.create({
        ...proposal, _id: id, listingId: listing._id, sellerId, buyerId, revision: 1,
      });
      return sendUpdatedSchedule(res, schedule, 201);
    } catch (error) {
      if (error.code === 11000) return conflict(res);
      throw error;
    }
  }
  const schedule = await PickupSchedule.findOneAndUpdate(
    { _id: id, revision },
    { $set: proposal, $inc: { revision: 1 } },
    { new: true },
  );
  return sendUpdatedSchedule(res, schedule);
});

router.post(`${scope}/confirm`, async (req, res) => {
  const { revision } = req.body ?? {};
  if (!Number.isSafeInteger(revision) || revision < 1) {
    return res.status(400).json({ message: "Cần cung cấp phiên bản lịch hợp lệ." });
  }
  const now = new Date();
  const criteria = { _id: req.pickup.id, revision, status: "proposed" };
  const current = await PickupSchedule.findOne(criteria).select("proposedBy scheduledAt").lean();
  if (!current || current.scheduledAt <= now) return conflict(res);
  if (String(current.proposedBy) === String(req.userId)) {
    return res.status(403).json({ message: "Bên còn lại cần xác nhận lời hẹn." });
  }
  const schedule = await PickupSchedule.findOneAndUpdate(
    criteria,
    {
      $set: { status: "confirmed", remindAt: new Date(current.scheduledAt.getTime() - reminderMs) },
      $inc: { revision: 1 },
    },
    { new: true },
  );
  return sendUpdatedSchedule(res, schedule);
});

router.post(`${scope}/cancel`, async (req, res) => {
  const { revision } = req.body ?? {};
  if (!Number.isSafeInteger(revision) || revision < 1) {
    return res.status(400).json({ message: "Cần cung cấp phiên bản lịch hợp lệ." });
  }
  const schedule = await PickupSchedule.findOneAndUpdate(
    { _id: req.pickup.id, revision, status: { $in: ["proposed", "confirmed"] } },
    { $set: { status: "cancelled", remindAt: null }, $inc: { revision: 1 } },
    { new: true },
  );
  return sendUpdatedSchedule(res, schedule);
});

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error("Pickup schedule request failed:", error.code || error.name);
  return res.status(500).json({ message: "Không thể xử lý lịch thu gom." });
});

module.exports = router;
