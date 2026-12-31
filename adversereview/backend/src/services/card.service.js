import mongoose from "mongoose";
import { Card, syncCardCounter } from "../models/Card.js";
import { Counter, Shop } from "../models/Shop.js";
import { shopFields } from "./shop.service.js";
import { fail } from "../middleware/errors.js";
import QRCode from "qrcode";
import JSZip from "jszip";
const qr = (url) =>
  QRCode.toString(url, { type: "svg", margin: 4, errorCorrectionLevel: "M" });
export async function readCard(id) {
  const card = await Card.findById(id).populate("shop").lean();
  if (!card) fail(404, "Card not found.");
  return cardView(card);
}
function cardView(card) {
  const status = !card.enabled
    ? "Disabled"
    : card.shop
      ? "Active"
      : "Unassigned";
  return {
    ...card,
    status,
    url: process.env.PUBLIC_BASE_URL + "/r/" + card.number,
  };
}

export async function createCards(count, shop) {
  if (!Number.isInteger(count) || count < 1 || count > 100)
    fail(400, "Choose between 1 and 100 cards.");
  if (shop !== null && (typeof shop !== "string" || !shop)) fail(400, "Invalid shop.");

  async function insert(session) {
    if (shop) {
      const savedShop = await Shop.findOneAndUpdate(
        { _id: shop, deleting: false }, { $inc: { __v: 1 } }, { session, timestamps: false },
      );
      if (!savedShop) fail(400, "Select an available shop.");
      shopFields(savedShop);
    }
    const counter = await Counter.findByIdAndUpdate("AC", { $inc: { value: count } }, {
      session, upsert: true, returnDocument: "after",
    });
    const docs = Array.from({ length: count }, (_, index) => ({
      number: "AC-" + String(counter.value - count + 1 + index).padStart(4, "0"),
      shop,
    }));
    return Card.insertMany(docs, { session, ordered: true });
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const cards = count === 1 && !shop ? await insert(null) : await mongoose.connection.transaction(insert);
      await Card.populate(cards, "shop");
      return cards.map(card => cardView(card.toObject()));
    } catch (error) {
      if (error.code === 20)
        fail(503, "Batch or assigned creation requires MongoDB Atlas or a local replica set.");
      if (error.code !== 11000) throw error;
      await syncCardCounter();
    }
  }
  fail(409, "Inventory changed during allocation. Retry the batch.");
}

export async function listCards() {
  const inventory = await Card.find().sort({ createdAt: -1, _id: 1 }).populate("shop").lean();
  return inventory.map(cardView);
}

export async function getCardQr(id) {
  const card = await readCard(id);
  return { filename: card.number + ".svg", svg: await qr(card.url) };
}

export async function exportCards(ids) {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 100 ||
    ids.some((id) => typeof id !== "string")
  )
    fail(400, "Select 1–100 cards.");
  const zip = new JSZip();
  const rows = ["card_number,svg_filename,nfc_url"];
  for (const id of new Set(ids)) {
    const card = await readCard(id);
    zip.file(card.number + ".svg", await qr(card.url));
    rows.push([card.number, card.number + ".svg", card.url].join(","));
  }
  zip.file("manifest.csv", rows.join("\r\n") + "\r\n");
  return zip.generateAsync({ type: "nodebuffer" });
}

export async function updateCard(id, { shop, enabled }) {
  const changes = {};
  if (shop !== undefined) {
    if (shop !== null) {
      const record = typeof shop === "string" && await Shop.findOne({ _id: shop, deleting: false }).lean();
      if (!record) fail(400, "Select an available shop.");
      shopFields(record);
    }
    changes.shop = shop;
  }
  if (enabled !== undefined) {
    if (typeof enabled !== "boolean") fail(400, "Invalid enabled flag.");
    changes.enabled = enabled;
  }
  if (!Object.keys(changes).length) fail(400, "No changes supplied.");
  const card = await Card.findByIdAndUpdate(id, changes, {
    runValidators: true,
    returnDocument: "after",
  }).populate("shop").lean();
  if (!card) fail(404, "Card not found.");
  if (shop && !(await Shop.exists({ _id: shop, deleting: false }))) {
    await Card.updateOne({ _id: id, shop }, { shop: null });
    fail(409, "Shop became unavailable. Select another shop.");
  }
  return cardView(card);
}

export async function deleteCard(id) {
  if (!(await Card.findByIdAndDelete(id))) fail(404, "Card not found.");
}

export async function findPrintedCard(value) {
  const number = value.toUpperCase();
  if (!/^AC-\d{4,}$/.test(number)) return null;
  return Card.findOne({ number }).populate("shop", "reviewUrl").lean();
}
