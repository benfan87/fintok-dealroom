// Demo data for the Deal Room — fictional deals to showcase the product.
// Seed:  bun run dealroom/demo_data.ts seed
// Wipe:  bun run dealroom/demo_data.ts wipe     (removes every page tagged "demo")
import { readFileSync, mkdirSync } from "fs";
import { join } from "path";

const DIR = import.meta.dir;
const APP = "http://localhost:4820";
const GBRAIN_URL = "http://localhost:4819/mcp";
const TOKEN = readFileSync(join(DIR, ".env"), "utf8").match(/^GBRAIN_TOKEN=(.+)$/m)![1].trim();
const DEMO_DOCS = join(DIR, "demo-docs");

const DEMO_FOOTER = "\n\n---\n*Fictional demo document — generated to showcase the Deal Room. Not a real property or transaction.*";

// ---------- tiny MCP client (tag + wipe need direct brain access) ----------
let rpcId = 0; let inited = false;
async function mcp(method: string, params: any) {
  const res = await fetch(GBRAIN_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  const text = await res.text();
  const line = text.split("\n").filter((l) => l.startsWith("data: ")).pop() || text;
  const j = JSON.parse(line.replace(/^data: /, ""));
  if (j.error) throw new Error(j.error.message);
  return j.result;
}
async function tool(name: string, args: any) {
  if (!inited) { await mcp("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "demo-seed", version: "1" } }); inited = true; }
  const r = await mcp("tools/call", { name, arguments: args });
  const t = r?.content?.find((c: any) => c.type === "text")?.text ?? "";
  if (r?.isError) throw new Error(t.slice(0, 200));
  try { return JSON.parse(t); } catch { return t; }
}
async function api(path: string, body?: any) {
  const r = await fetch(APP + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const j: any = await r.json();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// ---------- fictional deals ----------

type DemoDoc = { type: string; content: string };
type DemoDeal = {
  fields: Record<string, string>; stage: string; notes: string;
  next_actions?: string[]; docs: DemoDoc[]; logs: { days: number; source: string; text: string }[];
};

const rentRoll = (units: number, avg: number, vacant: number) => `# Rent Roll

| Unit | Type | SF | Rent | Lease End | Status |
|---|---|---|---|---|---|
${Array.from({ length: units }, (_, i) => {
  const v = i < vacant;
  const rent = v ? 0 : Math.round(avg * (0.82 + (i % 7) * 0.055));
  return `| ${101 + i} | ${i % 3 === 0 ? "2BR/1BA" : "1BR/1BA"} | ${i % 3 === 0 ? 780 : 610} | ${v ? "VACANT" : "$" + rent.toLocaleString()} | ${v ? "—" : `2026-${String(1 + (i % 12)).padStart(2, "0")}-28`} | ${v ? "Vacant" : i % 5 === 4 ? "MTM" : "Leased"} |`;
}).join("\n")}

Total occupied: ${units - vacant}/${units} (${Math.round(((units - vacant) / units) * 100)}% physical occupancy). Security deposits held: $${(avg * (units - vacant) * 0.9).toLocaleString()}.`;

const t12 = (gpr: number, opex: number) => `# T-12 Operating Statement (trailing 12 months)

INCOME
- Gross potential rent: $${gpr.toLocaleString()}
- Vacancy & credit loss: −$${Math.round(gpr * 0.06).toLocaleString()}
- Other income (laundry, parking, RUBS): $${Math.round(gpr * 0.04).toLocaleString()}
- Effective gross income: $${Math.round(gpr * 0.98).toLocaleString()}

EXPENSES
- Property taxes (current assessment): $${Math.round(opex * 0.31).toLocaleString()}
- Insurance: $${Math.round(opex * 0.14).toLocaleString()}
- Utilities: $${Math.round(opex * 0.19).toLocaleString()}
- Repairs & maintenance: $${Math.round(opex * 0.16).toLocaleString()}
- Management (off-site, 5%): $${Math.round(opex * 0.12).toLocaleString()}
- Reserves & other: $${Math.round(opex * 0.08).toLocaleString()}
- Total operating expenses: $${opex.toLocaleString()}

NET OPERATING INCOME: $${Math.round(gpr * 0.98 - opex).toLocaleString()}
Note: taxes reflect the SELLER'S assessed value — reassessment at sale price will materially increase this line.`;

const om = (addr: string, units: number, ask: number, capClaim: string) => `# Offering Memorandum — ${addr}

${units} units · Asking $${ask.toLocaleString()} ($${Math.round(ask / units).toLocaleString()}/unit)

THE OFFERING
A rare value-add opportunity in a high-demand rental submarket. Current rents average 18-24% below market, offering immediate upside through unit turns and renovation premiums.

BROKER PRO FORMA
- "Market" cap rate: ${capClaim} (on stabilized pro forma NOI)
- Pro forma assumes full rent capture in Year 1 and 3% expense growth
- Recent renovations: partial copper repipe (2021), new roof coating (2023)

Note: buyer to verify all figures independently. This is a marketing document.`;

const psa = (price: number, dd: string) => `# Purchase & Sale Agreement — key terms abstract

- Contract price: $${price.toLocaleString()}
- Earnest money: $${Math.round(price * 0.03).toLocaleString()} (goes HARD at DD expiry)
- Due diligence period expires: ${dd}
- Financing contingency: 45 days from effective date
- Title contingency: 15 days from receipt of commitment
- Seller reps survive closing: 9 months
- Assignment to buyer-controlled LLC: permitted with notice`;

const pca = () => `# Property Condition Assessment — summary of findings

IMMEDIATE (0-1 yr)
- Roof: ponding at NW corner, membrane at end of useful life — est. $48,000
- Water heaters (2 of 3) past service life — est. $9,500
- Trip hazards in walkways (liability) — est. $4,000

SHORT TERM (1-3 yrs)
- Electrical panels: Zinsco panels in 6 units, insurers increasingly decline — est. $21,000
- Galvanized supply piping ~40% of building — monitor, est. $60,000 if full repipe

The seller's "new roof" claim refers to a 2023 coating over the original membrane, not replacement.`;

const loi = (offer: number) => `# Letter of Intent — submitted

- Offer price: $${offer.toLocaleString()}
- Earnest money: 3%, soft through DD
- DD period: 30 days from PSA execution
- Close: 30 days after DD expiry
- Financing: conventional, 65% LTV
- Contingent on clean Phase I and full lease file review`;

const loanQuote = (amt: number, rate: string) => `# Loan Quote — regional bank term sheet

- Loan amount: $${amt.toLocaleString()} (65% LTV)
- Rate: ${rate} fixed, 5-year term, 30-year amortization
- DSCR covenant: 1.20x minimum
- Recourse: full recourse, burn-off at 1.35x DSCR
- Prepayment: 3-2-1 step-down
- Estimated fees: 1% origination + third-party reports`;

const DEALS: DemoDeal[] = [
  {
    fields: { address: "2140 W Corvane St, Los Angeles, CA", submarket: "Westlake", property_type: "Multifamily, Class C", units: "24", year_built: "1928", asking_price: "4200000", going_in_cap: "5.1%", broker: "Halbrook Partners (J. Reyes)" },
    stage: "screening", notes: "Brick 1928 walk-up two blocks from the Metro stop. Broker claims heavy below-market rents; rent roll mostly supports it. Waiting on the T-12 to see the real expense load.",
    next_actions: [`${daysAgo(0)} — Broker owes T-12; chase before underwriting call`],
    docs: [
      { type: "om", content: om("2140 W Corvane St", 24, 4200000, "6.9%") },
      { type: "rent-roll", content: rentRoll(24, 1385, 2) },
    ],
    logs: [
      { days: 6, source: "email", text: "OM received from J. Reyes — says seller is 'motivated, estate situation'" },
      { days: 3, source: "call", text: "Reyes: seller will not carry paper, wants all-cash-feel terms; T-12 'coming this week'" },
    ],
  },
  {
    fields: { address: "731 S Marlow Ave, Los Angeles, CA", submarket: "Koreatown", property_type: "Multifamily, Class C", units: "16", year_built: "1962", asking_price: "3280000", offer_price: "2950000", noi_in_place: "148000", going_in_cap: "4.5%", occupancy: "94%", avg_rent: "1490", broker: "Meridian Rowe (D. Park)" },
    stage: "offer", notes: "Penciled at $2.95M against a $3.28M ask. RSO building, slow-turn upside like Kenmore but priced 10% more sanely. LOI submitted; expecting a counter.",
    next_actions: [`${daysAgo(-3)} — Counter expected from seller; walk-away is $3.05M`],
    docs: [
      { type: "om", content: om("731 S Marlow Ave", 16, 3280000, "6.4%") },
      { type: "rent-roll", content: rentRoll(16, 1490, 1) },
      { type: "t12", content: t12(292000, 138000) },
      { type: "loi", content: loi(2950000) },
    ],
    logs: [
      { days: 12, source: "call", text: "D. Park: two other offers 'around ask' — read as bluff, DOM is 94 days" },
      { days: 4, source: "note", text: "Submitted LOI at $2.95M, 30-day DD, 3% soft deposit" },
      { days: 1, source: "call", text: "Park says seller 'insulted' but still talking — counter likely mid-week" },
    ],
  },
  {
    fields: { address: "4517 Ellsmere Hill St, Los Angeles, CA", submarket: "East Hollywood", property_type: "Multifamily, Class C", units: "8", year_built: "1955", asking_price: "1795000", offer_price: "1710000", noi_in_place: "97000", going_in_cap: "5.7%", occupancy: "100%", broker: "Corvell Group (M. Osei)" },
    stage: "under-contract", notes: "Under contract at $1.71M. Inspection surfaced roof + Zinsco panels (~$70k of real work) — retrade conversation queued for after Phase I lands.",
    next_actions: [`${daysAgo(3)} — DD expires in 9 days: Phase I STILL not received, chase EnviroCheck`, `${daysAgo(-5)} — Retrade decision: inspection found ~$70k (roof, panels)`],
    docs: [
      { type: "psa", content: psa(1710000, daysAgo(-9)) },
      { type: "pca", content: pca() },
      { type: "title", content: `# Title Commitment — Schedule B-II summary\n\n- Standard utility easements (rear 5 ft)\n- 1987 CC&R re: parking count — review against current use\n- NO liens, judgments, or lis pendens of record\n- Survey exception remains until ALTA delivered` },
    ],
    logs: [
      { days: 14, source: "note", text: "PSA executed at $1.71M; earnest 3% soft for 30 days" },
      { days: 7, source: "call", text: "Inspector: 'new roof' is a coating job — budget full replacement in 24 months" },
      { days: 2, source: "email", text: "EnviroCheck: Phase I draft delayed, historical dry cleaner two parcels north flagged for records review" },
    ],
  },
  {
    fields: { address: "1212 Wavecrest Ave, Long Beach, CA", submarket: "Alamitos Beach", property_type: "Multifamily, Class B-", units: "32", year_built: "1971", asking_price: "6400000", offer_price: "6100000", noi_in_place: "395000", going_in_cap: "6.5%", occupancy: "97%", loan_terms: "65% LTV, 6.25% fixed, 5-yr", broker: "Shorecliff Capital (S. Whitfield)" },
    stage: "financing", notes: "Best basis of the year — 6.5% going-in on real numbers. Two term sheets in hand; appraisal came in AT contract. Deciding on rate lock this week.",
    next_actions: [`${daysAgo(-1)} — Rate lock decision: 6.25% quote expires Friday`, `${daysAgo(-4)} — Insurance binder due to lender`],
    docs: [
      { type: "loan-quote", content: loanQuote(3965000, "6.25%") },
      { type: "appraisal", content: `# Appraisal — summary\n\n- Concluded value: $6,100,000 (at contract price)\n- Income approach: $6.05M · Sales comparison: $6.18M\n- Cap rate applied: 6.4% on in-place NOI of $395,000\n- No proceeds gap: 65% LTV supported` },
      { type: "t12", content: t12(710000, 285000) },
    ],
    logs: [
      { days: 9, source: "email", text: "Shorecliff debt team: two quotes — regional bank 6.25% recourse vs credit union 6.45% non-recourse" },
      { days: 2, source: "call", text: "Insurance broker: quote 22% above seller's T-12 line — wind/named-storm exclusion is why. Re-shopping." },
    ],
  },
  {
    fields: { address: "88 N Farrow Ave, Pasadena, CA", submarket: "Pasadena Playhouse", property_type: "Mixed-use, 6 res + 2 retail", units: "8", year_built: "1948", asking_price: "2650000", broker: "Off-market (owner direct)" },
    stage: "sourcing", notes: "Owner-direct lead from the dentist next door. No package yet — just a conversation and a promise of financials. Playhouse District foot traffic is real.",
    next_actions: [`${daysAgo(-2)} — Owner said he'd send 'the books' — follow up`],
    docs: [],
    logs: [
      { days: 5, source: "call", text: "Owner (Mr. Han): 'thinking about retiring' — no broker yet, wants $2.65M, taxes are his worry (1031 curious)" },
    ],
  },
  {
    fields: { address: "3305 Larkspur Row, Los Angeles, CA", submarket: "Silver Lake", property_type: "Multifamily, Class C+", units: "10", year_built: "1959", asking_price: "2900000", offer_price: "2725000", noi_in_place: "162000", going_in_cap: "5.9%", occupancy: "90%", loan_terms: "63% LTV, 6.4% fixed", broker: "Brackenridge RE (T. Brainard)" },
    stage: "owned", notes: "Closed last month at $2.725M. Business plan: turn 4 units in year one, push to $2,250 average on turns. Two notices already in.",
    docs: [
      { type: "settlement", content: `# Settlement Statement — summary\n\n- Contract price: $2,725,000\n- Loan proceeds: $1,716,750\n- Earnest money credit: $81,750\n- Prorations: rents +$8,340 buyer, taxes −$11,225 buyer\n- Security deposits transferred: $14,850\n- Cash to close: $1,013,420` },
      { type: "deed", content: `# Grant Deed — recorded\n\nGrant deed recorded ${daysAgo(26)}, instrument no. 2026-0688421, Los Angeles County. Vesting: Marathon Street Partners LLC. Assignment of leases and bill of sale executed at closing.` },
      { type: "lease-file", content: rentRoll(10, 1810, 1) },
    ],
    logs: [
      { days: 26, source: "note", text: "CLOSED. Wire confirmed 10:42am, keys and deposit ledger at PM office" },
      { days: 12, source: "note", text: "Units 104 and 108 gave notice — turn budget $18k each, target $2,250 rents" },
    ],
  },
  {
    fields: { address: "560 N Hollis Blvd, Los Angeles, CA", submarket: "Koreatown", property_type: "Multifamily, Class C", units: "18", year_built: "1966", asking_price: "3950000", going_in_cap: "4.1%", verdict: "Pass", passed_reason: "Seller anchored to 2019 pricing; 4.1% going-in against 6.4% debt with no covered land story", works_at: "3100000", broker: "Alderpoint Realty (L. Nguyen)" },
    stage: "passed", notes: "Clean building, wrong decade's price. Keep warm — listing will expire and the seller's loan matures Q1 2027.",
    docs: [
      { type: "om", content: om("560 N Hollis Blvd", 18, 3950000, "6.1%") },
      { type: "rent-roll", content: rentRoll(18, 1360, 0) },
    ],
    logs: [
      { days: 20, source: "call", text: "L. Nguyen: seller 'firm at $3.95M' — loan matures Q1 2027 per title records, revisit then" },
      { days: 18, source: "note", text: "PASSED at $3.95M. Works at $3.1M. Set a reminder when their loan matures." },
    ],
  },
];

// ---------- seed / wipe ----------

async function seed() {
  mkdirSync(DEMO_DOCS, { recursive: true });
  for (const deal of DEALS) {
    let slug: string;
    try {
      const r = await api("/api/deal", { ...deal.fields, stage: deal.stage, notes: deal.notes + "\n\n*(Fictional demo deal — showcase data.)*", next_actions: deal.next_actions || [] });
      slug = r.slug;
      console.log(`created ${slug} [${deal.stage}]`);
    } catch (e: any) {
      if (e.message?.includes("already exists")) { console.log(`skip (exists): ${deal.fields.address}`); continue; }
      throw e;
    }
    await tool("add_tag", { slug, tag: "demo" });

    for (const doc of deal.docs) {
      const p = join(DEMO_DOCS, `${slug}-${doc.type}.md`);
      await Bun.write(p, doc.content + DEMO_FOOTER);
      const r = await api("/api/intake", { deal: slug, doc_type: doc.type, path: p });
      await tool("add_tag", { slug: r.doc_slug, tag: "demo" });
      console.log(`  + ${doc.type}`);
    }
    for (const log of deal.logs) {
      await api("/api/deal/log", { slug, date: daysAgo(log.days), summary: log.text, source: log.source });
    }
  }
  console.log("\nDemo data seeded. Wipe anytime with: bun run dealroom/demo_data.ts wipe");
}

async function wipe() {
  const rows = await tool("list_pages", { tag: "demo", limit: 500 });
  const pages = Array.isArray(rows) ? rows : rows?.pages || [];
  for (const p of pages) {
    await tool("delete_page", { slug: p.slug });
    console.log(`deleted ${p.slug}`);
  }
  console.log(`\nWiped ${pages.length} demo pages (soft-delete; recoverable for 72h via gbrain restore_page).`);
}

const mode = process.argv[2];
if (mode === "seed") await seed();
else if (mode === "wipe") await wipe();
else console.log("Usage: bun run dealroom/demo_data.ts <seed|wipe>");
