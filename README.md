# Fintok Deal Room

A local deal room for small CRE investors, built on top of [gbrain](https://github.com/garrytan/gbrain)
(Garry Tan's open-source second brain). Every deal, document, broker call, and
newsletter becomes one connected, searchable memory that lives on your laptop —
organized the way investment decisions actually work.

Built in an afternoon with Claude; runs forever without it. MIT licensed.

## What it does

- **Pipeline board** — 8 lifecycle stages (Sourcing → … → Owned, plus Passed),
  each labeled with the decision it exists to make. Cards show $/unit, cap, and
  a missing-docs count.
- **Stage-aware document checklist** — each stage lists the documents you must
  have before you're allowed to decide (Screening: rent roll + T-12;
  Under Contract: PSA, inspection, Phase I, title, survey, leases, estoppels).
- **Add files** — drop any PDF / Word / Excel / text file onto a deal or into
  the general brain; text is extracted, indexed locally, and connected.
- **Commitments log** — one box per deal: what the broker said, timestamped
  forever.
- **Pass memos** — passing a deal requires a one-line why + the price it would
  have worked at. Your private comp set.
- **Mind map** (`/map`) — the whole brain as a connected graph. Query it and
  the camera flies to the answer.
- **Inbox watcher** — drop files into `inbox/` (→ market intel) or
  `inbox/<deal-slug>/` (→ that deal, document type inferred from the filename:
  "rent roll", "estoppel", "Phase I"…). Filed, extracted, and indexed within
  ~30 seconds. Failures land in `inbox/_failed/`.
- **Entity graph** — brokers become `contact-*` pages and submarkets become
  `place-*` pages, linked with typed edges (`represented_by`, `located_in`).
  "Every deal this broker ever showed me" is one backlinks query. Backfill an
  existing brain with `bun run backfill_entities.ts`.
- **Revisit ticklers** — passing a deal asks for an optional revisit date
  (loan maturity, listing expiry). When it arrives, the deal resurfaces in the
  needs-attention strip with its works-at price.
- **Night Shift** (opt-in: `NIGHT_SHIFT=1 bun run server.ts`) — nightly
  markdown backup of the whole brain to `backups/`, plus an automatic
  cross-check on any active deal whose document set changed that day (report
  saved to the deal + timeline note; costs a few cents per changed deal).
- **Deliberate AI** (never ambient):
  - *Cross-check documents* — forensic pass comparing OM vs T-12 vs rent roll
    vs your call log; returns cited discrepancies (a few cents per run).
  - *Ask* — cited answers from your own pages, with an explicit list of what
    the brain doesn't know (~8s, ~cents).
  - Keyword search is instant, local, and free.

## Quick start

Prereqs: macOS, [Homebrew](https://brew.sh), an Anthropic API key (optional —
only for the AI buttons).

```bash
# 1. The engines
brew install bun ollama
brew services start ollama
ollama pull nomic-embed-text

# 2. The brain (local database, no server, no cloud) — pinned to a tested version
bun install -g github:garrytan/gbrain#058f448
gbrain init --pglite --embedding-model ollama:nomic-embed-text

# 3. This app
git clone https://github.com/benfan87/fintok-dealroom.git dealroom && cd dealroom
bash setup.sh                      # preflight — tells you exactly what's missing
gbrain auth create dealroom        # copy the token it prints
cp .env.example .env               # paste the token in
bun run server.ts                  # → http://localhost:4820
```

Anything broken? `bash setup.sh` diagnoses every prerequisite with the exact fix
command. (The gbrain pin is the version this app was tested against — bump it
deliberately, not accidentally.)

The server auto-starts the brain's HTTP mode (port 4819) if it isn't running.
Feed it with the **⇪ Add files** button, or bulk-import a folder of markdown:
`gbrain import ~/my-notes/`.

Want demo data to play with? `bun run demo_data.ts seed` and
`bun run demo_bulk.ts seed` create ~50 fictional deals with documents and call
logs. Remove them all with `bun run demo_data.ts wipe`.

## The one rule: a single brain owner

gbrain's local database (PGLite) allows ONE process at a time. Run
`gbrain serve --http` (this app does it for you) and connect every client —
including Claude Code — to that server:

```bash
gbrain connect http://localhost:4819/mcp --token <token> --install
```

Never run a second `gbrain serve` (e.g. an old stdio MCP registration); the
newcomer will hang waiting for the lock.

## Architecture

| Piece | What | Port |
|---|---|---|
| `gbrain serve --http` | Owns the local database; MCP over HTTP | 4819 |
| `server.ts` (Bun) | UI + JSON API; speaks MCP to the brain | 4820 |
| Ollama | Local embeddings (free, private) | 11434 |
| `extract_text.py` | PDF/docx/xlsx/text → plain text (pypdf, textutil, openpyxl) | — |

Data model: deals are pages with structured frontmatter (stage, price, cap,
broker, works-at) whose key facts are ALSO written into the body — the brain's
search/synthesis only sees body text. Documents link to deals with typed
`has_document` edges; calls and stage changes are timeline entries.
Everything is markdown underneath — you can leave anytime.

Python deps for extraction: `python3 -m pip install --user pypdf openpyxl`
(macOS `textutil` handles Word docs natively).

## License

MIT — see [LICENSE](LICENSE). Not affiliated with gbrain; it's just great.
Nothing here is investment advice, and the demo data is entirely fictional.
