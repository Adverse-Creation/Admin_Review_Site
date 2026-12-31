import React, { useState } from "react";
export default function ShopForm({
  shop = {},
  onSave,
  label = "Save shop",
  busy,
}) {
  const [error, setError] = useState("");
  return (
    <form
      onInvalidCapture={(event) => {
        const input = event.target;
        if (input === event.currentTarget.querySelector(":invalid")) {
          setError(input.labels[0].textContent.trim() + " — " + input.validationMessage);
        }
      }}
      onInput={() => setError("")}
      onSubmit={(event) => {
        event.preventDefault();
        setError("");
        onSave(Object.fromEntries(new FormData(event.currentTarget)), setError);
      }}
    >
      {[
        ["name", "Shop name"],
        ["reviewUrl", "Redirect link"],
        ["address", "Address (optional)"],
      ].map(([key, title]) => (
        <label key={key}>
          {title}
          <input
            name={key}
            required={key !== "address"}
            type="text"
            inputMode={key === "reviewUrl" ? "url" : undefined}
            placeholder={key === "reviewUrl" ? "https://… (QR scan opens this link)" : undefined}
            maxLength={2048}
            defaultValue={shop[key] || ""}
          />
        </label>
      ))}
      {error && <p className="notice" role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Saving…" : label}</button>
    </form>
  );
}
