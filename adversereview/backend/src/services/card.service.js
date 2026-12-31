import mongoose from "mongoose";
import { Card, Counter, syncCardCounter } from "../models/Card.js";
import { fail } from "../middleware/errors.js";
import QRCode from "qrcode";
import JSZip from "jszip";
const qr = (url) =>
  QRCode.toString(url, { type: "svg", margin: 4, errorCorrectionLevel: "M" });

// Older cards point at a record in "shops". Until such a card is saved again,
// its name and link are read from there. Nothing in the database is rewritten.
async function fillFromShops(cards) {
  const old = cards.filter((card) => card.link === undefined && card.shop);
  if (!old.length) return cards;
  const shops = await mongoose.connection.db
    .collection("shops")
    .find({ _id: { $in: old.map((card) => card.shop) } })
    .toArray();
  const byId = new Map(shops.map((shop) => [shop._id, shop]));
  for (const card of old) {
    const shop = byId.get(card.shop);
    if (!shop) continue;
    card.name = shop.name;
    card.link = shop.reviewUrl;
    card.address = shop.address;
  }
  return cards;
}

function cardView({ _id, number, name = "", link = "", address = "", enabled, createdAt }) {
  return {
    _id,
    number,
    name,
    link,
    address,
    enabled,
    createdAt,
    status: !enabled ? "Disabled" : link ? "Active" : "Unassigned",
    url: process.env.PUBLIC_BASE_URL + "/r/" + number,
  };
}

async function view(card) {
  if (!card) fail(404, "Card not found.");
  await fillFromShops([card]);
  return cardView(card);
}

export async function readCard(id) {
  return view(await Card.findById(id).lean());
}

export async function createCards(count) {
  if (!Number.isInteger(count) || count < 1 || count > 100)
    fail(400, "Choose between 1 and 100 cards.");

  async function insert(session) {
    const counter = await Counter.findByIdAndUpdate("AC", { $inc: { value: count } }, {
      session, upsert: true, returnDocument: "after",
    });
    const docs = Array.from({ length: count }, (_, index) => ({
      number: "AC-" + String(counter.value - count + 1 + index).padStart(4, "0"),
    }));
    return Card.insertMany(docs, { session, ordered: true });
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const cards = count === 1 ? await insert(null) : await mongoose.connection.transaction(insert);
      return cards.map((card) => cardView(card.toObject()));
    } catch (error) {
      if (error.code === 20)
        fail(503, "Batch creation requires MongoDB Atlas or a local replica set.");
      if (error.code !== 11000) throw error;
      await syncCardCounter();
    }
  }
  fail(409, "Inventory changed during allocation. Retry the batch.");
}

export async function listCards() {
  const cards = await Card.find().sort({ createdAt: -1, _id: 1 }).lean();
  return (await fillFromShops(cards)).map(cardView);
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

export async function updateCard(id, { name, link, address, enabled }) {
  const changes = {};
  if (name !== undefined || link !== undefined || address !== undefined) {
    if (
      typeof name !== "string" || typeof link !== "string" || typeof address !== "string" ||
      name.length > 200 || link.length > 2048 || address.length > 500
    )
      fail(400, "Enter a shop name, address and link.");
    Object.assign(changes, { name: name.trim(), link: link.trim(), address: address.trim() });
    // All empty removes the shop from the card.
    if (changes.name || changes.link || changes.address) {
      if (!changes.name) fail(400, "Enter a shop name.");
      if (!changes.address) fail(400, "Enter the shop address.");
      changes.link = webLink(changes.link);
    }
  }
  if (enabled !== undefined) {
    if (typeof enabled !== "boolean") fail(400, "Invalid enabled flag.");
    changes.enabled = enabled;
  }
  if (!Object.keys(changes).length) fail(400, "No changes supplied.");
  return view(await Card.findByIdAndUpdate(id, changes, {
    runValidators: true,
    returnDocument: "after",
  }).lean());
}

export async function deleteCard(id) {
  if (!(await Card.findByIdAndDelete(id))) fail(404, "Card not found.");
}

export async function findPrintedCard(value) {
  const number = value.toUpperCase();
  if (!/^AC-\d{4,}$/.test(number)) return null;
  const card = await Card.findOne({ number }).lean();
  if (card) await fillFromShops([card]);
  return card;
}
