import { fail } from "../middleware/errors.js";
import { currentHash, fingerprint, matches, setPassword } from "../services/password.service.js";

function startSession(req, res, next, hash) {
  req.session.regenerate((error) => {
    if (error) return next(error);
    req.session.admin = fingerprint(hash);
    req.session.save((error) => (error ? next(error) : res.sendStatus(204)));
  });
}

export async function login(req, res, next) {
  const hash = await currentHash();
  if (!(await matches(req.body?.password, hash))) {
    console.warn("Failed login from", req.ip);
    fail(401, "Incorrect password.");
  }
  startSession(req, res, next, hash);
}

export async function changePassword(req, res, next) {
  const { currentPassword, newPassword } = req.body || {};
  startSession(req, res, next, await setPassword(currentPassword, newPassword));
}

export function logout(req, res, next) {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie("adverse.sid", { path: "/" }).sendStatus(204);
  });
}
