import * as cards from "../services/card.service.js";

export async function list(req, res) {
  res.json(await cards.listCards());
}

export async function get(req, res) {
  res.json(await cards.readCard(req.params.id));
}

export async function create(req, res) {
  res.status(201).json(await cards.createCards(req.body?.count ?? 1));
}

export async function update(req, res) {
  const { name, link, address, enabled } = req.body || {};
  res.json(await cards.updateCard(req.params.id, { name, link, address, enabled }));
}

export async function remove(req, res) {
  await cards.deleteCard(req.params.id);
  res.sendStatus(204);
}

export async function downloadQr(req, res) {
  const { filename, svg } = await cards.getCardQr(req.params.id);
  res.attachment(filename).type("image/svg+xml").send(svg);
}

export async function exportZip(req, res) {
  const zip = await cards.exportCards(req.body?.ids);
  res.attachment("review-cards.zip").send(zip);
}
