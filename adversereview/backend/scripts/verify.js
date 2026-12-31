import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import JSZip from "jszip";
import { Resvg } from "@resvg/resvg-js";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { startTestReplica } from "./test-replica.js";
import { verifyBrowser } from "./verify-browser.js";

// Always use a disposable local database, regardless of production credentials in .env.
const database = "adverse_verify_" + randomUUID().replaceAll("-", "");
const password = randomUUID();
const replica = await startTestReplica();
const socket = createServer();
socket.listen(0, "127.0.0.1");
await once(socket, "listening");
const port = socket.address().port;
await new Promise(resolve => socket.close(resolve));
const base = "http://localhost:" + port;
Object.assign(process.env, {
  MONGODB_URI: "mongodb://" + replica.host + "/" + database + "?replicaSet=test",
  NODE_ENV: "test",
  PORT: String(port),
  PUBLIC_BASE_URL: base,
  ADMIN_FRONTEND_ORIGIN: "https://admin.example.test",
  ADMIN_PASSWORD_HASH: await bcrypt.hash(password, 10),
  SESSION_SECRET: randomUUID(),
});
let server;
async function start() {
  server = spawn(process.execPath, ["src/server.js"], { stdio: ["ignore", "pipe", "inherit"] });
  for await (const data of server.stdout) {
    if (String(data).includes("listening on port")) return;
  }
  throw new Error("Test server failed to start");
}
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode) return;
  const done = once(server, "exit");
  server.kill();
  await done;
}
let cookie = "";
function call(path, method = "GET", body, extra = {}) {
  return fetch(base + path, {
    method,
    redirect: "manual",
    headers: {
      Origin: process.env.PUBLIC_BASE_URL,
      Cookie: cookie,
      "Content-Type": "application/json",
      ...extra,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function expect(path, method, body, status) {
  const res = await call(path, method, body);
  assert.equal(res.status, status, method + " " + path);
  return res;
}
async function json(path, method, body, status) {
  return (await expect(path, method, body, status)).json();
}
const log = (message) => console.log("PASS " + message);
try {
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const cards = db.collection("cards");
  const shops = db.collection("shops");
  await cards.insertOne({ _id: "AC-0100", enabled: true, createdAt: new Date(), updatedAt: new Date() });
  const { initializeCards } = await import("../src/models/Card.js");
  await cards.insertOne({ _id: "conflict-fixture", number: "AC-0100" });
  await assert.rejects(initializeCards, /(?=.*AC-0100)(?=.*conflict-fixture)/);
  assert.equal(await cards.countDocuments(), 2);
  await cards.deleteOne({ _id: "conflict-fixture" });
  await start();
  assert.deepEqual(await json("/health", "GET", undefined, 200), {
    status: "ok",
  });
  log("public health");
  const login = await call("/api/login", "POST", { password }, { Origin: process.env.ADMIN_FRONTEND_ORIGIN });
  assert.equal(login.status, 204);
  cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await cards.findOne({ _id: "AC-0100" })).number, "AC-0100");
  assert.ok((await cards.indexes()).some(index => index.key.number === 1 && index.unique));
  await expect("/r/AC-0100", "GET", undefined, 200);
  await expect("/api/cards/AC-0100", "DELETE", undefined, 204);
  assert.match(login.headers.get("set-cookie"), /HttpOnly/);
  assert.equal(
    (
      await call(
        "/api/cards",
        "POST",
        { count: 1 },
        { Origin: "https://example.invalid" },
      )
    ).status,
    403,
  );
  const fields = { name: "Test shop", address: "Test street", link: "https://g.page/r/example/review" };
  const create = (count) => json("/api/cards", "POST", { count }, 201);
  const save = (card, changes, status = 200) => expect("/api/cards/" + card._id, "PATCH", changes, status);
  const remove = card => expect("/api/cards/" + card._id, "DELETE", undefined, 204);
  const [first] = await create(1);
  const [second] = await create(1);
  await save(first, fields);
  const one = first.number, two = second.number;
  const path = "/api/cards/" + first._id, publicPath = "/r/" + one;
  const card = await json(path, "GET", undefined, 200);
  const stored = await cards.findOne({ _id: first._id });
  assert.equal(stored.link, fields.link);
  assert.equal(stored.number, "AC-0101");
  assert.ok(stored.createdAt instanceof Date && stored.updatedAt instanceof Date);
  const svg = await (await expect(path + "/qr", "GET", undefined, 200)).text();
  const png = PNG.sync.read(
    new Resvg(svg, { fitTo: { mode: "width", value: 512 } }).render().asPng(),
  );
  assert.equal(jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data, card.url);
  assert.equal(card.url, process.env.PUBLIC_BASE_URL + publicPath);
  const zip = await JSZip.loadAsync(
    await (
      await expect("/api/cards/export", "POST", { ids: [first._id, second._id] }, 200)
    ).arrayBuffer(),
  );
  assert.equal(await zip.file(one + ".svg").async("string"), svg);
  assert.ok(zip.file(two + ".svg"));
  assert.match(
    await zip.file("manifest.csv").async("string"),
    new RegExp(one + "," + one + "\\.svg," + card.url),
  );
  log("create cards, decode SVG against NFC URL, inspect ZIP and CSV");
  const active = await expect(publicPath, "GET", undefined, 302);
  assert.equal(active.headers.get("Location"), fields.link);
  assert.equal(active.headers.get("Cache-Control"), "no-store");
  fields.link = "https://search.google.com/local/writereview?placeid=test123";
  fields.name = "New shop name";
  await save(first, fields);
  await stop();
  await start();
  const edited = await json(path, "GET", undefined, 200);
  assert.equal(edited.name, fields.name);
  assert.equal(edited.link, fields.link);
  assert.equal(edited.address, fields.address);
  assert.equal((await expect(publicPath, "GET", undefined, 302)).headers.get("Location"), fields.link);
  assert.match(
    await (await expect("/r/" + two, "GET", undefined, 200)).text(),
    new RegExp("/admin/cards/" + second._id),
  );
  await save(first, { enabled: false });
  assert.match(await (await expect(publicPath, "GET", undefined, 200)).text(), /currently inactive/);
  log("assignment, updated redirect, unassigned and disabled states");

  // A card saved by the previous version only references a shop record.
  await shops.insertOne({ _id: "SH-0001", name: "Old shop", address: "Old street", reviewUrl: "https://g.page/r/old/review" });
  await cards.updateOne({ _id: second._id }, { $set: { shop: "SH-0001" } });
  const old = await json("/api/cards/" + second._id, "GET", undefined, 200);
  assert.deepEqual([old.name, old.address, old.status], ["Old shop", "Old street", "Active"]);
  assert.equal((await expect("/r/" + two, "GET", undefined, 302)).headers.get("Location"), "https://g.page/r/old/review");
  assert.equal((await cards.findOne({ _id: second._id })).link, undefined);
  await save(second, { name: "", link: "", address: "" });
  await expect("/r/" + two, "GET", undefined, 200);
  log("old shop-linked cards keep working and can be cleared");

  const numbers = (batch) => batch.map((c) => c.number);
  const more = await create(3);
  assert.deepEqual(numbers(more), ["AC-0103", "AC-0104", "AC-0105"]);
  await Promise.all([second, ...more].map(remove));
  const later = await create(3);
  assert.deepEqual(numbers(later), ["AC-0106", "AC-0107", "AC-0108"]);
  const [fifth] = await create(1);
  const [sixth] = await create(1);
  await expect("/api/cards/" + second._id, "DELETE", undefined, 404);
  await Promise.all([later[0], later[2], fifth].map(remove));
  const gaps = await create(4);
  assert.deepEqual(numbers(gaps), ["AC-0111", "AC-0112", "AC-0113", "AC-0114"]);
  await expect("/r/" + second.number, "GET", undefined, 404);
  await save(sixth, fields);
  await expect(path, "DELETE", undefined, 204);
  await expect(publicPath, "GET", undefined, 404);
  assert.equal(await cards.findOne({ _id: first._id }), null);
  const before = await cards.countDocuments();
  await db.command({ collMod: "cards", validator: { number: { $ne: "AC-0116" } } });
  await expect("/api/cards", "POST", { count: 2 }, 500);
  assert.equal(await cards.countDocuments(), before);
  await db.command({ collMod: "cards", validator: {} });
  const batches = await Promise.all(Array.from({ length: 4 }, () => create(2)));
  assert.ok(batches.every(batch => batch.length === 2));
  assert.equal(new Set(batches.flat().map(c => c.number)).size, 8);
  assert.equal(await cards.countDocuments(), before + 8);
  await expect(path, "DELETE", undefined, 404);
  log("restart persistence, numbers never reused, stale deletion and atomic rollback");
  for (const [given, saved] of [
    ["instagram.com/adverse", "https://instagram.com/adverse"],
    ["http://example.org/a?b=1#c", "http://example.org/a?b=1#c"],
  ])
    assert.equal((await (await save(gaps[0], { name: "Link", address: "Road", link: given })).json()).link, saved);
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "mailto:a@b.com", "hello", "https://u:p@example.com", ""])
    await save(gaps[0], { name: "Link", address: "Road", link: bad }, 400);
  await save(gaps[0], { name: "Link", address: " ", link: "https://example.org" }, 400);
  await save(gaps[0], { name: "Link", link: "https://example.org" }, 400);
  const lower = await expect("/r/" + sixth.number.toLowerCase(), "GET", undefined, 302);
  assert.equal(lower.headers.get("Location"), fields.link);
  assert.equal(lower.headers.get("X-Frame-Options"), "DENY");
  log("any web link accepted, unsafe schemes refused, lowercase scan works");

  const newPassword = randomUUID();
  const change = (currentPassword, next, status) =>
    expect("/api/password", "POST", { currentPassword, newPassword: next }, status);
  const signIn = async (value, status) => {
    const res = await call("/api/login", "POST", { password: value }, { Cookie: "" });
    assert.equal(res.status, status);
    return res.headers.get("set-cookie")?.split(";")[0];
  };
  const otherDevice = await signIn(password, 204);
  await change("wrong password", newPassword, 400);
  await change(password, "short", 400);
  const changed = await change(password, newPassword, 204);
  cookie = changed.headers.get("set-cookie").split(";")[0];
  await expect("/api/session", "GET", undefined, 200);
  assert.equal((await call("/api/session", "GET", undefined, { Cookie: otherDevice })).status, 401);
  await signIn(password, 401);
  await stop();
  await start();
  cookie = await signIn(newPassword, 204);
  const initialHash = process.env.ADMIN_PASSWORD_HASH;
  process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash(password, 10);
  await stop();
  await start();
  await expect("/api/session", "GET", undefined, 401);
  await signIn(newPassword, 401);
  process.env.ADMIN_PASSWORD_HASH = initialHash;
  await stop();
  await start();
  cookie = await signIn(newPassword, 204);
  log("password change, other sessions signed out, env hash recovery");
  await verifyBrowser(base, newPassword, sixth, cards);
  await stop();
  await start();
  cookie = await signIn("browser-changed-password", 204);
  await expect("/r/" + sixth.number, "GET", undefined, 404);
  await expect("/api/cards/" + sixth._id, "GET", undefined, 404);
  await expect("/api/logout", "POST", {}, 204);
  for (const [p, m, b] of [
    ["/api/cards", "POST", {}],
    [path, "PATCH", { enabled: true }],
    [path, "DELETE"],
    [path + "/qr", "GET"],
    ["/api/cards/export", "POST", { ids: [two] }],
  ])
    await expect(p, m, b, 401);
  log(
    "concurrent unique IDs, deleted URLs, expired login access including exports",
  );
} finally {
  await stop();
  if (mongoose.connection.name === database)
    await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await replica.stop();
}
