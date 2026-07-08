// Fintok Deal Room v2 — deal-centric dashboard over a running `gbrain serve --http`.
// Run: bun run dealroom/server.ts   (auto-starts the brain if needed)
import { readFileSync, mkdirSync, existsSync } from "fs";
import { join, basename } from "path";

const DIR = import.meta.dir;
const GBRAIN_URL = process.env.GBRAIN_URL || "http://localhost:4819/mcp";
const PORT = Number(process.env.DEALROOM_PORT || 4820);
const FILES_DIR = join(DIR, "files");

// ---------- deal domain model (distilled from the CRE skill suites) ----------

const STAGES = [
  { key: "sourcing", label: "Sourcing", decision: "Fits the buy box — worth pulling financials?", required: ["om"] },
  { key: "screening", label: "Screening", decision: "Pencils on real numbers — make an offer?", required: ["rent-roll", "t12"] },
  { key: "offer", label: "Offer / LOI", decision: "Price, deposit, DD period — and the walk-away number", required: ["loi", "rent-roll", "t12"] },
  { key: "under-contract", label: "Under Contract", decision: "Waive contingencies, retrade, or walk", required: ["psa", "pca", "phase1", "title", "survey", "lease-file", "estoppel"] },
  { key: "financing", label: "Financing", decision: "Which debt — does it still pencil with real terms?", required: ["loan-quote", "appraisal", "insurance-quote"] },
  { key: "closing", label: "Closing", decision: "Sign and wire — is everything clean enough to fund?", required: ["loan-docs", "settlement", "deed", "insurance-quote"] },
  { key: "owned", label: "Owned", decision: "Execute the business plan", required: ["deed", "settlement", "lease-file"] },
  { key: "passed", label: "Passed", decision: "Record why — your private comp set", required: [] },
];

const DOC_TYPES: Record<string, string> = {
  "om": "Offering Memorandum", "rent-roll": "Rent Roll", "t12": "T-12 Operating Statement",
  "comps": "Comps / Market Data", "model": "Underwriting Model", "loi": "Letter of Intent",
  "psa": "Purchase & Sale Agreement", "lease-file": "Leases & Addenda", "estoppel": "Estoppels",
  "pca": "Inspection / PCA", "phase1": "Phase I Environmental", "title": "Title Commitment",
  "survey": "ALTA Survey", "service-contracts": "Service Contracts", "loan-quote": "Loan Quote / Term Sheet",
  "appraisal": "Appraisal", "insurance-quote": "Insurance Quote", "loan-docs": "Loan Documents",
  "settlement": "Settlement Statement", "deed": "Deed & Transfer Docs", "photos": "Photos",
  "correspondence": "Correspondence", "memo": "IC / Deal Memo", "other": "Other",
};

const DEAL_FIELDS = [
  "address", "submarket", "property_type", "units", "year_built", "asking_price", "offer_price",
  "noi_in_place", "going_in_cap", "occupancy", "avg_rent", "loan_terms", "broker", "verdict",
  "passed_reason", "works_at", "revisit_on",
] as const;

// Infer a doc type from a filename (used by the inbox watcher).
const DOC_TYPE_HINTS: [RegExp, string][] = [
  [/rent[ _-]?roll/i, "rent-roll"], [/estoppel/i, "estoppel"],
  [/(^|[^a-z0-9])t[ _-]?12([^0-9]|$)|trailing[ _-]?12|operating[ _-]?statement/i, "t12"],
  [/offering|(^|[^a-z])om([^a-z]|$)/i, "om"], [/psa|purchase.{0,8}sale/i, "psa"],
  [/loi|letter.{0,8}intent/i, "loi"], [/inspect|pca|condition/i, "pca"],
  [/phase[ _-]?(i|1|one)|esa|environ/i, "phase1"], [/title/i, "title"], [/survey|alta/i, "survey"],
  [/appraisal/i, "appraisal"], [/insurance|binder/i, "insurance-quote"],
  [/loan|term[ _-]?sheet|quote/i, "loan-quote"], [/lease/i, "lease-file"],
  [/settlement|closing.{0,8}statement|hud/i, "settlement"], [/deed/i, "deed"],
  [/comp/i, "comps"], [/model|underwrit/i, "model"], [/memo/i, "memo"], [/photo|img|jpe?g|png/i, "photos"],
];
const inferDocType = (name: string) => (DOC_TYPE_HINTS.find(([re]) => re.test(name)) || [null, "other"])[1] as string;

// ---------- gbrain MCP client ----------

