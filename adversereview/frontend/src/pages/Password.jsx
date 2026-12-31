import React from "react";
import { request } from "../api/client";

export default function Password({ run, busy, notify }) {
  return (
    <>
      <div className="pagehead">
        <h1>Change password</h1>
      </div>
      <section className="panel">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const { currentPassword, newPassword, repeat } = Object.fromEntries(new FormData(form));
            run(async () => {
              if (newPassword !== repeat) throw new Error("New passwords do not match.");
              await request("/password", "POST", { currentPassword, newPassword });
              form.reset();
              notify("Password changed. Other devices have been signed out.");
            });
          }}
        >
          <label>
            Current password
            <input type="password" name="currentPassword" autoComplete="current-password" required />
          </label>
          <label>
            New password (at least 12 characters)
            <input type="password" name="newPassword" autoComplete="new-password" minLength={12} required />
          </label>
          <label>
            Repeat new password
            <input type="password" name="repeat" autoComplete="new-password" minLength={12} required />
          </label>
          <button className="wide" disabled={busy}>Change password</button>
        </form>
      </section>
    </>
  );
}
