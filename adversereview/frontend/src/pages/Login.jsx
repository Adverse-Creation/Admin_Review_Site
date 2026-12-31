import React from "react";
import { request } from "../api/client";

export default function Login({ run, busy, onLogin }) {
  return (
    <section className="panel login">
      <b className="mark big" aria-hidden="true">A</b>
      <h1>Adverse Card Manager</h1>
      <p className="muted">Sign in to manage your review cards.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const password = new FormData(e.currentTarget).get("password");
          run(async () => {
            await request("/login", "POST", { password });
            onLogin();
          });
        }}
      >
        <label>
          Admin password
          <input type="password" name="password" autoComplete="current-password" required autoFocus />
        </label>
        <button className="wide" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </section>
  );
}
