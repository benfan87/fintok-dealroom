// Bulk demo data — makes the Deal Room look like a year of real usage.
// Seed:  bun run dealroom/demo_bulk.ts seed
// Wipe:  bun run dealroom/demo_data.ts wipe   (removes ALL demo-tagged pages, incl. these)
import { readFileSync, mkdirSync } from "fs";
import { join } from "path";

const DIR = import.meta.dir;
const APP = "http://localhost:4820";
const GBRAIN_URL = "http://localhost:4819/mcp";
const TOKEN = readFileSync(join(DIR, ".env"), "utf8").match(/^GBRAIN_TOKEN=(.+)$/m)![1].trim();
const DEMO_DOCS = join(DIR, "demo-docs");
const FOOTER = "\n\n---\n*Fictional demo document — generated to showcase the Deal Room. Not a real property, person, or transaction.*";

// deterministic RNG so reseeding gives the same world
let rngState = 20260706;
const rnd = () => { rngState |= 0; rngState = (rngState + 0x6d2b79f5) | 0; let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)];
const ri = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// ---------- MCP + app clients ----------
let rpcId = 0; let inited = false;
async function mcp(method: string, params: any) {
  const res = await fetch(GBRAIN_URL, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }) });
  const line = (await res.text()).split("\n").filter((l) => l.startsWith("data: ")).pop() || "";
  const j = JSON.parse(line.replace(/^data: /, ""));
  if (j.error) throw new Error(j.error.message);
  return j.result;
}
async function tool(name: string, args: any) {
  if (!inited) { await mcp("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "demo-bulk", version: "1" } }); inited = true; }
  const r = await mcp("tools/call", { name, arguments: args });
  if (r?.isError) throw new Error((r?.content?.[0]?.text || "").slice(0, 200));
  const t = r?.content?.find((c: any) => c.type === "text")?.text ?? "";
  try { return JSON.parse(t); } catch { return t; }
}
async function api(path: string, body?: any) {
  const r = await fetch(APP + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const j: any = await r.json();
  if (!r.ok) { const e: any = new Error(j.error || r.statusText); e.payload = j; throw e; }
  return j;
}

// ---------- world data (all fictional) ----------
const SUBMARKETS = [
  { name: "Koreatown", ppu: [180, 240], rent: [1350, 1750] }, { name: "Palms", ppu: [230, 300], rent: [1700, 2150] },
  { name: "North Hollywood", ppu: [200, 265], rent: [1500, 1950] }, { name: "Van Nuys", ppu: [160, 215], rent: [1300, 1650] },
  { name: "Highland Park", ppu: [210, 280], rent: [1550, 2000] }, { name: "Echo Park", ppu: [230, 310], rent: [1650, 2100] },
  { name: "Boyle Heights", ppu: [150, 200], rent: [1200, 1500] }, { name: "Inglewood", ppu: [170, 230], rent: [1350, 1700] },
  { name: "Long Beach — Alamitos", ppu: [175, 240], rent: [1400, 1800] }, { name: "Glendale", ppu: [250, 330], rent: [1800, 2300] },
  { name: "Burbank", ppu: [255, 335], rent: [1850, 2350] }, { name: "Mar Vista", ppu: [270, 350], rent: [1950, 2450] },
  { name: "Glassell Park", ppu: [195, 255], rent: [1450, 1850] }, { name: "Hawthorne", ppu: [165, 220], rent: [1300, 1650] },
  { name: "East Hollywood", ppu: [185, 245], rent: [1400, 1800] }, { name: "Santa Ana", ppu: [175, 235], rent: [1450, 1800] },
];
const STREETS = ["Marlow Ave", "Corvane St", "Ellsmere Ave", "Halbrook Dr", "Farrow St", "Larkspur Row", "Hollis Blvd", "Ashvale Ave", "Bramford St", "Calderwood Dr", "Delmore Pl", "Everline Ave", "Fenwick Row", "Garland Mesa", "Hartwell Ct", "Ivybridge Ave", "Juniper Hollow", "Kelmscott Dr", "Lockhaven Ave", "Marchbank St", "Norcliff Ave", "Ockley Pl", "Pembrey Dr", "Quillan St", "Rosscommon Ave", "Silverthorn Row", "Tolliver St", "Umberline Ave", "Vantry Pl", "Westbourne Mesa", "Yarrowfield St", "Zellmer Ave", "Brackenwood Dr", "Coveridge Ave", "Dunloe Row", "Elverton St", "Foxhall Mesa", "Glenmoor Pl", "Harrowgate Ave", "Kirkstone Dr", "Lambourne St", "Mervale Ave"];
const BROKERS = ["Ashvale Multifamily (R. Delgado)", "Hartlowe & Co (S. Kim)", "Meridian Crest Income (T. Vaughn)", "Crestmoor Advisors (A. Okafor)", "Palegate Realty (M. Tran)", "Ironvale Partners (J. Castellanos)", "Summitline Exchange (L. Whitmore)", "Bluefield Commercial (D. Feldman)", "Cornerline Investments (P. Nakamura)", "Westhaven Income Group (C. Aguilar)", "Owner direct (no broker)"];
const PASS_REASONS = [
  { r: "Negative leverage out of the gate — {cap} going-in against 6.4% debt with no realistic path to 6 inside three years", d: 0.86 },
  { r: "Insurance re-quote came in 2.3x the seller's T-12 line; kills 40% of the NOI story", d: 0.88 },
  { r: "Soft-story retrofit unpriced by seller — bids came back $28k/unit and he wouldn't credit a dollar", d: 0.84 },
  { r: "Phase I flagged a historical dry cleaner on-site; seller refused Phase II access window", d: 0.82 },
  { r: "Rent roll audit found 5 units on handshake side-deals below stated rents", d: 0.85 },
  { r: "Seller anchored to a 2021 comp set; listing has been stale 140+ days and he still won't move", d: 0.83 },
  { r: "Lost to an all-cash 1031 buyer at 4% over ask — no regrets at that basis", d: 0.95 },
  { r: "Tax reassessment at our price wipes the advertised cap — real going-in was {cap} not the OM's number", d: 0.87 },
  { r: "Deferred maintenance walkthrough: galvanized plumbing, original panels, roof at end of life — $1.1M of work the price ignored", d: 0.8 },
  { r: "Two units tied up in a habitability suit; seller wanted us to inherit the litigation", d: 0.81 },
  { r: "DD period too short to get lender + Phase I done; seller wouldn't extend past 21 days", d: 0.9 },
  { r: "Collections running 91% economic vs 97% physical — bad-debt story the OM never mentioned", d: 0.86 },
  { r: "Partner vetoed: submarket exposure already 40% of the book", d: 0.92 },
  { r: "Appraisal gap risk — three comps closed 9-12% below where we'd need the value", d: 0.88 },
];
const CALL_SNIPPETS = [
  "Broker swears there are two backup offers; days-on-market says otherwise",
  "Seller open to carrying 10% at 6% if we close in 45 days",
  "PM says unit 7 tenant is a professional non-payer — check the ledger before waiving",
  "Lender verbally at 6.35%, wants 12 months PITI in reserves",
  "Broker admitted the 'renovated' units are 2019 flips with paint-grade finishes",
  "Seller's CPA is pushing a 1031 timeline — motivated by April",
  "Roofer quote came in at $84k, OM budgeted $30k",
  "Estoppels back from 14 of 18 tenants; two claim free parking side-deals",
  "Insurance broker: named-storm exclusion is why the premium looked cheap",
  "Appraiser called with rent comp questions — steered him to the two renovated comps",
  "City records show open permit from 2019 water heater swap — needs closure before COE",
  "Broker floating an off-market 12-unit same block, seller 'tired landlord'",
];

const callTranscript = (addr: string, broker: string, topic: string) => `# Call transcript — ${broker.split("(")[0].trim()} re: ${addr}

**Topic:** ${topic}

**Me:** Thanks for the call back. Where's the seller actually at — not the listing number, the real number?

**Broker:** Look, between us, he's had two escrows fall out. The listing says firm but he's exhausted. If you can show certainty of close, the number moves.

**Me:** Certainty costs. My inspection flagged the roof and the panels — I'm not paying list and inheriting $70k of day-one work.

**Broker:** He'll argue the rents are under market and you're buying the upside.

**Me:** Under-market rents in a rent-controlled building aren't upside, they're a schedule. I capture them on turnover, which his own rent roll says averages four years. I'll re-send my basis math.

**Broker:** Send it. And listen — ${pick(CALL_SNIPPETS).toLowerCase()}.

**Me:** Noted. I'll call Thursday after my lender updates the quote.

*(Logged automatically to the deal timeline.)*`;

// generators reused in spirit from demo_data.ts
const rentRoll = (units: number, avg: number, vacant: number) => `# Rent Roll\n\n| Unit | Type | Rent | Status |\n|---|---|---|---|\n${Array.from({ length: units }, (_, i) => { const v = i < vacant; const rent = v ? 0 : Math.round(avg * (0.8 + (i % 8) * 0.05)); return `| ${101 + i} | ${i % 3 === 0 ? "2BR" : "1BR"} | ${v ? "VACANT" : "$" + rent.toLocaleString()} | ${v ? "Vacant" : i % 6 === 5 ? "MTM" : "Leased"} |`; }).join("\n")}\n\nPhysical occupancy: ${Math.round(((units - vacant) / units) * 100)}%.`;
const t12 = (gpr: number) => { const opex = Math.round(gpr * (0.38 + rnd() * 0.1)); return `# T-12 Operating Statement\n\n- Gross potential rent: $${gpr.toLocaleString()}\n- Vacancy/credit loss: −$${Math.round(gpr * (0.04 + rnd() * 0.05)).toLocaleString()}\n- Other income: $${Math.round(gpr * 0.035).toLocaleString()}\n- Total operating expenses: $${opex.toLocaleString()}\n- **NOI: $${Math.round(gpr * 0.975 - opex).toLocaleString()}**\n\nNote: tax line reflects seller's current assessment; reassess at contract price.`; };
const om = (addr: string, units: number, ask: number) => `# Offering Memorandum — ${addr}\n\n${units} units · Asking $${ask.toLocaleString()} ($${Math.round(ask / units).toLocaleString()}/unit)\n\nValue-add opportunity with rents ${ri(12, 26)}% below market. Broker pro forma cap: ${(4.9 + rnd() * 1.6).toFixed(1)}% on stabilized NOI assuming full Year-1 capture. Buyer to verify all figures.`;

// ---------- deal factory ----------
type Gen = { fields: Record<string, string>; stage: string; notes: string; created: number; next_actions: string[]; docs: { type: string; content: string; days: number }[]; logs: { days: number; source: string; text: string }[] };

function makeDeal(stage: string, createdDaysAgo: number, streetIdx: number): Gen {
  const sm = pick(SUBMARKETS);
  const units = pick([6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48]);
  const ppu = ri(sm.ppu[0], sm.ppu[1]) * 1000;
  const ask = Math.round((units * ppu) / 5000) * 5000;
  const avgRent = ri(sm.rent[0], sm.rent[1]);
  const gpr = units * avgRent * 12;
  const cap = (3.9 + rnd() * 2.9).toFixed(2) + "%";
  const noi = Math.round(ask * parseFloat(cap) / 100);
  const occ = ri(82, 100);
  const broker = pick(BROKERS);
  const addr = `${ri(200, 5900)} ${pick(["N", "S", "W", "E"])} ${STREETS[streetIdx % STREETS.length]}, Los Angeles, CA`;
  const created = createdDaysAgo;

  const fields: Record<string, string> = {
    address: addr, submarket: sm.name, property_type: pick(["Multifamily, Class C", "Multifamily, Class C+", "Multifamily, Class B-", "Multifamily, Class C walk-up"]),
    units: String(units), year_built: String(ri(1922, 1989)), asking_price: String(ask),
    noi_in_place: String(noi), going_in_cap: cap, occupancy: occ + "%", avg_rent: String(avgRent), broker,
  };
  const docs: Gen["docs"] = [];
  const logs: Gen["logs"] = [];
  const next: string[] = [];
  const addLog = (days: number, source: string, text: string) => logs.push({ days, source, text });
  const D = (type: string, content: string, days: number) => docs.push({ type, content, days });

  addLog(created, "note", `Sourced via ${broker.includes("Owner") ? "owner outreach" : broker.split("(")[0].trim()} — first look at ${sm.name} ${units}-unit`);

  if (stage !== "sourcing") D("om", om(addr, units, ask), created - ri(0, 2));
  if (["screening", "offer", "under-contract", "financing", "closing", "owned"].includes(stage)) {
    D("rent-roll", rentRoll(units, avgRent, Math.round(units * (100 - occ) / 100)), created - ri(2, 6));
    if (rnd() > 0.3) D("t12", t12(gpr), created - ri(3, 9));
    addLog(created - ri(2, 5), "call", pick(CALL_SNIPPETS));
  }
  if (["offer", "under-contract", "financing", "closing", "owned"].includes(stage)) {
    const offer = Math.round(ask * (0.88 + rnd() * 0.08) / 5000) * 5000;
    fields.offer_price = String(offer);
    D("loi", `# Letter of Intent\n\n- Offer: $${offer.toLocaleString()}\n- Earnest: 3% soft through DD\n- DD: 30 days · Close: +30\n- Contingent on clean Phase I + lease audit`, created - ri(5, 12));
    addLog(created - ri(4, 10), "note", `LOI out at $${offer.toLocaleString()} — walk-away set at $${Math.round(offer * 1.04).toLocaleString()}`);
  }
  if (["under-contract", "financing", "closing", "owned"].includes(stage)) {
    D("psa", `# PSA — key terms\n\n- Price: $${Number(fields.offer_price).toLocaleString()}\n- Earnest 3%, hard at DD expiry\n- DD ${ri(21, 35)} days · reps survive 9 months`, created - ri(10, 18));
    if (rnd() > 0.4) D("pca", `# Inspection summary\n\n- Roof: ${pick(["end of life, $" + ri(35, 90) + "k", "5-8 yrs remaining", "coating over original membrane"])}\n- Electrical: ${pick(["Zinsco panels in " + ri(3, 8) + " units", "updated 2015", "original — insurer flags"])}\n- Plumbing: ${pick(["galvanized ~40%", "copper repipe 2019", "mixed, monitor"])}`, created - ri(12, 20));
    addLog(created - ri(8, 15), "call", pick(CALL_SNIPPETS));
  }
  if (["financing", "closing", "owned"].includes(stage)) {
    const rate = (5.9 + rnd() * 0.9).toFixed(2);
    fields.loan_terms = `65% LTV, ${rate}% fixed, 5-yr`;
    D("loan-quote", `# Loan quote\n\n- ${fields.loan_terms}, 30-yr am\n- DSCR covenant 1.20x · recourse w/ burn-off\n- 3-2-1 prepay`, created - ri(15, 25));
  }

  if (stage === "passed") {
    const pr = pick(PASS_REASONS);
    fields.verdict = "Pass";
    fields.passed_reason = pr.r.replace("{cap}", cap);
    fields.works_at = String(Math.round(ask * pr.d / 5000) * 5000);
    addLog(created - ri(10, 25), "note", `PASSED. ${fields.passed_reason.slice(0, 90)}. Works at $${Number(fields.works_at).toLocaleString()}.`);
    if (rnd() > 0.6) addLog(created - ri(26, 60), "call", pick(CALL_SNIPPETS));
  } else if (stage === "owned") {
    addLog(created - ri(20, 40), "note", "CLOSED. Wire confirmed; deposits and ledgers transferred to PM.");
    D("settlement", `# Settlement statement\n\n- Contract price: $${Number(fields.offer_price).toLocaleString()}\n- Prorations net buyer +$${ri(3, 12)},${ri(100, 900)}\n- Deposits transferred: $${ri(8, 30)},${ri(100, 900)}`, created - ri(20, 40));
  } else {
    // live deal — give it dated next actions (mix of overdue/today/upcoming)
    const roll = rnd();
    if (roll < 0.25) next.push(`${daysAgo(ri(1, 6))} — ${pick(["Chase broker for updated rent roll", "Phase I overdue — call EnviroCheck", "Lender needs insurance binder", "Follow up on estoppels — 4 outstanding"])}`);
    else if (roll < 0.5) next.push(`${daysAgo(0)} — ${pick(["Underwriting call with partner", "Counter deadline — respond by EOD", "Rate-lock decision due", "Walk the property 4pm"])}`);
    if (rnd() < 0.6) next.push(`${daysAgo(-ri(2, 14))} — ${pick(["DD expires", "Financing contingency deadline", "Re-trade conversation with listing agent", "Second walkthrough with GC", "Deposit goes hard"])}`);
  }

  const notes = pick([
    `${sm.name} ${units}-unit, ${fields.year_built} vintage. ${pick(["Real loss-to-lease if the rent roll holds up.", "Basis story over cap-rate story.", "Tired-landlord situation, slow turnover upside.", "Priced off the broker pro forma — underwrite off the T-12 only."])}`,
    `${pick(["Estate sale", "1031 seller", "Partnership breakup", "Loan-maturity seller", "Off-market via direct mail"])} — ${pick(["motivated if we can show certainty of close.", "price expectation still a cycle behind.", "wants a quick DD, price should reflect that.", "clean books, ugly units — the good kind of ugly."])}`,
  ]) + "\n\n*(Fictional demo deal — showcase data.)*";

  return { fields, stage, notes, created, next_actions: next, docs, logs };
}

// ---------- seed ----------
const PLAN: [string, number][] = [
  ["passed", 22], ["sourcing", 6], ["screening", 5], ["offer", 3],
  ["under-contract", 2], ["financing", 1], ["closing", 1], ["owned", 2],
];

async function seed() {
  mkdirSync(DEMO_DOCS, { recursive: true });
  let street = 0, made = 0, transcripts = 0;
  for (const [stage, count] of PLAN) {
    for (let i = 0; i < count; i++) {
      const createdDays = stage === "passed" ? ri(30, 320) : stage === "owned" ? ri(60, 240) : ri(5, 90);
      const g = makeDeal(stage, createdDays, street++);
      let slug: string;
      try {
        const r = await api("/api/deal", { ...g.fields, stage: g.stage, notes: g.notes, next_actions: g.next_actions, created_date: daysAgo(g.created) });
        slug = r.slug;
      } catch (e: any) {
        if (e.payload?.exists) { console.log(`skip (exists): ${g.fields.address}`); continue; }
        throw e;
      }
      await tool("add_tag", { slug, tag: "demo" });
      for (const doc of g.docs) {
        const p = join(DEMO_DOCS, `${slug}-${doc.type}.md`);
        await Bun.write(p, doc.content + FOOTER);
        const r = await api("/api/intake", { deal: slug, doc_type: doc.type, path: p, date: daysAgo(Math.max(doc.days, 0)) });
        await tool("add_tag", { slug: r.doc_slug, tag: "demo" });
      }
      // ~40% of active deals get a full call transcript attached
      if (g.stage !== "passed" && g.stage !== "owned" && rnd() < 0.4 || (g.stage === "passed" && rnd() < 0.15)) {
        const p = join(DEMO_DOCS, `${slug}-call.md`);
        await Bun.write(p, callTranscript(g.fields.address, g.fields.broker, pick(["price positioning", "retrade after inspection", "seller motivation", "financing timeline"])) + FOOTER);
        const r = await api("/api/intake", { deal: slug, doc_type: "correspondence", path: p, date: daysAgo(ri(1, Math.max(g.created - 1, 2))) });
        await tool("add_tag", { slug: r.doc_slug, tag: "demo" });
        transcripts++;
      }
      for (const log of g.logs) await api("/api/deal/log", { slug, date: daysAgo(Math.max(log.days, 0)), summary: log.text, source: log.source });
      made++;
      console.log(`[${made}] ${g.stage.padEnd(14)} ${g.fields.address}`);
    }
  }
  console.log(`\nSeeded ${made} deals, ${transcripts} call transcripts. Board should now hold ~${made + 8} deals.`);
  console.log("Wipe everything demo-tagged with: bun run dealroom/demo_data.ts wipe");
}

if (process.argv[2] === "seed") await seed();
else console.log("Usage: bun run dealroom/demo_bulk.ts seed");