function loadToken(): string {
  if (process.env.GBRAIN_TOKEN) return process.env.GBRAIN_TOKEN;
  try {
    const m = readFileSync(join(DIR, ".env"), "utf8").match(/^GBRAIN_TOKEN=(.+)$/m);
    if (m) return m[1].trim();
  } catch {}
  throw new Error("GBRAIN_TOKEN not set — put it in dealroom/.env");
}
const TOKEN = loadToken();

function loadAnthropicKey(): string | null {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  for (const p of [join(DIR, ".env"), join(DIR, "..", ".env")]) {
    try {
      const m = readFileSync(p, "utf8").match(/^ANTHROPIC_API_KEY=(.+)$/m);
      if (m && m[1].trim()) return m[1].trim();
    } catch {}
  }
  return null;
}

let rpcId = 0;
let initialized = false;

async function mcpPost(body: object): Promise<any> {
  const res = await fetch(GBRAIN_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`brain HTTP ${res.status}: ${text.slice(0, 200)}`);
  const dataLines = text.split("\n").filter((l) => l.startsWith("data: "));
  const json = JSON.parse(dataLines.length ? dataLines[dataLines.length - 1].slice(6) : text);
  if (json.error) throw new Error(json.error.message || "brain rpc error");
  return json.result;
}

async function ensureInit() {
  if (initialized) return;
  await mcpPost({
    jsonrpc: "2.0", id: ++rpcId, method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "dealroom", version: "2.0" } },
  });
  initialized = true;
}

async function tool(name: string, args: object = {}): Promise<any> {
  await ensureInit();
  const result = await mcpPost({
    jsonrpc: "2.0", id: ++rpcId, method: "tools/call",
    params: { name, arguments: args },
  });
  const text = result?.content?.find((c: any) => c.type === "text")?.text ?? "";
  if (result?.isError) {
    let msg = text.slice(0, 300);
    try { msg = JSON.parse(text).message || msg; } catch {}
    throw new Error(msg);
  }
  try { return JSON.parse(text); } catch { return text; }
}

// Page cache — list_pages rows are skinny, so deal/doc views need get_page per row.
const cache = new Map<string, { page: any; ts: number }>();
const CACHE_MS = 120_000;

async function getPage(slug: string): Promise<any> {
  const hit = cache.get(slug);
  if (hit && Date.now() - hit.ts < CACHE_MS) return hit.page;
  const page = await tool("get_page", { slug });
  cache.set(slug, { page, ts: Date.now() });
  return page;
}
const invalidate = (slug: string) => cache.delete(slug);

// ---------- markdown/frontmatter builders ----------

const yamlVal = (v: any): string =>
  typeof v === "number" || typeof v === "boolean" ? String(v)
  : Array.isArray(v) ? `[${v.map((x) => JSON.stringify(String(x))).join(", ")}]`
  : JSON.stringify(String(v));

function buildMarkdown(fm: Record<string, any>, body: string): string {
  const lines = Object.entries(fm)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}: ${yamlVal(v)}`);
  return `---\n${lines.join("\n")}\n---\n\n${body.trim()}\n`;
}

const parseMoney = (v: any): number => {
  const m = String(v ?? "").trim().match(/^[^0-9.]*([0-9][0-9,]*\.?[0-9]*)\s*([kKmMbB])?/);
  if (!m) return NaN;
  const mult = ({ k: 1e3, m: 1e6, b: 1e9 } as Record<string, number>)[(m[2] || "").toLowerCase()] ?? 1;
  return Number(m[1].replace(/,/g, "")) * mult;
};
const fmtMoney = (v: any) => {
  if (String(v ?? "").includes("%")) return String(v);
  const n = parseMoney(v);
  return isFinite(n) && n > 0 ? "$" + n.toLocaleString() : String(v ?? "");
};
const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Key facts live in the BODY too (frontmatter is invisible to the brain's think/search).
function dealBody(fm: Record<string, any>, notes: string): string {
  const f = fm;
  const facts = [
    `# ${f.address || "Untitled deal"}`,
    ``,
    `Deal record — ${f.property_type || "property"} in ${f.submarket || "unknown submarket"}. Stage: ${f.stage}.`,
    ``,
    `## Key facts`,
    f.units && `- Units: ${f.units}`,
    f.year_built && `- Year built: ${f.year_built}`,
    f.asking_price && `- Asking price: ${fmtMoney(f.asking_price)}${(() => {
      const p = parseMoney(f.asking_price), u = parseFloat(String(f.units));
      return isFinite(p) && p > 0 && isFinite(u) && u > 0 ? ` (${fmtMoney(Math.round(p / u))}/unit)` : "";
    })()}`,
    f.offer_price && `- Offer price: ${fmtMoney(f.offer_price)}`,
    f.noi_in_place && `- In-place NOI: ${fmtMoney(f.noi_in_place)}`,
    f.going_in_cap && `- Going-in cap: ${f.going_in_cap}`,
    f.occupancy && `- Occupancy: ${f.occupancy}`,
    f.avg_rent && `- Avg in-place rent: ${f.avg_rent}`,
    f.loan_terms && `- Loan terms: ${f.loan_terms}`,
    f.broker && `- Broker: ${f.broker}`,
    f.verdict && `- Verdict: ${f.verdict}`,
    f.passed_reason && `- Passed because: ${f.passed_reason}`,
    f.works_at && `- Works at: ${fmtMoney(f.works_at)}`,
  ].filter((x) => x !== undefined && x !== false).join("\n");
  return `${facts}\n\n## Notes\n\n${(notes || "").trim()}\n`;
}

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

