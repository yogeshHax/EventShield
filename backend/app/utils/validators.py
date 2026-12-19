"""Small validation and parsing helpers shared by routers."""
from __future__ import annotations

import re

SAFE_TEXT = re.compile(r"[<>]")


def clean_text(value: str | None, max_length: int = 4000) -> str:
    """Trim text and strip angle brackets to keep stored content safe for rendering."""
    if not value:
        return ""
    return SAFE_TEXT.sub("", str(value)).strip()[:max_length]
