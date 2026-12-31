import { Counter, Shop } from "../models/Shop.js";
import { Card } from "../models/Card.js";
import { fail } from "../middleware/errors.js";

// Any web link is allowed. Other schemes (javascript:, data:) are refused.
function webLink(value) {
  const invalid = "Enter a valid web link, for example https://example.com";
  let text = value;
  if (!/^https?:\/\//i.test(text)) {
    if (!/^[^\s/:@?#]+\.[^\s/:@?#]+(:\d+)?([/?#]|$)/.test(text)) fail(400, invalid);
    text = "https://" + text;
  }
  let url;
  try {
    url = new URL(text);
  } catch {
    fail(400, invalid);
  }
  if (url.username || url.password || url.href.length > 2048) fail(400, invalid);
  return url.href;
}

export function shopFields(input = {}) {
  const fields = {};
  for (const key of ["name", "address", "reviewUrl"]) {
    const value = input[key] ?? "";
    if (typeof value !== "string" || value.length > 2048)
      fail(400, "Invalid " + key);
    fields[key] = value.trim();
  }
  if (!fields.name) fail(400, "Enter a shop name.");
  fields.reviewUrl = webLink(fields.reviewUrl);
  return fields;
}

async function withCards(shop) {
  return {
    ...shop,
    cards: await Card.find({ shop: shop._id }).sort({ _id: 1 }).lean(),
  };
}

export async function listShops() {
  return Shop.find().sort({ createdAt: -1 }).lean();
}

export async function createShop(fields) {
  const counter = await Counter.findByIdAndUpdate("SH", { $inc: { value: 1 } }, {
    upsert: true, returnDocument: "after",
  });
  const id = "SH-" + String(counter.value).padStart(4, "0");
  return Shop.create({ _id: id, ...fields });
}

export async function getShop(id) {
  const shop = await Shop.findById(id).lean();
  if (!shop) fail(404, "Shop not found.");
  return withCards(shop);
}

export async function updateShop(id, fields) {
  const shop = await Shop.findOneAndUpdate({ _id: id, deleting: false }, fields, {
    returnDocument: "after", runValidators: true,
  }).lean();
  if (!shop) fail(404, "Shop unavailable.");
  return withCards(shop);
}

export async function deleteShop(id) {
  // Gate new assignments before checking existing cards. Retrying completes an interrupted delete.
  if (!(await Shop.findByIdAndUpdate(id, { deleting: true })))
    fail(404, "Shop not found.");
  if (await Card.exists({ shop: id })) {
    await Shop.updateOne({ _id: id }, { deleting: false });
    fail(409, "Unassign or reassign this shop’s cards before deleting it.");
  }
  await Shop.deleteOne({ _id: id, deleting: true });
}
