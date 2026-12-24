const cron = require("node-cron");
const { createHash } = require("node:crypto");
const mongoose = require("mongoose");
const Message = require("../models/Message");
const Notification = require("../models/Notification");
const PickupSchedule = require("../models/PickupSchedule");
const { TIME_ZONE } = require("./pickupScheduleDraft");
const { notifyPickupChanged } = require("./pickupScheduleRealtime");

const formatPickupTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric",
});

let standaloneMongo = false;

function reminderId(schedule, recipient, atTime) {
  const prefix = atTime ? "pickup-at-time" : "pickup";
  const hex = createHash("sha256").update(`${prefix}:${schedule.id}:${schedule.revision}:${recipient}`)
    .digest("hex").slice(0, 24);
  return new mongoose.Types.ObjectId(hex);
}

async function writeReminder(schedule, atTime, session) {
  const timestamp = new Date();
  const options = { upsert: true, timestamps: false, ...(session ? { session } : {}) };
  const time = formatPickupTime.format(schedule.scheduledAt);
  const text = atTime ? `Đã đến giờ thu gom theo lịch hẹn lúc ${time}.` : `Sắp đến giờ thu gom lúc ${time}.`;
  // Each revision has stable document IDs so a partial write can safely be retried.
  await Message.updateOne({ _id: reminderId(schedule, "message", atTime) }, {
    $setOnInsert: {
      kind: "pickup_reminder",
      pickupScheduleId: schedule.id,
      pickupRevision: schedule.revision,
      listingId: schedule.listingId,
      senderId: schedule.sellerId,
      receiverId: schedule.buyerId,
      text,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  }, options);
  for (const userId of [schedule.sellerId, schedule.buyerId]) {
    await Notification.updateOne({ _id: reminderId(schedule, String(userId), atTime) }, {
      $setOnInsert: {
        type: "pickup_reminder",
        userId,
        listingId: schedule.listingId,
        title: atTime ? "Đã đến giờ thu gom" : "Nhắc lịch thu gom",
        message: text,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    }, options);
  }
}

async function deliverCandidate(criteria, field, atTime) {
  const markDelivered = { $set: { [field]: new Date() } };
  if (!standaloneMongo) {
    try {
      return await mongoose.connection.transaction(async session => {
        const schedule = await PickupSchedule.findOneAndUpdate(
          criteria, markDelivered, { session, returnDocument: "after" },
        );
        if (schedule) await writeReminder(schedule, atTime, session);
        return schedule;
      });
    } catch (error) {
      if (error.code !== 20 || !error.message.includes("Transaction numbers are only allowed")) throw error;
      standaloneMongo = true;
    }
  }

  const schedule = await PickupSchedule.findOne(criteria);
  if (!schedule) return null;
  await writeReminder(schedule, atTime);
  const result = await PickupSchedule.updateOne(criteria, markDelivered);
  return result.modifiedCount ? schedule : null;
}

async function deliverDueReminders(scheduleId) {
  const now = new Date();
  const arrivalsSince = new Date(now.getTime() - 30 * 60 * 1000);
  const stages = [
    { field: "remindedAt", atTime: false, criteria: { remindAt: { $lte: now }, scheduledAt: { $gt: now } } },
    { field: "arrivalRemindedAt", atTime: true, criteria: { scheduledAt: { $gte: arrivalsSince, $lte: now } } },
  ];
  for (const { field, atTime, criteria } of stages) {
    const due = { status: "confirmed", [field]: null, ...criteria };
    const candidates = await PickupSchedule.find(scheduleId ? { ...due, _id: scheduleId } : due)
      .select("revision").sort({ scheduledAt: 1 }).limit(100).lean();
    for (const candidate of candidates) {
      const delivered = await deliverCandidate({
        ...due, ...(!atTime ? { scheduledAt: { $gt: new Date() } } : {}),
        _id: candidate._id, revision: candidate.revision,
      }, field, atTime);
      if (delivered) notifyPickupChanged(delivered);
    }
  }
}

function initializePickupReminderJob() {
  let running = false;
  return cron.schedule("* * * * *", async () => {
    if (running) return;
    running = true;
    try {
      await deliverDueReminders();
    } catch (error) {
      console.error("Pickup reminders failed:", error.code || error.name);
    } finally {
      running = false;
    }
  });
}

module.exports = { deliverDueReminders, initializePickupReminderJob };
