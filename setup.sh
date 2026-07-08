#!/bin/bash
# Deal Room preflight — checks every prerequisite and tells you exactly what to
# fix, in plain English. Run it before (and after) following the setup guide.
#   bash setup.sh
set -u

PASS=0; FAIL=0; WARN=0
ok()   { printf "  \033[32m✓\033[0m %s\n" "$1"; PASS=$((PASS+1)); }
bad()  { printf "  \033[31m✗\033[0m %s\n      → %s\n" "$1" "$2"; FAIL=$((FAIL+1)); }
warn() { printf "  \033[33m!\033[0m %s\n      → %s\n" "$1" "$2"; WARN=$((WARN+1)); }
say()  { printf "\n\033[1m%s\033[0m\n" "$1"; }

say "Deal Room preflight"

say "System"
if [ "$(uname)" = "Darwin" ]; then ok "macOS detected"; else
  warn "Not macOS ($(uname))" "The brain and app run elsewhere, but Word-document extraction is Mac-only."; fi
if command -v brew >/dev/null 2>&1; then ok "Homebrew installed"; else
  bad "Homebrew missing" 'Install it first: /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" — takes ~5 min'; fi
if xcode-select -p >/dev/null 2>&1; then ok "Xcode Command Line Tools present"; else
  warn "Xcode Command Line Tools not found" "brew will install them on first use — that download is big (~10-20 min). It is not stuck; let it finish."; fi

say "Engines"
if command -v bun >/dev/null 2>&1; then ok "bun $(bun --version)"; else
  bad "bun missing" "brew install bun"; fi
if command -v ollama >/dev/null 2>&1; then ok "ollama installed"; else
  bad "ollama missing" "brew install ollama && brew services start ollama"; fi
if curl -s --max-time 3 http://localhost:11434/api/tags >/dev/null 2>&1; then
  ok "ollama is running"
  if curl -s --max-time 3 http://localhost:11434/api/tags | grep -q nomic-embed-text; then
    ok "embedding model present (nomic-embed-text)"
  else
    bad "embedding model missing" "ollama pull nomic-embed-text  (~275MB, one time)"
  fi
else
  bad "ollama not running" "brew services start ollama   (then re-run this script)"
fi

say "The brain"
GBRAIN="$HOME/.bun/bin/gbrain"
if command -v gbrain >/dev/null 2>&1 || [ -x "$GBRAIN" ]; then
  ok "gbrain installed"
else
  bad "gbrain missing" 'bun install -g github:garrytan/gbrain — then add it to your PATH: export PATH="$HOME/.bun/bin:$PATH"'
fi
if [ -d "$HOME/.gbrain" ]; then ok "brain initialized (~/.gbrain exists)"; else
  bad "brain not initialized" "gbrain init --pglite --embedding-model ollama:nomic-embed-text"; fi
GBRAIN_PROCS=$(pgrep -f "gbrain serve" 2>/dev/null | wc -l | tr -d ' ')
if [ "$GBRAIN_PROCS" -gt 1 ]; then
  bad "multiple gbrain servers running ($GBRAIN_PROCS)" "The database allows ONE owner. Kill extras: pkill -f 'gbrain serve' — the Deal Room restarts its own."
elif [ "$GBRAIN_PROCS" -eq 1 ]; then ok "one gbrain server running (correct)"; else
  ok "no gbrain server running (the Deal Room will start one)"; fi

say "Document extraction"
if command -v python3 >/dev/null 2>&1; then
  ok "python3 present"
  python3 -c "import pypdf" 2>/dev/null && ok "pypdf (PDF extraction)" || bad "pypdf missing" "python3 -m pip install --user pypdf"
  python3 -c "import openpyxl" 2>/dev/null && ok "openpyxl (Excel extraction)" || bad "openpyxl missing" "python3 -m pip install --user openpyxl"
else
  bad "python3 missing" "xcode-select --install  (or: brew install python3)"
fi

say "This app"
DIR="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$DIR/.env" ] && grep -q "^GBRAIN_TOKEN=gbrain_" "$DIR/.env" 2>/dev/null; then
  ok "brain token configured (.env)"
else
  bad "no brain token" "gbrain auth create dealroom   → copy the token → cp .env.example .env → paste it in"
fi
if grep -qs "^ANTHROPIC_API_KEY=sk-" "$DIR/.env" 2>/dev/null || [ -n "${ANTHROPIC_API_KEY:-}" ]; then
  ok "Anthropic API key found (AI buttons enabled)"
else
  warn "no Anthropic API key" "Optional: search and the board work without it. The Cross-check / Ask buttons need one (console.anthropic.com) and cost cents per use."
fi
if lsof -iTCP:4820 -sTCP:LISTEN >/dev/null 2>&1; then
  warn "port 4820 already in use" "The Deal Room may already be running — check http://localhost:4820 before starting a second one."
fi

say "Result"
printf "  %d passed · %d failed · %d warnings\n" "$PASS" "$FAIL" "$WARN"
if [ "$FAIL" -eq 0 ]; then
  printf "\n  \033[32mReady.\033[0m Start it:  bun run server.ts   →  http://localhost:4820\n\n"
else
  printf "\n  Fix the ✗ items above (each has its command), then run this again.\n\n"
  exit 1
fi
