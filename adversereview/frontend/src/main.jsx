import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { request } from "./api/client";
import Cards from "./pages/Cards";
import CardSetup from "./pages/CardSetup";
import Login from "./pages/Login";
import Password from "./pages/Password";
import "./style.css";

function App() {
  const running = useRef(false);
  const [auth, setAuth] = useState(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const parts = location.pathname.split("/");
  const screen = parts[2] === "password" ? "password" : "cards",
    id = parts[2] === "cards" ? parts[3] : undefined;
  useEffect(() => {
    const out = () => setAuth(false);
    window.addEventListener("signedout", out);
    const refreshRestoredPage = (event) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener("pageshow", refreshRestoredPage);
    request("/session")
      .then(() => setAuth(true))
      .catch((error) => {
        setAuth(false);
        if (error.message !== "Sign in to continue.") setMessage(error.message);
      });
    return () => {
      window.removeEventListener("signedout", out);
      window.removeEventListener("pageshow", refreshRestoredPage);
    };
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 6000);
    return () => clearTimeout(timer);
  }, [message]);
  async function run(action, onError = setMessage) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      onError(error.message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const props = { run, busy, notify: setMessage, id };
  const tab = (name, href, label) => (
    <a href={href} className={screen === name ? "current" : ""}
      aria-current={screen === name ? "page" : undefined}>
      {label}
    </a>
  );
  return (
    <>
      {auth && (
        <header>
          <div className="bar">
            <a className="brand" href="/admin" aria-label="Adverse Creation home">
              <b className="mark" aria-hidden="true">A</b>
              <span>Adverse</span>
            </a>
            <nav>
              {tab("cards", "/admin", "Cards")}
              {tab("password", "/admin/password", "Password")}
            </nav>
            <button
              className="ghost"
              onClick={() =>
                run(async () => {
                  await request("/logout", "POST");
                  setAuth(false);
                })
              }
            >
              Sign out
            </button>
          </div>
        </header>
      )}
      <main>
        {message && (
          <div className="toast" role="status">
            <span>{message}</span>
            <button aria-label="Close message" onClick={() => setMessage("")}>×</button>
          </div>
        )}
        {auth === null ? (
          <p className="empty">Loading…</p>
        ) : !auth ? (
          <Login run={run} busy={busy} onLogin={() => setAuth(true)} />
        ) : screen === "password" ? (
          <Password {...props} />
        ) : id ? (
          <CardSetup key={id} {...props} />
        ) : (
          <Cards {...props} />
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
