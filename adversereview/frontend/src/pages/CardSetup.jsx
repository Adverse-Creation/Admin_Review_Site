import React, { useEffect, useState } from "react";
import { request } from "../api/client";

export default function CardSetup({ id, run, busy, notify }) {
  const path = "/cards/" + encodeURIComponent(id);
  const [card, setCard] = useState(),
    [name, setName] = useState(""),
    [link, setLink] = useState(""),
    [address, setAddress] = useState(""),
    [error, setError] = useState("");
  function show(item) {
    setCard(item);
    setName(item.name);
    setLink(item.link);
    setAddress(item.address);
  }
  useEffect(() => {
    run(async () => show(await request(path)));
  }, [id]);
  if (!card) return <a className="back" href="/admin">← Back to cards</a>;
  async function update(changes, message) {
    show(await request(path, "PATCH", changes));
    notify(message);
  }
  const unchanged = name === card.name && link === card.link && address === card.address;
  return (
    <>
      <a className="back" href="/admin">← All cards</a>
      <div className="pagehead">
        <h1>{card.number}</h1>
        <em data-status={card.status}>
          {card.status === "Unassigned" ? "Not set up" : card.status}
        </em>
      </div>

      {!card.enabled && (
        <div className="warn">
          <span>This card is off. Scanning it does not open any link.</span>
          <button disabled={busy} onClick={() => run(() => update({ enabled: true }, "Card turned on."))}>
            Turn on
          </button>
        </div>
      )}

      <section className="panel">
        {card.link ? (
          <>
            <p className="muted">Scanning this card opens</p>
            <a className="destination" href={card.link} target="_blank" rel="noreferrer">
              {card.link}
            </a>
          </>
        ) : (
          <h2>Where should this card go?</h2>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError("");
            if (card.status === "Active" && link !== card.link &&
              !confirm("Change the destination of this active printed card?")) return;
            run(() => update({ name, link, address }, "Saved."), setError);
          }}
        >
          <label>
            Shop name
            <input value={name} maxLength={200} required onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Shop address
            <input value={address} maxLength={500} required onChange={(e) => setAddress(e.target.value)} />
          </label>
          <label>
            Redirect link
            <input value={link} maxLength={2048} required inputMode="url"
              placeholder="Paste the link to open on scan" onChange={(e) => setLink(e.target.value)} />
          </label>
          {error && <p className="notice" role="alert">{error}</p>}
          <button className="wide" disabled={busy || unchanged}>Save</button>
        </form>
      </section>

      <section className="panel qr">
        <img src={"/api" + path + "/qr"} alt={"QR code for " + card.number} width="160" height="160" />
        <div>
          <h2>QR &amp; NFC</h2>
          <p className="url">{card.url}</p>
          <div className="actions">
            <a className="button" href={"/api" + path + "/qr"} download>Download QR</a>
            <button
              className="secondary"
              onClick={() =>
                run(async () => {
                  await navigator.clipboard.writeText(card.url);
                  notify("NFC URL copied.");
                })
              }
            >
              Copy NFC URL
            </button>
            <a className="button secondary" href={card.url} target="_blank" rel="noreferrer">
              Test card ↗
            </a>
          </div>
          <p className="muted">For NFC, write this address as a URL record in your NFC app.</p>
        </div>
      </section>

      <details className="panel">
        <summary>More options</summary>
        {card.link && (
          <div className="option">
            <p><strong>Remove link</strong><br /><span className="muted">The card becomes blank again.</span></p>
            <button className="secondary" disabled={busy}
              onClick={() => {
                if (confirm("Remove the shop and link from " + card.number + "?"))
                  run(() => update({ name: "", link: "", address: "" }, "Link removed."));
              }}>
              Remove link
            </button>
          </div>
        )}
        {card.enabled && (
          <div className="option">
            <p><strong>Turn card off</strong><br /><span className="muted">You can turn it on again any time.</span></p>
            <button className="secondary" disabled={busy}
              onClick={() => run(() => update({ enabled: false }, "Card turned off."))}>
              Disable card
            </button>
          </div>
        )}
        <div className="option">
          <p><strong>Delete card</strong><br /><span className="muted">Permanent. The printed card stops working.</span></p>
          <button
            className="danger"
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  "Permanently delete " + card.number +
                    "? Its printed QR and NFC will stop working and the number will not be used again. To pause a card, use Disable.",
                )
              )
                run(async () => {
                  await request(path, "DELETE");
                  location.assign("/admin");
                });
            }}
          >
            Delete permanently
          </button>
        </div>
      </details>
    </>
  );
}
