#!/usr/bin/env python3
"""Lädt ein GGUF-Modell von Hugging Face (optionale SHA-256-Prüfung)."""
from __future__ import annotations
import argparse
import hashlib
import os
import sys
import urllib.request

DEFAULT_REPO = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"
DEFAULT_FILE = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
BASE = "https://huggingface.co"
MODELS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "models")

def human(n: int) -> str:
    val = float(n)
    for unit in ("B", "KB", "MB", "GB"):
        if val < 1024: return f"{val:.1f} {unit}"
        val /= 1024
    return f"{val:.1f} TB"

def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""): h.update(chunk)
    return h.hexdigest().lower()

def download(url: str, dest: str, expected_sha256: str | None = None, dry_run: bool = False) -> int:
    if dry_run:
        print(f"DRY-RUN:\n  {url}\n  → {dest}"); return 0
    if not url.startswith("https://"):
        print("FEHLER: Nur HTTPS-Downloads erlaubt.", file=sys.stderr); return 1
    os.makedirs(os.path.dirname(os.path.abspath(dest)), exist_ok=True)
    tmp = dest + ".part"
    req = urllib.request.Request(url, headers={"User-Agent": "DinGelSchwinG-Downloader/1.13"})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:  # noqa: S310
            total = int(resp.headers.get("Content-Length") or 0); done = 0
            with open(tmp, "wb") as f:
                while chunk := resp.read(1024 * 256):
                    f.write(chunk); done += len(chunk)
                    if total: sys.stdout.write(f"\r  {human(done)} / {human(total)} ({done * 100 // max(total, 1)}%)   ")
                    else: sys.stdout.write(f"\r  {human(done)}   ")
                    sys.stdout.flush()
        actual = sha256_file(tmp); print(f"\nSHA-256: {actual}")
        if expected_sha256 and actual != expected_sha256.strip().lower():
            os.remove(tmp)
            if os.path.exists(dest): os.remove(dest)
            print("❌ SHA-256 stimmt nicht überein – Datei verworfen.", file=sys.stderr); return 1
        if not expected_sha256: print("⚠️ Keine --sha256-Prüfsumme angegeben.")
        os.replace(tmp, dest); print(f"✅ Fertig: {dest} ({human(os.path.getsize(dest))})"); return 0
    except Exception:
        for path in (tmp, dest):
            if os.path.exists(path): os.remove(path)
        raise

def main() -> int:
    parser = argparse.ArgumentParser(description="GGUF-Modell für den lokalen Agenten laden")
    parser.add_argument("--repo", default=DEFAULT_REPO); parser.add_argument("--file", default=DEFAULT_FILE)
    parser.add_argument("--out", default=None); parser.add_argument("--sha256", default=None)
    parser.add_argument("--dry-run", action="store_true"); args = parser.parse_args()
    dest = args.out or os.path.join(MODELS_DIR, os.path.basename(args.file))
    try: return download(f"{BASE}/{args.repo}/resolve/main/{args.file}", dest, args.sha256, args.dry_run)
    except Exception as exc:  # noqa: BLE001
        print(f"❌ Download fehlgeschlagen: {exc}", file=sys.stderr); return 1

if __name__ == "__main__": sys.exit(main())