// ---------- deal assembly ----------

async function dealDocs(slug: string): Promise<any[]> {
  const links = await tool("get_links", { slug }).catch(() => []);
  const docLinks = (Array.isArray(links) ? links : []).filter((l: any) => l.link_type === "has_document");
  const docs = await Promise.all(docLinks.map(async (l: any) => {
    try {
      const p = await getPage(l.to_slug || l.to);
      return {
        slug: p.slug, title: p.title,
        doc_type: p.frontmatter?.doc_type || "other",
        doc_date: p.frontmatter?.doc_date || (p.created_at || "").slice(0, 10),
        file_path: p.frontmatter?.file_path || null,
      };
    } catch { return null; }
  }));
  return docs.filter(Boolean) as any[];
}

function checklist(stageKey: string, docs: any[]) {
  const stage = STAGES.find((s) => s.key === stageKey) || STAGES[0];
  const present = new Set(docs.map((d) => d.doc_type));
  return stage.required.map((key) => ({
    doc_type: key, label: DOC_TYPES[key] || key,
    present: present.has(key),
    doc_slug: docs.find((d) => d.doc_type === key)?.slug || null,
  }));
}

async function assembleDeal(slug: string, full = false) {
  const p = await getPage(slug);
  const fm = p.frontmatter || {};
  const docs = await dealDocs(slug);
  const stage = fm.stage || "sourcing";
  const check = checklist(stage, docs);
  const missing = check.filter((c) => !c.present).length;
  const base: any = {
    slug: p.slug, title: p.title, stage,
    fields: Object.fromEntries(DEAL_FIELDS.map((k) => [k, fm[k] ?? ""])),
    next_actions: Array.isArray(fm.next_actions) ? fm.next_actions : [],
    docs_count: docs.length, missing_required: missing,
  };
  if (full) {
    base.docs = docs;
    base.checklist = check;
    base.decision = (STAGES.find((s) => s.key === stage) || STAGES[0]).decision;
    base.body = p.compiled_truth || "";
    base.timeline = (await tool("get_timeline", { slug }).catch(() => []))
      .map((t: any) => ({ date: (t.date || "").slice(0, 10), source: t.source, summary: t.summary, detail: t.detail }))
      .reverse();
  }
  return base;
}

// Real entity pages: brokers become contacts, submarkets become places, with
// typed links — so "every deal broker X showed me" is a graph query, not a grep.
async function ensureEntity(kind: "contact" | "place", name: string): Promise<string | null> {
  const clean = String(name || "").split("(")[0].trim();
  if (!clean || /owner direct|unknown/i.test(clean)) return null;
  const slug = `${kind}-${slugify(clean)}`;
  const hit = await getPage(slug).catch(() => null);
  if (!hit) {
    const fm = { type: kind, title: clean, tags: [kind] };
    const body = `# ${clean}\n\n${kind === "contact" ? "Broker / counterparty" : "Submarket"} page — auto-created by the Deal Room. Deals link here; use backlinks to see everything connected to ${clean}.`;
    await tool("put_page", { slug, content: buildMarkdown(fm, body) });
    invalidate(slug);
  }
  return slug;
}

async function linkOnce(from: string, to: string, link_type: string) {
  const links = await tool("get_links", { slug: from }).catch(() => []);
  if ((Array.isArray(links) ? links : []).some((l: any) => (l.to_slug || l.to) === to && l.link_type === link_type)) return;
  await tool("add_link", { from, to, link_type });
}

