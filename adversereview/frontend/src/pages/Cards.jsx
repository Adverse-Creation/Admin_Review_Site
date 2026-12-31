import React, { useEffect, useState } from "react";
import { request, download } from "../api/client";

const filters = [
  ["All", "All"],
  ["Unassigned", "Not set up"],
  ["Active", "Active"],
  ["Disabled", "Disabled"],
];

export default function Cards({ run, busy, notify }) {
  const [cards, setCards] = useState([]),
    [selected, select] = useState([]),
    [filter, setFilter] = useState("All"),
    [query, search] = useState("");
  const refresh = async () => setCards(await request("/cards"));
  useEffect(() => {
    run(refresh);
  }, []);
  function toggle(id) {
    select((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }
  const term = query.trim().toLowerCase();
  const visible = cards.filter((card) =>
    (filter === "All" || card.status === filter) &&
    (card.number.toLowerCase().includes(term) ||
      card.name.toLowerCase().includes(term) ||
      card.address.toLowerCase().includes(term)),
  );
  const allSelected = visible.length > 0 && visible.every((c) => selected.includes(c._id));
  function toggleAll() {
    const ids = visible.map((c) => c._id);
    select((prev) =>
      allSelected
        ? prev.filter((id) => !ids.includes(id))
        : [...new Set([...prev, ...ids])],
    );
  }
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Cards</h1>
          <p className="muted">Make cards, print their QR, then tap a card to add its link.</p>
        </div>
      </div>

      <section className="panel create">
        <div>
          <h2>Make new cards</h2>
          <p className="muted">Up to 100 at a time. They stay selected for download.</p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const count = Number(new FormData(e.currentTarget).get("count"));
            run(async () => {
              const created = await request("/cards", "POST", { count });
              select(created.map((card) => card._id));
              setFilter("All");
              search("");
              await refresh();
              notify(created.length + " blank card(s) created and selected.");
            });
          }}
        >
          <label>
            Batch size
            <input name="count" type="number" min="1" max="100" defaultValue="1" required />
          </label>
          <button disabled={busy}>Create batch</button>
        </form>
      </section>

      <input
        type="search"
        aria-label="Search cards"
        placeholder="Search card number, shop name or address"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <div className="chips" role="group" aria-label="Filter cards">
        {filters.map(([value, label]) => (
          <button
            key={value}
            className={filter === value ? "chip on" : "chip"}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
            <small>{value === "All" ? cards.length : cards.filter((c) => c.status === value).length}</small>
          </button>
        ))}
      </div>

      {visible.length > 0 && (
        <label className="selectall">
          <input type="checkbox" checked={allSelected} onChange={toggleAll} />
          Select all shown
        </label>
      )}
      {visible.map((card) => (
        <article className={selected.includes(card._id) ? "row picked" : "row"} key={card._id}>
          <input
            type="checkbox"
            aria-label={"Select " + card.number}
            checked={selected.includes(card._id)}
            onChange={() => toggle(card._id)}
          />
          <a href={"/admin/cards/" + card._id}>
            <div>
              <strong>{card.number}</strong>
              <span>
                {[card.name, card.address].filter(Boolean).join(" · ") || "Tap to set up"}
              </span>
            </div>
            <em data-status={card.status}>
              {card.status === "Unassigned" ? "Not set up" : card.status}
            </em>
            <i aria-hidden="true">›</i>
          </a>
        </article>
      ))}
      {!visible.length && !busy && (
        <p className="empty">
          {cards.length ? "No matching cards." : "No cards yet. Create your first batch above."}
        </p>
      )}

      {selected.length > 0 && (
        <div className="selection">
          <span>{selected.length} selected</span>
          <button className="ghost" onClick={() => select([])}>Clear</button>
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                download(
                  await request("/cards/export", "POST", { ids: selected }),
                  "review-cards.zip",
                );
                notify("ZIP ready for printing.");
              })
            }
          >
            Download QR ZIP
          </button>
        </div>
      )}
    </>
  );
}
