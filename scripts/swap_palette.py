"""One-shot script to swap the legacy deep-blue palette to the new sage
palette across the mobile app. Run from project root.

    python scripts/swap_palette.py

The mapping is intentionally conservative — only exact hex matches are
swapped. Files in nutriSenseApp/constants/theme.ts are skipped because
that file already declares the new palette directly.
"""
import re
from pathlib import Path


COLOR_MAP = {
    "#0A1E45": "#1F3329",
    "#102850": "#2C5840",
    "#1B4080": "#3F7D58",
    "#2D5BA8": "#5C9B75",
    "#4FACDE": "#7CA982",
    "#E8F6FD": "#E5EFE7",
    "#EEF3FB": "#EBF3EE",
    "#F4F7FC": "#F4F7F2",
    "#F8FAFD": "#F7FAF6",
    "#0F1E3D": "#1F3329",
    "#E5E9F2": "#DDE5DD",
    "#F0F3FA": "#EAEFEA",
    "#EEF1F8": "#E8EDE7",
}


SKIP_REL = {"nutriSenseApp/constants/theme.ts"}


def main() -> None:
    base = Path("nutriSenseApp")
    files = []
    for sub in ("app", "components", "contexts", "hooks", "lib"):
        files += list((base / sub).rglob("*.tsx"))
        files += list((base / sub).rglob("*.ts"))

    changed = 0
    for f in files:
        rel = f.as_posix()
        if rel in SKIP_REL:
            continue
        text = f.read_text(encoding="utf-8")
        original = text
        for old, new in COLOR_MAP.items():
            text = re.sub(re.escape(old), new, text, flags=re.IGNORECASE)
        if text != original:
            f.write_text(text, encoding="utf-8")
            changed += 1
            print(f"  updated: {rel}")

    print(f"\nTotal files changed: {changed}")


if __name__ == "__main__":
    main()