async function wireEntities(slug: string, fm: Record<string, any>) {
  try {
    const broker = await ensureEntity("contact", fm.broker);
    if (broker) await linkOnce(slug, broker, "represented_by");
    const place = await ensureEntity("place", fm.submarket);
    if (place) await linkOnce(slug, place, "located_in");
  } catch (e: any) { console.error("entity wiring:", e.message); }
}

async function saveDeal(slug: string, fm: Record<string, any>, notes: string) {
  fm.type = "deal";
  fm.tags = ["deal"];
  const md = buildMarkdown(fm, dealBody(fm, notes));
  await tool("put_page", { slug, content: md });
  invalidate(slug);
  await wireEntities(slug, fm);
}

function extractNotes(body: string): string {
  const i = body.indexOf("## Notes");
  return i >= 0 ? body.slice(i + 8).trim() : "";
}

// ---------- document intake ----------

// General intake: file → searchable brain page (market intel / research), no deal attached.
async function intakeGeneral(filePath: string, origName?: string) {
  const name = origName || basename(filePath);
  const proc = Bun.spawn(["python3", join(DIR, "extract_text.py"), filePath], { stdout: "pipe", stderr: "ignore" });
  const stdout = await new Response(proc.stdout).text();
  const exitCode = await proc.exited;
  let text = exitCode === 0 ? stdout.trim() : "";
  if (!text) text = `(No text could be extracted from ${name} — binary or image-only file. Original kept at the path below.)`;
  const title = name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim();
  const slug = `import-${slugify(title)}`.slice(0, 80);
  const fm = { type: "note", title, file_path: filePath, doc_date: localDate(), tags: ["import"] };
  await tool("put_page", { slug, content: buildMarkdown(fm, `# ${title}\n\nSource file: ${name}\n\n---\n\n${text}`) });
  invalidate(slug);
  return slug;
}

async function intakeDocument(dealSlug: string, docType: string, filePath: string, origName?: string, docDate?: string) {
  const name = origName || basename(filePath);
  const proc = Bun.spawn(["python3", join(DIR, "extract_text.py"), filePath], { stdout: "pipe", stderr: "ignore" });
  const stdout = await new Response(proc.stdout).text();
  const exitCode = await proc.exited;
  let text = exitCode === 0 ? stdout.trim() : "";
  if (!text) text = `(No text could be extracted from ${name} — binary or image-only file. Original kept at the path below.)`;

  const docSlug = `${dealSlug}-doc-${docType}-${slugify(name).slice(0, 24)}`.replace(/-+$/, "");
  const deal = await getPage(dealSlug);
  const fm = {
    type: "document", doc_type: docType, deal: dealSlug,
    file_path: filePath, doc_date: docDate || localDate(),
    title: `${deal.frontmatter?.address || dealSlug} — ${DOC_TYPES[docType] || docType}`,
    tags: ["document", `doc-${docType}`],
  };
  const body = `# ${fm.title}\n\nSource file: ${name}\n\n---\n\n${text}`;
  await tool("put_page", { slug: docSlug, content: buildMarkdown(fm, body) });
  await tool("add_link", { from: dealSlug, to: docSlug, link_type: "has_document", context: DOC_TYPES[docType] || docType });
  await tool("add_timeline_entry", {
    slug: dealSlug, date: docDate || localDate(),
    summary: `Received: ${DOC_TYPES[docType] || docType} (${name})`, source: "document",
  });
  invalidate(dealSlug); invalidate(docSlug);
  return docSlug;
}

// ---------- deliberate AI actions ----------

