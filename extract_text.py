#!/usr/bin/env python3
"""Extract plain text from a deal document. Usage: extract_text.py <file>
Supports: pdf (pypdf), docx (textutil), xlsx/csv (openpyxl/raw), md/txt (raw).
Prints extracted text to stdout; exits 3 if the format is unsupported."""
import subprocess
import sys
from pathlib import Path

MAX_CHARS = 120_000


def pdf_text(path: Path) -> str:
    from pypdf import PdfReader
    reader = PdfReader(str(path))
    return "\n\n".join(page.extract_text() or "" for page in reader.pages)


def docx_text(path: Path) -> str:
    out = subprocess.run(
        ["/usr/bin/textutil", "-convert", "txt", "-stdout", str(path)],
        capture_output=True, text=True, timeout=60,
    )
    return out.stdout


def xlsx_text(path: Path) -> str:
    import openpyxl
    wb = openpyxl.load_workbook(str(path), data_only=True, read_only=True)
    parts = []
    for ws in wb.worksheets:
        rows = []
        for row in ws.iter_rows(values_only=True):
            cells = ["" if c is None else str(c) for c in row]
            if any(cells):
                rows.append(" | ".join(cells).rstrip(" |"))
            if len(rows) > 400:
                rows.append("… (sheet truncated)")
                break
        if rows:
            parts.append(f"## Sheet: {ws.title}\n" + "\n".join(rows))
    return "\n\n".join(parts)


def main() -> int:
    path = Path(sys.argv[1])
    ext = path.suffix.lower()
    try:
        if ext == ".pdf":
            text = pdf_text(path)
        elif ext in (".docx", ".doc", ".rtf"):
            text = docx_text(path)
        elif ext in (".xlsx", ".xlsm"):
            text = xlsx_text(path)
        elif ext in (".md", ".txt", ".csv", ".tsv"):
            text = path.read_text(errors="replace")
        else:
            return 3
    except Exception as e:  # noqa: BLE001 — report, don't crash intake
        print(f"[extraction failed: {e}]", file=sys.stderr)
        return 4
    text = text.strip()
    if len(text) > MAX_CHARS:
        text = text[:MAX_CHARS] + "\n\n… (truncated)"
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
