import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
const { Schema, model } = mongoose;
export const Counter = model("Counter", new Schema({ _id: String, value: Number }));
export const Card = model(
  "Card",
  new Schema(
    {
      _id: { type: String, default: randomUUID },
      number: { type: String, required: true, immutable: true, unique: true },
      name: String,
      link: String,
      address: String,
      // Read only: cards saved before name/link moved onto the card.
      shop: String,
      enabled: { type: Boolean, default: true },
    },
    { timestamps: true, autoIndex: false },
  ),
);
// The counter only moves forward, so a deleted card's number is never issued again.
export async function syncCardCounter() {
  const numbers = await Card.distinct("number");
  const highest = numbers.reduce((max, n) => Math.max(max, Number(/^AC-(\d+)$/.exec(n)?.[1] ?? 0)), 0);
  await Counter.updateOne({ _id: "AC" }, { $max: { value: highest } }, { upsert: true });
}
// Legacy cards keep their original _id. Only new cards use opaque record IDs.
export async function initializeCards() {
  await Card.init();
  const conflicts = await Card.collection.aggregate([
    { $group: { _id: { $ifNull: ["$number", "$_id"] }, ids: { $push: "$_id" }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
  ]).toArray();
  if (conflicts.length)
    throw new Error("Conflicting printed card numbers: " + JSON.stringify(conflicts));
  await Card.collection.updateMany({ number: null }, [{ $set: { number: "$_id" } }]);
  await Card.createIndexes();
  await Counter.init();
  await syncCardCounter();
}
