const test = require("node:test");
const assert = require("node:assert/strict");
const { getStats } = require("./controllers/adminStats");

test("stats use Vietnam midnight, zero-fill missing periods and combine sources", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-31T17:00:01Z") });
  const mockAggregate = (name, result) =>
    t.mock.method(require("./models/" + name), "aggregate", async () => [result]);

  mockAggregate("User", { totals: [], monthly: [{ _id: "2027-01", users: 2 }] });
  const listings = mockAggregate("Listing", {
    totals: [], types: [], daily: [{ _id: "2026-12-31", posts: 3 }], hourly: [],
  });
  mockAggregate("Order", { totals: [], daily: [], monthly: [] });
  mockAggregate("Transaction", {
    monthly: [{ _id: "2027-01", amount: 15000, points: 10 }], hourly: [],
  });

  let stats;
  await getStats(null, { set() { return this; }, json(data) { stats = data; } });
  const { hourly } = listings.mock.calls[0].arguments[0][0].$facet;
  assert.equal(hourly[0].$match.createdAt.$gte.toISOString(), "2026-12-31T17:00:00.000Z");
  assert.equal(stats.monthly[0].label, "2026-02");
  assert.deepEqual(stats.monthly.at(-1), { label: "2027-01", users: 2, kg: 0, amount: 15000, points: 10 });
  assert.equal(stats.daily[5].posts, 3);
  assert.deepEqual(stats.daily[6], { label: "2027-01-01", posts: 0, kg: 0 });
  assert.equal(stats.hourly.length, 24);
  assert.ok(stats.hourly.every(h => h.sales === 0 && h.posts === 0));
  assert.equal(stats.totals.balance, 0);
});