async function crossCheck(dealSlug: string): Promise<any> {
  const key = loadAnthropicKey();
  if (!key) throw new Error("No ANTHROPIC_API_KEY found for cross-check");
  const docs = await dealDocs(dealSlug);
  if (docs.length < 2) throw new Error("Cross-check needs at least two documents on the deal");
  const deal = await getPage(dealSlug);
  const parts = await Promise.all(docs.slice(0, 6).map(async (d) => {
    const p = await getPage(d.slug);
    return `=== ${DOC_TYPES[d.doc_type] || d.doc_type} (${d.slug}) ===\n${(p.compiled_truth || "").slice(0, 22_000)}`;
  }));
  const timeline = await tool("get_timeline", { slug: dealSlug }).catch(() => []);
  const claims = timeline.map((t: any) => `- ${(t.date || "").slice(0, 10)} [${t.source}] ${t.summary}${t.detail ? ": " + t.detail : ""}`).join("\n");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-5",
      max_tokens: 8000,
      messages: [{ role: "user", content:
`You are a forensic CRE underwriting analyst. Below are the documents attached to one deal (${deal.frontmatter?.address || dealSlug}), plus a log of verbal claims/commitments.

Compare them and report ONLY material discrepancies — places where one source contradicts another (occupancy, rents, NOI, expenses, unit count, condition claims, dates, prices). For each: state the discrepancy in one sentence, quote or cite the two conflicting sources by document name, and say which source should be trusted and why. If numbers merely differ in vintage, say so. If you find fewer than 3 discrepancies, also list the single most aggressive assumption you can see. Use markdown bullets, no preamble.

VERBAL CLAIMS LOG:
${claims || "(none logged)"}

DOCUMENTS:
${parts.join("\n\n")}` }],
    }),
  });
  const j: any = await res.json();
  if (!res.ok) throw new Error(j?.error?.message || `Anthropic API ${res.status}`);
  const report = (j.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n").trim();
  if (!report) {
    console.error("crosscheck empty response:", JSON.stringify(j).slice(0, 800));
    throw new Error(`Cross-check came back empty (stop_reason: ${j.stop_reason || "unknown"}) — try again`);
  }
  return { report, docs_compared: docs.length };
}

