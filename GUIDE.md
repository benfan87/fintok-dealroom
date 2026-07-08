# The Deal Room: Give Your Real Estate Business a Memory

*The complete setup guide — free, no gate, no course at the end. By Ben @ Fintok.*

---

I spent a week building an AI second brain for my real estate business, and this
guide is everything I did, in order, with every command you need. By the end you'll
have what I have: every deal you've ever looked at, every document, every broker
call, and every newsletter you read — as one connected memory that lives on your
laptop, costs about $0/month to run, answers questions with citations, and keeps
working no matter which AI model you use next year.

**Time:** about an hour. **Skill bar:** if you can install apps and paste into a
terminal, you're qualified. **Cost:** hardware you own + literal cents when you ask
the AI to think.

> **What this is NOT.** It's not an underwriting model — Excel stays the model of
> record. It's not a CRM. And it's not a chatbot demo. It's a filing cabinet with
> a librarian inside, organized the way deals actually move.

---

## 1 · Why memory beats models

Here's the thing everyone gets backwards about AI right now: they're paying for
intelligence and renting it by the month. The model answers your question, forgets
you existed, and next year there's a new model.

Flip it. **AI that knows real estate is a commodity. AI that knows YOUR deals is a
moat.** Every rent roll you've audited, every inspection that caught a "new roof"
that was actually a coating job, every deal you passed on and the exact price where
it would have worked — that's proprietary data no model ships with. Put it in one
place, make it searchable, and every AI you ever use becomes an analyst with ten
years at your shop.

The best part: the expensive model does the one-time work — the setup, the backfill,
building the dashboard — and then leaves. The memory stays. It's plain files on
your machine. That's the whole thesis: **the model was never the moat. The memory is.**

And the single most underrated feature for investors: **the graveyard.** Every deal
you pass gets a one-line memo and a works-at price. Eighteen months of passing on
deals = a private comp set nobody else has. When the broker calls back saying
"seller just dropped 300k," you check your own memory in five seconds instead of
re-underwriting from scratch.

---

## 2 · What you need

