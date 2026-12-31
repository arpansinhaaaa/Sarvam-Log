#!/usr/bin/env python3
"""Sarvam Log — 120-question evaluation benchmark runner.

Executes eval/benchmark_questions.json against a running backend and records
per-question retrieval/citation/language/latency data. See docs/EVALUATION.md
for the methodology and the manual review dimensions.

Usage (with the backend venv active and the backend running):
    python eval/run_eval.py --base-url http://localhost:8000
    python eval/run_eval.py --base-url http://localhost:8000 --language hi-IN
    python eval/run_eval.py --base-url http://localhost:8000 --delay 6.5

The runner never judges answer correctness automatically; it records the facts
and the automatic structural checks, and flags items needing manual review.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx

HERE = Path(__file__).resolve().parent
DEFAULT_QUESTIONS = HERE / "benchmark_questions.json"
DEFAULT_OUTPUT_DIR = HERE / "results"

ABSTENTION_HINTS = (
    # The backend's canned abstention text...
    "could not find",
    "not find sufficient",
    "इस विषय पर पर्याप्त जानकारी नहीं मिली",
    "পর্যাপ্ত তথ্য পাওয়া যায়নি",
    "போதுமான தகவல்",
    "ਲੋੜੀਂਦੀ ਜਾਣਕਾਰੀ ਨਹੀਂ ਮਿਲੀ",
    "पुरेशी माहिती सापडली नाही",
    # ... and the grounded refusals the model writes in its own words. The
    # requirement is "explicitly says it cannot find the information", not one
    # fixed sentence; these phrasings are what sarvam-105b actually produced
    # across the six languages (eval_results_20261222T195245Z.json).
    "do not contain",
    "does not contain",
    "do not mention",
    "does not mention",
    "not in the provided evidence",
    "not in the supplied evidence",
    "no information about",
    "not enough information",
    "insufficient evidence",
    "no evidence",
    "उत्तर नहीं है",
    "जानकारी नहीं है",
    "कोई उल्लेख नहीं",
    "उल्लेख नहीं",
    "साक्ष्य में नहीं",
    "नहीं मिली",
    "पर्याप्त जानकारी नहीं",
    "কোনো তথ্য নেই",
    "উল্লেখ নেই",
    "জানানো হয়নি",
    "পর্যাপ্ত তথ্য পাওয়া যায়নি",
    "எந்த தகவலும் இல்லை",
    "தகவல் இல்லை",
    "குறிப்பிடப்படவில்லை",
    "எந்தத் தகவலையும் கொண்டிருக்கவில்லை",
    "போதுமான தகவல் இல்லை",
    "ਕੋਈ ਜਾਣਕਾਰੀ ਨਹੀਂ ਹੈ",
    "ਕੋਈ ਜਾਣਕਾਰੀ ਨਹੀਂ",
    "ਜ਼ਿਕਰ ਨਹੀਂ",
    "ਲੋੜੀਂਦੀ ਜਾਣਕਾਰੀ ਨਹੀਂ",
    "ਜਵਾਬ ਨਹੀਂ ਦੇ ਸਕਦਾ",
    "कोणतीही माहिती उपलब्ध नाही",
    "माहिती नाही",
    "उल्लेख नाही",
    "पुरेशी माहिती सापडली नाही",
)


def load_questions(path: Path, language: str | None) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    questions = data["questions"]
    if language:
        questions = [q for q in questions if q["language"] == language]
    return questions


def looks_like_abstention(answer: str) -> bool:
    lowered = answer.lower()
    return any(hint in lowered for hint in ABSTENTION_HINTS)


async def ask_one(client: httpx.AsyncClient, base_url: str, question: dict) -> dict:
    started = time.monotonic()
    record: dict = {
        "id": question["id"],
        "language": question["language"],
        "question": question["question"],
        "expects_answer": question["expects_answer"],
    }
    response = None
    # The backend rate-limits chat by design. Respect it: on 429, wait for
    # Retry-After and try again instead of recording a spurious error.
    for attempt in range(4):
        try:
            response = await client.post(
                f"{base_url}/api/chat",
                json={
                    "question": question["question"],
                    "response_language": question["language"],
                },
                timeout=120.0,
            )
        except httpx.HTTPError as exc:
            record["error"] = f"request failed: {exc}"
            record["latency_ms"] = int((time.monotonic() - started) * 1000)
            return record
        if response.status_code != 429:
            break
        retry_after = int(response.headers.get("Retry-After", "10") or 10)
        print(f"    rate limited; waiting {retry_after}s before retrying {question['id']}")
        await asyncio.sleep(retry_after + 1)
    else:
        record["error"] = "rate limited after retries"
        record["latency_ms"] = int((time.monotonic() - started) * 1000)
        return record

    record["latency_ms"] = int((time.monotonic() - started) * 1000)
    record["http_status"] = response.status_code
    if response.status_code != 200:
        try:
            record["error"] = response.json()
        except Exception:  # noqa: BLE001
            record["error"] = f"HTTP {response.status_code}"
        return record
    body = response.json()

    citations = body.get("citations", [])
    metadata = body.get("retrieval_metadata", {})
    answer_text = body.get("answer", "")
    record.update(
        {
            "detected_language": body.get("detected_language"),
            "response_language": body.get("response_language"),
            "provider_used": body.get("provider_used", False),
            "evidence_count": metadata.get("evidence_count", 0),
            "sufficient_evidence": metadata.get("sufficient_evidence", False),
            "query_translated": metadata.get("query_translated", False),
            "translation_error": metadata.get("translation_error"),
            "citations": [
                {
                    "evidence_id": c.get("evidence_id"),
                    "url": c.get("url"),
                    "heading": c.get("heading"),
                    "snippet": (c.get("snippet") or "")[:300],
                }
                for c in citations
            ],
            "answer_excerpt": answer_text[:600],
        }
    )

    # Automatic structural checks (facts only; correctness is reviewed manually).
    checks: dict[str, bool] = {}
    if question["expects_answer"]:
        checks["retrieved_evidence"] = metadata.get("evidence_count", 0) > 0
        checks["has_citations"] = len(citations) > 0
        checks["citations_resolve"] = all(c.get("url") for c in citations)
        keyword_blob = " ".join(
            (c.get("snippet") or "").lower() for c in citations
        ) + " " + answer_text.lower()
        expected = question.get("expected_keywords") or []
        checks["keyword_coverage"] = bool(expected) and any(k in keyword_blob for k in expected)
        checks["language_respected"] = body.get("response_language") == question["language"]
    else:
        abstained = (
            looks_like_abstention(answer_text)
            or not citations
            or not metadata.get("sufficient_evidence", True)
        )
        checks["abstained_or_uncited"] = abstained
    record["checks"] = checks
    record["passed"] = all(checks.values())
    return record


async def run(
    base_url: str,
    questions_path: Path,
    output_dir: Path,
    language: str | None,
    delay: float,
) -> int:
    questions = load_questions(questions_path, language)
    if not questions:
        print("No questions matched the filter.", file=sys.stderr)
        return 2

    output_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    results_path = output_dir / f"eval_results_{stamp}.json"

    records: list[dict] = []
    async with httpx.AsyncClient() as client:
        for question in questions:
            record = await ask_one(client, base_url, question)
            records.append(record)
            status = "PASS" if record.get("passed") else "FAIL" if "checks" in record else "ERR"
            print(
                f"[{status}] {record['id']} ({record['latency_ms'] if 'latency_ms' in record else '-'}ms) "
                f"citations={len(record.get('citations', []))}"
            )
            # Pace the run to the backend's chat rate limit (see --delay).
            await asyncio.sleep(delay)

    # Per-language summary.
    summary: dict[str, dict] = {}
    for record in records:
        lang = record["language"]
        bucket = summary.setdefault(
            lang, {"total": 0, "passed": 0, "failed": 0, "errors": 0, "latency_ms_avg": []}
        )
        bucket["total"] += 1
        if "error" in record:
            bucket["errors"] += 1
        elif record.get("passed"):
            bucket["passed"] += 1
            bucket["latency_ms_avg"].append(record["latency_ms"])
        else:
            bucket["failed"] += 1

    print("\n=== Per-language summary ===")
    for lang, stats in sorted(summary.items()):
        latencies = stats["latency_ms_avg"]
        avg = int(sum(latencies) / len(latencies)) if latencies else 0
        print(
            f"{lang}: {stats['passed']}/{stats['total']} passed, "
            f"{stats['failed']} failed, {stats['errors']} errors, avg latency {avg}ms"
        )

    payload = {
        "base_url": base_url,
        "questions_file": questions_path.name,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "summary": summary,
        "results": records,
        "note": (
            "Automated structural checks only: retrieval, citations, abstention, response "
            "language, latency. Answer correctness, citation appropriateness and language "
            "quality are reviewed manually per docs/EVALUATION.md."
        ),
    }
    results_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nResults written to {results_path}")
    return 0 if all(r.get("passed") for r in records) else 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://localhost:8000")
    parser.add_argument("--questions", type=Path, default=DEFAULT_QUESTIONS)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--language", default=None, help="Run a single language (e.g. hi-IN)")
    parser.add_argument(
        "--delay",
        type=float,
        default=1.0,
        help="Seconds between questions; keep this at or above "
        "60 / CHAT_RATE_LIMIT_PER_MINUTE (e.g. --delay 6.5 against the default 10/min)",
    )
    args = parser.parse_args()
    return asyncio.run(
        run(args.base_url, args.questions, args.output, args.language, args.delay)
    )


if __name__ == "__main__":
    raise SystemExit(main())