async function askBrain(q: string, anchor?: string) {
  const t = await tool("think", anchor ? { question: q, anchor } : { question: q });
  return {
    answer: (t.answer || "").replace(/^#+\s*Answer\s*\n+/i, "").trim(),
    citations: (t.citations || []).map((c: any) => c.page_slug).filter(Boolean),
    gaps: t.gaps || [],
  };
}

// ---------- next actions rollup ----------

async function nextActions() {
  const rows = await tool("list_pages", { type: "deal", limit: 100 });
  const deals = await Promise.all((Array.isArray(rows) ? rows : []).map((r: any) => assembleDeal(r.slug).catch(() => null)));
  const today = localDate();
  const items: any[] = [];
  for (const d of deals.filter(Boolean) as any[]) {
    if (d.stage === "passed") {
      // The graveyard calls back: passed deals resurface on their revisit date.
      const rv = String(d.fields.revisit_on || "");
      if (/^\d{4}-\d{2}-\d{2}$/.test(rv) && rv <= today) {
        items.push({ deal: d.slug, address: d.fields.address || d.slug, date: rv,
          text: `Revisit passed deal${d.fields.works_at ? ` — works at ${fmtMoney(d.fields.works_at)}` : ""}`,
          urgency: rv < today ? "overdue" : "today" });
      }
      continue;
    }
    if (d.stage === "owned") continue;
    for (const a of d.next_actions) {
      const m = String(a).match(/^(\d{4}-\d{2}-\d{2})\s*[—–-]*\s*(.*)$/);
      const date = m ? m[1] : null;
      items.push({
        deal: d.slug, address: d.fields.address || d.slug, date, text: m ? m[2] : String(a),
        urgency: date ? (date < today ? "overdue" : date === today ? "today" : "upcoming") : "upcoming",
      });
    }
    if (d.missing_required > 0)
      items.push({ deal: d.slug, address: d.fields.address || d.slug, date: null,
        text: `${d.missing_required} required doc${d.missing_required > 1 ? "s" : ""} missing for ${d.stage}`, urgency: "docs" });
  }
  const rank: any = { overdue: 0, today: 1, docs: 2, upcoming: 3 };
  return items.sort((a, b) => rank[a.urgency] - rank[b.urgency] || String(a.date || "9999").localeCompare(String(b.date || "9999")));
}

// ---------- HTTP routes ----------

const json = (data: any, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const routes: Record<string, (req: Request, url: URL) => Promise<Response>> = {
  "/api/stats": async () => {
    const s = await tool("get_stats");
    const n = (o: any, ...k: string[]) => k.reduce((acc, key) => acc || (typeof o?.[key] === "number" ? o[key] : 0), 0);
    return json({ pages: n(s, "pages", "page_count"), chunks: n(s, "chunks", "chunk_count") });
  },

  "/api/board": async () => {
    const rows = await tool("list_pages", { type: "deal", limit: 100 });
    const deals = (await Promise.all((Array.isArray(rows) ? rows : []).map((r: any) => assembleDeal(r.slug).catch(() => null)))).filter(Boolean);
    return json({ stages: STAGES.map(({ key, label, decision }) => ({ key, label, decision })), deals });
  },

  "/api/deal": async (req, url) => {
    if (req.method === "POST") {
      const b = await req.json();
      const slug = b.slug || `deal-${slugify(b.address || "untitled")}`;
      if (!b.slug) {
        const existing = await getPage(slug).catch(() => null);
        if (existing) return json({ error: `A deal already exists at this address — open it instead (its pass memo and notes would be destroyed by re-creating).`, slug, exists: true }, 409);
      }
      const fm: Record<string, any> = { stage: b.stage || "sourcing" };
      for (const k of DEAL_FIELDS) if (b[k] !== undefined && b[k] !== "") fm[k] = b[k];
      if (b.next_actions) fm.next_actions = b.next_actions;
      fm.title = b.address || slug;
      await saveDeal(slug, fm, b.notes || "");
      await tool("add_timeline_entry", { slug, date: b.created_date || localDate(), summary: `Deal created (${fm.stage})`, source: "stage" }).catch(() => {});
      return json({ slug });
    }
    return json(await assembleDeal(url.searchParams.get("slug") || "", true));
  },

  "/api/deal/update": async (req) => {
    const b = await req.json();
    const p = await getPage(b.slug);
    const fm = { ...(p.frontmatter || {}) };
    const oldStage = fm.stage;
    for (const k of [...DEAL_FIELDS, "stage", "next_actions"]) if (b[k] !== undefined) fm[k] = b[k];
    fm.title = fm.address || p.title;
    const notes = b.notes !== undefined ? b.notes : extractNotes(p.compiled_truth || "");
    await saveDeal(b.slug, fm, notes);
    if (b.stage && b.stage !== oldStage)
      await tool("add_timeline_entry", { slug: b.slug, date: localDate(), summary: `Stage: ${oldStage} → ${b.stage}${b.stage === "passed" && fm.passed_reason ? ` — ${fm.passed_reason}` : ""}`, source: "stage" }).catch(() => {});
    return json(await assembleDeal(b.slug, true));
  },

  "/api/deal/log": async (req) => {
    const b = await req.json();
    await tool("add_timeline_entry", {
      slug: b.slug, date: b.date || localDate(),
      summary: b.summary, detail: b.detail || undefined, source: b.source || "note",
    });
    invalidate(b.slug);
    return json({ ok: true });
  },

  "/api/intake": async (req) => {
    const ct = req.headers.get("content-type") || "";
    let dealSlug = "", docType = "other", filePath = "", origName = "", docDate = "";
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      dealSlug = String(form.get("deal") || "");
      docType = String(form.get("doc_type") || "other");
      const file = form.get("file") as File | null;
      if (!file) return json({ error: "no file" }, 400);
      origName = basename(file.name).replace(/[^\w.() -]/g, "_");
      const general = !dealSlug || dealSlug === "__brain__";
      if (!general) await getPage(dealSlug); // throws if the deal doesn't exist — also rejects traversal-y slugs
      const dir = join(FILES_DIR, general ? "_brain" : slugify(dealSlug));
      mkdirSync(dir, { recursive: true });
      filePath = join(dir, origName);
      await Bun.write(filePath, file);
      if (general) return json({ doc_slug: await intakeGeneral(filePath, origName), general: true });
    } else {
      const b = await req.json();
      dealSlug = b.deal; docType = b.doc_type || "other"; filePath = b.path; docDate = b.date || "";
      if (!existsSync(filePath)) return json({ error: `file not found: ${filePath}` }, 400);
    }
    const docSlug = await intakeDocument(dealSlug, docType, filePath, origName || undefined, docDate || undefined);
    return json({ doc_slug: docSlug });
  },

  "/api/crosscheck": async (req) => json(await crossCheck((await req.json()).slug)),

  "/api/ask": async (req) => {
    const b = await req.json();
    if (!b.q) return json({ error: "empty question" }, 400);
    return json(await askBrain(b.q, b.anchor || undefined));
  },

  "/api/next-actions": async () => json(await nextActions()),

  "/api/intel": async () => {
    const rows = await tool("list_pages", { type: "note", limit: 15, sort: "created_desc" });
    return json((Array.isArray(rows) ? rows : []).map((p: any) => ({ slug: p.slug, title: p.title || p.slug })));
  },

  "/api/search": async (_req, url) => {
    const r = await tool("query", { query: url.searchParams.get("q") || "", limit: 10, expand: false });
    return json((Array.isArray(r) ? r : r?.results || []).map((p: any) => ({ slug: p.slug, score: p.score ?? 0 })));
  },

  "/api/page": async (_req, url) => {
    const p = await getPage(url.searchParams.get("slug") || "");
    return json({ slug: p.slug, title: p.title, content: p.compiled_truth || "", file_path: p.frontmatter?.file_path || null });
  },

  "/api/doctypes": async () => json(Object.entries(DOC_TYPES).map(([key, label]) => ({ key, label }))),

  "/api/graph": async () => {
    const rows = await tool("list_pages", { type: "deal", limit: 100 });
    const nodes: any[] = [{ id: "root", label: "Deal Room brain", type: "root", size: 30 }];
    const links: any[] = [];
    const seenHub = new Set<string>();
    const hub = (id: string, label: string, type: string, size: number, parent?: string) => {
      if (!seenHub.has(id)) {
        seenHub.add(id);
        nodes.push({ id, label, type, size });
        if (parent) links.push({ source: parent, target: id, kind: "hub" });
      }
    };
    for (const r of Array.isArray(rows) ? rows : []) {
      try {
        const p = await getPage(r.slug);
        const fm = p.frontmatter || {};
        const street = String(fm.address || p.title).split(",")[0];
        nodes.push({ id: r.slug, label: street, type: "deal", slug: r.slug, stage: fm.stage, size: 9 + Math.min(Number(fm.units) || 8, 48) / 6 });
        const sm = fm.submarket ? String(fm.submarket) : "Unknown";
        hub("sm:" + sm, sm, "submarket", 13, "root");
        links.push({ source: "sm:" + sm, target: r.slug, kind: "in" });
        const brokerName = String(fm.broker || "").split("(")[0].trim();
        if (brokerName && !/owner direct/i.test(brokerName)) {
          hub("br:" + brokerName, brokerName, "broker", 10);
          links.push({ source: "br:" + brokerName, target: r.slug, kind: "rel" });
        }
        for (const d of await dealDocs(r.slug)) {
          nodes.push({ id: d.slug, label: DOC_TYPES[d.doc_type] || d.doc_type, type: "document", slug: d.slug, size: 5.5 });
          links.push({ source: r.slug, target: d.slug, kind: "doc" });
        }
      } catch {}
    }
    hub("intel", "Market intel", "intelhub", 16, "root");
    const intel = await tool("list_pages", { type: "note", limit: 26, sort: "created_desc" }).catch(() => []);
    for (const p of Array.isArray(intel) ? intel : []) {
      nodes.push({ id: p.slug, label: String(p.title || p.slug).slice(0, 30), type: "intel", slug: p.slug, size: 4.5 });
      links.push({ source: "intel", target: p.slug, kind: "in" });
    }
    return json({ nodes, links });
  },
};

// ---------- boot ----------

async function ensureBrain() {
  try { await fetch(GBRAIN_URL, { method: "HEAD" }); } catch {
    const gbrain = `${process.env.HOME}/.bun/bin/gbrain`;
    const port = new URL(GBRAIN_URL).port || "4819";
    console.log(`brain not running — starting gbrain serve --http on :${port}`);
    Bun.spawn([gbrain, "serve", "--http", "--port", port], { stdout: "ignore", stderr: "ignore", env: process.env as Record<string, string> });
    for (let i = 0; i < 30; i++) {
      await Bun.sleep(1000);
      try { await fetch(GBRAIN_URL, { method: "HEAD" }); return; } catch {}
    }
    console.error("brain did not come up — is another gbrain process holding the lock?");
  }
}
await ensureBrain();

Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  idleTimeout: 180,
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/" || url.pathname === "/index.html")
      return new Response(Bun.file(join(DIR, "index.html")));
    if (url.pathname === "/map")
      return new Response(Bun.file(join(DIR, "map.html")));
    const route = routes[url.pathname];
    if (!route) return json({ error: "not found" }, 404);
    try { return await route(req, url); }
    catch (e: any) { return json({ error: e.message || "server error" }, 500); }
  },
});

