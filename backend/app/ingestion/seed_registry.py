"""Entry point for ``python -m app.ingestion.seed_registry``.

The ingestion CLI lives in ``app.ingestion.__main__``; this module makes the
documented ``python -m app.ingestion.seed_registry`` command work directly.
"""

from __future__ import annotations

from app.ingestion.__main__ import main

if __name__ == "__main__":
    raise SystemExit(main("seed_registry"))
