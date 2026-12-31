import bcrypt from "bcryptjs";
import { createHash } from "node:crypto";
import { Admin } from "../models/Admin.js";
import { fail } from "../middleware/errors.js";

export const fingerprint = (value) => createHash("sha256").update(value).digest("hex");

// A changed password wins over ADMIN_PASSWORD_HASH. Setting a new env hash
// overrides it again, which is the recovery path for a forgotten password.
export async function currentHash() {
  const initial = process.env.ADMIN_PASSWORD_HASH;
  const saved = await Admin.findById("admin").lean();
  return saved?.envKey === fingerprint(initial) ? saved.passwordHash : initial;
}

export async function matches(password, hash) {
  return (
    typeof password === "string" &&
    Buffer.byteLength(password) <= 72 &&
    bcrypt.compare(password, hash)
  );
}

export async function setPassword(currentPassword, newPassword) {
  if (!(await matches(currentPassword, await currentHash())))
    fail(400, "Current password is incorrect.");
  if (
    typeof newPassword !== "string" ||
    newPassword.length < 12 ||
    Buffer.byteLength(newPassword) > 72
  )
    fail(400, "New password needs at least 12 characters (at most 72 bytes).");
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await Admin.updateOne(
    { _id: "admin" },
    { passwordHash, envKey: fingerprint(process.env.ADMIN_PASSWORD_HASH) },
    { upsert: true },
  );
  return passwordHash;
}