console.log(`Deal Room v2 → http://localhost:${PORT}  (brain: ${GBRAIN_URL})`);

// Warm the page cache so the first board render is instant, and keep it warm.
const warm = () => nextActions().catch(() => {});
warm();
setInterval(warm, CACHE_MS - 10_000);

// ---------- inbox watcher ----------
// Drop files in dealroom/inbox/ → filed as market intel.
// Drop files in dealroom/inbox/<deal-slug>/ → attached to that deal, type inferred from filename.
import { readdirSync, statSync, renameSync } from "fs";
const INBOX = join(DIR, "inbox");
mkdirSync(INBOX, { recursive: true });

async function processInbox() {
  let entries: string[] = [];
  try { entries = readdirSync(INBOX); } catch { return; }
  for (const entry of entries) {
    if (entry.startsWith(".") || entry === "_failed") continue;
    const full = join(INBOX, entry);
    const st = statSync(full);
    const jobs: { path: string; deal: string | null; name: string }[] = [];
    if (st.isDirectory()) {
      for (const f of readdirSync(full)) {
        if (f.startsWith(".")) continue;
        jobs.push({ path: join(full, f), deal: entry, name: f });
      }
    } else {
      jobs.push({ path: full, deal: null, name: entry });
    }
    for (const job of jobs) {
      // skip files still being written (mtime < 5s ago)
      try { if (Date.now() - statSync(job.path).mtimeMs < 5000) continue; } catch { continue; }
      try {
        if (job.deal) {
          await getPage(job.deal); // must be a real deal slug
          const dir = join(FILES_DIR, slugify(job.deal));
          mkdirSync(dir, { recursive: true });
          const dest = join(dir, basename(job.name));
          renameSync(job.path, dest);
          await intakeDocument(job.deal, inferDocType(job.name), dest, job.name);
          console.log(`[inbox] → ${job.deal}: ${job.name} (${inferDocType(job.name)})`);
        } else {
          const dir = join(FILES_DIR, "_brain");
          mkdirSync(dir, { recursive: true });
          const dest = join(dir, basename(job.name));
          renameSync(job.path, dest);
          await intakeGeneral(dest, job.name);
          console.log(`[inbox] → brain: ${job.name}`);
        }
      } catch (e: any) {
        console.error(`[inbox] failed ${job.name}: ${e.message}`);
        try { mkdirSync(join(INBOX, "_failed"), { recursive: true }); renameSync(job.path, join(INBOX, "_failed", basename(job.name))); } catch {}
      }
    }
  }
}
setInterval(() => processInbox().catch(() => {}), 20_000);

