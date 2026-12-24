const Listing = require("../models/Listing");

function isCoordinates(value) {
  return !!value &&
    Number.isFinite(value.lat) && Math.abs(value.lat) <= 90 &&
    Number.isFinite(value.lng) && Math.abs(value.lng) <= 180;
}

function readText(value, name) {
  if (typeof value !== "string" || value.trim().length > 120) {
    throw new RangeError(`${name} phải là chuỗi tối đa 120 ký tự`);
  }
  return value.trim().normalize("NFC");
}

function literalPattern(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function getListingSuggestions(body) {
  const {
    material = "", district = "", address = "", origin,
    radiusKm = 5, minWeightKg = 0, limit = 10,
  } = body || {};
  const materialText = readText(material, "material");
  const districtText = readText(district, "district");
  const addressText = readText(address, "address");
  if (!materialText && !districtText && !addressText && origin === undefined) {
    throw new RangeError("Cần cung cấp loại rác, khu vực, địa chỉ hoặc vị trí");
  }
  if (origin !== undefined && !isCoordinates(origin)) {
    throw new RangeError("Vị trí tìm kiếm không hợp lệ");
  }
  if (!Number.isFinite(radiusKm) || radiusKm <= 0 || radiusKm > 100 ||
      !Number.isFinite(minWeightKg) || minWeightKg < 0 ||
      !Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new RangeError("Bán kính phải trong (0, 100] km, khối lượng từ 0 và limit từ 1 đến 50");
  }

  const materialRegex = new RegExp(literalPattern(materialText), "i");
  const itemFilter = { quantity: { $gte: minWeightKg, $gt: 0 } };
  if (materialText) {
    itemFilter.$or = [
      { wasteTypeName: materialRegex },
      { wasteTypeCategory: materialRegex },
    ];
  }
  const query = { status: "approved", items: { $elemMatch: itemFilter } };
  if (districtText) {
    query.district = new RegExp(`^${literalPattern(districtText)}$`, "i");
  }
  if (addressText) {
    query.address = new RegExp(literalPattern(addressText), "i");
  }

  const pipeline = origin ? [
    {
      $geoNear: {
        near: { type: "Point", coordinates: [origin.lng, origin.lat] },
        key: "pickupLocation",
        distanceField: "distanceMeters",
        maxDistance: radiusKm * 1000,
        spherical: true,
        query,
      },
    },
    { $sort: { distanceMeters: 1, createdAt: -1, _id: 1 } },
  ] : [
    { $match: query },
    { $sort: { createdAt: -1, _id: 1 } },
  ];
  pipeline.push(
    { $limit: limit },
    { $project: { items: 1, district: 1, pickupTime: 1, imageUrl: 1, distanceMeters: 1 } },
  );

  const listings = await Listing.aggregate(pipeline);
  return {
    listings: listings.map((listing) => ({
      listingId: listing._id,
      district: listing.district,
      pickupTime: listing.pickupTime,
      imageUrl: listing.imageUrl,
      distanceKm: listing.distanceMeters == null ? null : Number((listing.distanceMeters / 1000).toFixed(2)),
      items: listing.items.filter((item) =>
        item.quantity > 0 && item.quantity >= minWeightKg &&
        (!materialText || materialRegex.test(item.wasteTypeName || "") ||
          materialRegex.test(item.wasteTypeCategory || "")),
      ).map(({ wasteTypeName, wasteTypeCategory, quantity, pricePerKg }) => ({
        wasteTypeName, wasteTypeCategory, quantity, pricePerKg,
      })),
    })),
  };
}

module.exports = { isCoordinates, getListingSuggestions };