- [ ] A Mac (Apple Silicon). Core works elsewhere; this guide is Mac-first.
- [ ] [Homebrew](https://brew.sh) — the Mac's app installer for developer tools.
- [ ] Claude Code (or any coding agent) — one command: `npm install -g @anthropic-ai/claude-code`, or use the desktop app.
- [ ] An Anthropic API key — **optional**, only for the "thinking" features.
- [ ] ~1 hour.

**What things cost, honestly:**

| Action | Cost |
|---|---|
| Storing documents | $0 (your disk) |
| Searching (keyword or semantic) | $0 (local embeddings via Ollama) |
| A cited AI answer from your files | ~2–5¢ |
| A cross-check of all docs on one deal | ~5–10¢ |

Fifty questions a month ≈ the price of one coffee.

---

## 3 · Install the brain (15 min)

The brain is [gbrain](https://github.com/garrytan/gbrain) — open-source, built by
Garry Tan (yes, the YC president) to run his own AI agents. It stores everything as
pages in a local database, finds things by meaning AND keyword, links related pages
automatically, and — my favorite feature — tells you what it *doesn't* know when it
answers.

Paste these one at a time into Terminal:

```bash
# The runtime + the local embedding engine (this is what makes search free)
brew install bun ollama
brew services start ollama
ollama pull nomic-embed-text

# The brain itself — local database, 2-second setup, zero cloud
# (pinned to the version this guide was tested against)
bun install -g github:garrytan/gbrain#058f448
export PATH="$HOME/.bun/bin:$PATH"
gbrain init --pglite --embedding-model ollama:nomic-embed-text

# Health check
gbrain doctor
```

And whenever anything feels off — before you dig through error messages — run
the preflight from the repo: `bash setup.sh`. It checks all fourteen
prerequisites and prints the exact fix command for anything missing.

What just happened: you installed a database that lives in `~/.gbrain`, and a small
local AI model (274MB) that turns your documents into searchable math — on your
machine, for free, forever.

> ⚠️ **The one rule: ONE brain owner.** The local database allows exactly one
> process to touch it at a time. Everything in this guide connects through a single
> HTTP server (next section). If something ever "hangs waiting for a lock," you have
> two brains running — kill one.

---

## 4 · Feed it (the part that matters)

A brain is only as good as what you put in it. Here's what to gather — and this
table is useful even if you never install anything, because it's the documents-that-
matter list for any deal:

| Document | What it tells you | Watch for |
|---|---|---|
| Offering memo | The seller's story + ask | Pro forma NOI dressed as in-place; rents above the comp evidence |
| Rent roll | Unit-by-unit truth | MTM tenants >15%; same-day lease signings; side deals |
| T-12 | Real income & expenses | Tax line at the OLD assessment; expenses under benchmarks |
| LOI | Your committed terms | DD too short for Phase I; deposit hard before DD ends |
| PSA | The binding contract | Missing contingencies; reps that die at closing |
| Leases + estoppels | What tenants actually owe | Rents that don't match the roll; verbal side agreements |
| Inspection / PCA | The capex you're really buying | "New roof" = coating; end-of-life systems |
| Phase I | Environmental liability | Any REC; report older than 180 days |
| Title + survey | What encumbers the dirt | Liens; encroachments; no legal access |
| Loan quote / appraisal / insurance | What the deal costs to own | Effective rate w/ fees; proceeds gaps; premiums 2x the T-12 line |
| Settlement + deed | The closing truth | Deposits not credited; tax prorations off old values |

Plus the unstructured gold: **call notes, emails, and every newsletter you read.**
The magic answers come from connecting deal documents to market intel.

**Bulk-load a folder** (markdown/text — 600 files took me 90 seconds):

```bash
gbrain import ~/Documents/deal-notes/
```

PDFs, Word docs, and spreadsheets go in through the Deal Room's upload button
(next section), which extracts their text automatically.

Privacy, spelled out: documents are stored and searched **entirely on your
machine**. The only thing that ever leaves is the specific excerpts sent to the AI
when you press an AI button — and that's your call, per question.

---

## 5 · Wire it to your AI (5 min)

Run the brain as a server and connect Claude to it:

```bash
gbrain auth create claude-code       # prints a token — save it
nohup gbrain serve --http --port 4819 > ~/.gbrain/serve-http.log 2>&1 &
gbrain connect http://localhost:4819/mcp --token <YOUR_TOKEN> --install
```

Open a fresh Claude Code session and ask: *"Search my brain — what do my sources
say about [anything you fed it]?"* You should watch it call the brain, pull your
actual documents, and answer with citations — plus a list of what it doesn't know.
That moment is the product.

---

## 6 · Build the Deal Room

Two paths. Same destination: a local dashboard organized around a truth of this
business — **every stage of a deal exists to make one decision, and every decision
has documents you must have before you're allowed to make it.**

### Path A — clone mine (5 minutes)

```bash
git clone https://github.com/benfan87/fintok-dealroom.git dealroom && cd dealroom
gbrain auth create dealroom          # another token, for the app
cp .env.example .env                 # paste the token in
python3 -m pip install --user pypdf openpyxl
bun run server.ts                    # → http://localhost:4820
```

You get: the pipeline board, stage checklists, file upload with PDF/Word/Excel
extraction, the commitments log, pass memos, the AI buttons, and the mind map at
`/map`. Want it pre-populated to explore? `bun run demo_data.ts seed` creates
fictional deals; `bun run demo_data.ts wipe` removes them.

### Path B — have AI build yours (the fun one)

This is the deeper point: you don't adopt software anymore, you *describe* it.
Paste this into Claude Code and iterate from what it gives you:

> Build me a local web app called Deal Room on top of my gbrain server
> (http://localhost:4819/mcp, MCP protocol, bearer token in .env). Bun server +
> single HTML page, minimal white design.
>
> Data model: deals are brain pages with frontmatter (stage, address, units,
> asking_price, going_in_cap, broker, passed_reason, works_at) — write key facts
> into the page BODY too, since brain search only sees body text. Documents are
> pages linked to deals with has_document edges. Calls/notes are timeline entries.
>
> Screens: (1) a pipeline board with stages Sourcing, Screening, Offer/LOI, Under
> Contract, Financing, Closing, Owned, Passed — each column labeled with the
> decision made at that stage, cards showing $/unit, cap, and missing required
> docs; (2) a deal drawer with a facts grid, a stage-aware document checklist
> (Screening needs rent-roll + T-12; Under Contract needs PSA, inspection,
> Phase I, title, survey, leases, estoppels), file upload that extracts text from
> PDF/docx/xlsx (pypdf/textutil/openpyxl) and files it as a linked page, a
> quick-log box for broker calls, and the deal timeline; (3) a "needs attention"
> strip of overdue/today next-actions across deals.
>
> AI is deliberate, never ambient: a Cross-check button that sends all of a
> deal's documents to the Anthropic API and returns only cited discrepancies,
> and an Ask button using the brain's think op (returns answer + citations +
> gaps). Passing a deal must require a one-line reason and a works-at price.

That prompt is the app. Everything else is taste.

---

## 7 · The daily ten minutes

How I actually use it, most mornings:

1. **Read the attention strip.** Overdue in red (DD expiring, docs owed), today in
   gold. This is deadline-driven, not feed-driven — contract dates are binding.
2. **Triage anything new.** New OM → new deal card → the checklist spawns and
   immediately shows what's missing. Ask for it while the coffee's hot.
3. **Log every call, the minute it ends.** "Broker says seller will carry 10% at
   6%" — one line, timestamped forever. When the inspection contradicts him in
   three weeks, you negotiate with receipts.
4. **Pass with discipline.** One line on why + the price where it works. Thirty
   seconds now; a private comp set forever.

Three habits, and the brain compounds: every call logged, every pass priced, every
document in the day it arrives.

---

## 8 · The prompts that pay

Free tier first — **keyword search is instant and costs nothing**: `Zinsco`,
`seller carry`, `estoppel` across every page you own.

Then the cents-tier, where the brain earns its keep:

**Portfolio questions (Ask AI):**
- *What's my current exposure in [submarket] across active deals?*
- *Look at every deal I've passed on — what patterns show up in my pass reasons?*
- *Which passed deals would work if the seller came down to my works-at price?*
- *What have brokers told me on calls that never showed up in the documents?*
- *Across my inspection reports, which building problems keep recurring and what do they cost?*
- *What are my sources saying about CRE debt right now?*

**Per-deal questions (in the drawer):**
- *Summarize the negotiation history — where's my leverage?*
- *What do I still need before I can waive contingencies?*
- *Based on these documents, what should my retrade number be, line by line?*

**And the one button that sells the whole system: Cross-check.** It reads every
document on a deal and reports only contradictions — with sources. Mine caught an
OM claiming full occupancy against the comp report's vacancy data, marketing rents
double the actual comp average, and the seller's purchase price from seven years
earlier. That's retrade ammunition for a dime.

Every answer ends with citations AND a "what the brain doesn't know" list. An
analyst who shows their work and admits their gaps — that's rarer than it should be.

---

## 9 · The map

Open `localhost:4820/map` and you're looking at your business as a galaxy: deals
orbiting submarkets, documents clustered around deals, brokers bridging the deals
they've shown you, your market intel as its own constellation.

Type a question. The map dims, the camera flies to the exact document that answers
it, and its connections light up. That's not a visualization gimmick — it's the
truthful picture of what you built: knowledge that's *connected*, where the answer
to any question is three links away.

---

## 10 · When something breaks

- **"Timed out waiting for lock"** → two brains running. `ps aux | grep gbrain`,
  kill the extra, keep the HTTP server.
- **Blank page** → hard refresh (⌘⇧R). Still blank? Is the server running?
- **Search returns nothing** → is Ollama up? `brew services start ollama`.
- **AI buttons error** → the ANTHROPIC_API_KEY isn't set where the server can see it.
- **Windows?** The brain and app run; document extraction is Mac-first (Word
  extraction uses a macOS tool). PDFs and spreadsheets still work via Python.
- **Exit strategy** → `gbrain export --dir ./my-brain/` dumps everything to plain
  markdown. It was never locked in — it's your folder.

---

## 11 · The power-ups (already built in)

Four upgrades ship with the Deal Room — turn them on when the basic habit sticks:

- **The inbox folder.** Stop even opening the app to file things: drop any file
  into `dealroom/inbox/` and it becomes searchable market intel; drop it into
  `inbox/<deal-slug>/` and it attaches to that deal with the document type
  inferred from the filename. Save email attachments straight to the folder —
  that's your email integration, no plumbing required.
- **The entity graph.** Every broker and submarket is a real page with typed
  links. Ask "show me everything connected to [broker]" and it's a graph lookup,
  not a search. Run `bun run backfill_entities.ts` once to wire existing deals.
- **Revisit dates.** When you pass a deal, it asks: *revisit when?* Put the
  seller's loan maturity or the listing expiry there. The graveyard calls you
  back on the right morning — with your works-at price attached.
- **Night Shift.** Start the server with `NIGHT_SHIFT=1` and every night you
  get a full markdown backup of the brain, plus an automatic cross-check of any
  active deal whose documents changed that day. You wake up to "the estoppel
  contradicts the rent roll" without having asked.

Beyond that, gbrain itself has more to grow into: the overnight "dream cycle"
(auto-enriches and links entities — costs real API money, opt in deliberately),
voice capture from your phone via iOS Shortcuts, image search (photo of a
building → every related page), and pointing Obsidian at the exported markdown
for a second window.

But start with the hour. Feed it one deal's documents and one month of newsletters,
ask it one hard question, and watch it answer with citations from your own files.

The model leaves. The memory doesn't.

— Ben

---

*Appendix A — every command in this guide, in order, in one block. Appendix B —
the document taxonomy table. Appendix C — the stage/checklist table. [All three
printed at the end of the full doc.]*
