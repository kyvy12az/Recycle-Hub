const User = require("../models/User");
const Listing = require("../models/Listing");
const Order = require("../models/Order");
const Transaction = require("../models/Transaction");

const timezone = "Asia/Ho_Chi_Minh";
const count = { $sum: 1 };
const group = (_id, fields) => ({ $group: { _id, ...fields } });
const byDate = (start, format, fields, date = "$createdAt") => [
  { $match: { [date.slice(1)]: { $gte: start } } },
  group({ $dateToString: { date, format, timezone } }, fields),
];

function periods(now) {
  // Vietnam is UTC+7 year-round. Use UTC arithmetic independent of server timezone.
  const offset = 7 * 3600000;
  const local = new Date(now.getTime() + offset);
  const midnight = (months, day) =>
    new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + months, day) - offset);
  const today = midnight(0, local.getUTCDate());
  const week = midnight(0, local.getUTCDate() - 6);
  const year = midnight(-11, 1);
  const days = Array.from({ length: 7 }, (_, i) =>
    new Date(week.getTime() + offset + i * 86400000).toISOString().slice(0, 10));
  const months = Array.from({ length: 12 }, (_, i) =>
    new Date(midnight(i - 11, 1).getTime() + offset).toISOString().slice(0, 7));
  return { today, week, year, days, months };
}

async function loadStats(now) {
  const { today, week, year, days, months } = periods(now);
  const sale = { $eq: ["$type", "sale"] };
  const [[users], [posts], [orders], [payments]] = await Promise.all([
    User.aggregate([{ $facet: {
      totals: [group(null, { users: count, balance: { $sum: { $ifNull: ["$walletBalance", 50000] } } })],
      monthly: byDate(year, "%Y-%m", { users: count }),
    } }]),
    Listing.aggregate([{ $facet: {
      totals: [group(null, {
        posts: count,
        pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
      })],
      types: [
        { $unwind: "$items" },
        group("$items.wasteTypeName", { value: { $sum: "$items.quantity" } }),
        { $match: { value: { $gt: 0 } } },
        { $sort: { value: -1, _id: 1 } },
      ],
      daily: byDate(week, "%Y-%m-%d", { posts: count }),
      hourly: byDate(today, "%H", { posts: count }),
    } }]),
    Order.aggregate([
      { $match: { status: "completed" } },
      { $project: { kg: { $ifNull: ["$actualWeight", "$estimatedWeight"] }, completedAt: 1 } },
      { $facet: {
        totals: [group(null, { orders: count, kg: { $sum: "$kg" } })],
        monthly: byDate(year, "%Y-%m", { kg: { $sum: "$kg" } }, "$completedAt"),
        daily: byDate(week, "%Y-%m-%d", { kg: { $sum: "$kg" } }, "$completedAt"),
      } },
    ]),
    Transaction.aggregate([
      { $match: { status: "completed", createdAt: { $gte: year, $lte: now } } },
      { $facet: {
        // Count each sale once, but include points credited to both parties.
        monthly: [group({ $dateToString: { date: "$createdAt", format: "%Y-%m", timezone } }, {
          amount: { $sum: { $cond: [sale, "$amount", 0] } },
          points: { $sum: { $max: ["$points", 0] } },
        })],
        hourly: [{ $match: { type: "sale" } }, ...byDate(today, "%H", { sales: count })],
      } },
    ]),
  ]);

  const series = (keys, defaults, ...sources) => keys.map(key => {
    const row = { label: key, ...defaults };
    for (const source of sources) {
      const match = source.find(item => item._id === key);
      if (match) for (const field of Object.keys(defaults)) row[field] = match[field] ?? row[field];
    }
    return row;
  });

  return {
    totals: {
      users: 0, balance: 0, posts: 0, pending: 0, orders: 0, kg: 0,
      ...users.totals[0], ...posts.totals[0], ...orders.totals[0], _id: undefined,
    },
    types: posts.types.map(({ _id, value }) => ({ name: _id || "Khác", value })),
    monthly: series(months, { users: 0, kg: 0, amount: 0, points: 0 }, users.monthly, orders.monthly, payments.monthly),
    daily: series(days, { posts: 0, kg: 0 }, posts.daily, orders.daily),
    hourly: series(Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")), { posts: 0, sales: 0 }, posts.hourly, payments.hourly),
  };
}

exports.getStats = async (req, res) => {
  try {
    res.set("Cache-Control", "no-store").json(await loadStats(new Date()));
  } catch (error) {
    console.error("Admin stats", error);
    res.status(500).json({ message: "Không thể tải thống kê." });
  }
};
