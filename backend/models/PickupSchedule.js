const mongoose = require("mongoose");

const pickupScheduleSchema = new mongoose.Schema({
  _id: String,
  listingId: { type: mongoose.Schema.Types.ObjectId, required: true },
  sellerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  buyerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  proposedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
  scheduledAt: { type: Date, required: true },
  address: { type: String, required: true, maxlength: 400 },
  status: { type: String, enum: ["proposed", "confirmed", "cancelled"], required: true },
  revision: { type: Number, required: true },
  remindAt: Date,
  remindedAt: Date,
  arrivalRemindedAt: Date,
}, { timestamps: true, collection: "pickup_schedules" });

pickupScheduleSchema.index({ status: 1, remindedAt: 1, remindAt: 1 });
pickupScheduleSchema.index({ status: 1, arrivalRemindedAt: 1, scheduledAt: 1 });

module.exports = mongoose.model("PickupSchedule", pickupScheduleSchema);
