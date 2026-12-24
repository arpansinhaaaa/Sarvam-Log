"""Command-line entry points for ingestion.

Usage:
    python -m app.ingestion.seed_registry    # populate the source registry
    python -m app.ingestion.run_once        # one full ingestion pass
"""

from __future__ import annotations

import asyncio
import sys

from app.core.logging import configure_logging


async def _seed() -> int:
    from app.ingestion.registry import seed_registry

    added = await seed_registry()
    print(f"Source registry seeded: {added} source(s) added.")
    return 0


async def _run_once() -> int:
    from app.ingestion.pipeline import run_once

    result = await run_once(trigger="manual")
    print(
        f"Ingestion job {result['job_id']}: {result['status']} — "
        f"{result['pages_processed']} page(s) processed, {result['pages_changed']} changed."
    )
    return 0


def main(module: str) -> int:
    # INFO-level logging so the crawl shows discovery counts and periodic
    # progress lines instead of sitting silently until the end.
    configure_logging()
    match module:
        case "seed_registry":
            return asyncio.run(_seed())
        case "run_once":
            return asyncio.run(_run_once())
        case _:
            print(f"Unknown ingestion module: {module}", file=sys.stderr)
            return 2


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: python -m app.ingestion <seed_registry|run_once>", file=sys.stderr)
        raise SystemExit(2)
    raise SystemExit(main(sys.argv[1]))