// ---------- night shift (opt-in: NIGHT_SHIFT=1) ----------
// Nightly: (a) free markdown backup of the whole brain; (b) auto cross-check any
// active deal whose document set changed since the last run (costs cents per deal).
const MARKER = join(DIR, ".night-shift.json");
async function nightShift() {
  const state = (() => { try { return JSON.parse(readFileSync(MARKER, "utf8")); } catch { return { lastRun: "", docCounts: {} }; } })();
  const today = localDate();
  if (state.lastRun === today) return;
  state.lastRun = today;

  const backupDir = join(DIR, "backups", today);
  mkdirSync(backupDir, { recursive: true });
  Bun.spawn([`${process.env.HOME}/.bun/bin/gbrain`, "export", "--dir", backupDir], { stdout: "ignore", stderr: "ignore", env: process.env as Record<string, string> });
  console.log(`[night-shift] backup → ${backupDir}`);

  const rows = await tool("list_pages", { type: "deal", limit: 100 }).catch(() => []);
  for (const r of Array.isArray(rows) ? rows : []) {
    try {
      const p = await getPage(r.slug);
      const stage = p.frontmatter?.stage;
      if (stage === "passed" || stage === "owned" || stage === "sourcing") continue;
      const docs = await dealDocs(r.slug);
      if (docs.length < 2 || state.docCounts[r.slug] === docs.length) continue;
      state.docCounts[r.slug] = docs.length;
      const cc = await crossCheck(r.slug);
      const reportSlug = `${r.slug}-crosscheck-${today}`;
      await tool("put_page", { slug: reportSlug, content: buildMarkdown(
        { type: "document", doc_type: "memo", deal: r.slug, doc_date: today, title: `${p.frontmatter?.address || r.slug} — Cross-check ${today}`, tags: ["document", "doc-memo"] },
        `# Automated cross-check — ${today}\n\n${cc.report}`) });
      await tool("add_link", { from: r.slug, to: reportSlug, link_type: "has_document" });
      await tool("add_timeline_entry", { slug: r.slug, date: today, summary: `Night shift: cross-checked ${cc.docs_compared} documents — review the report`, source: "note" });
      invalidate(r.slug);
      console.log(`[night-shift] cross-checked ${r.slug}`);
    } catch (e: any) { console.error(`[night-shift] ${r.slug}: ${e.message}`); }
  }
  await Bun.write(MARKER, JSON.stringify(state));
}
if (process.env.NIGHT_SHIFT === "1") {
  setTimeout(() => nightShift().catch(() => {}), 30_000);
  setInterval(() => nightShift().catch(() => {}), 6 * 3600 * 1000);
  console.log("night shift: ON (nightly backup + auto cross-check on changed deals)");
}
