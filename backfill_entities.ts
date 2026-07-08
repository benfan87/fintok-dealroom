// One-time backfill: create contact/place entity pages + typed links for every
// existing deal. Safe to re-run (skips existing pages and links).
// Run: bun run dealroom/backfill_entities.ts
const APP = "http://localhost:4820";

async function api(path: string, body?: any) {
  const r = await fetch(APP + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const j: any = await r.json();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

const board = await api("/api/board");
let wired = 0;
for (const d of board.deals) {
  // A no-op field update routes through saveDeal → wireEntities on the server.
  try {
    await api("/api/deal/update", { slug: d.slug });
    wired++;
    console.log(`[${wired}/${board.deals.length}] ${d.fields.address || d.slug} — broker: ${d.fields.broker || "—"} / ${d.fields.submarket || "—"}`);
  } catch (e: any) { console.error(`${d.slug}: ${e.message}`); }
}
console.log(`\nWired ${wired} deals to their broker + submarket entity pages.`);
