"""Line-level diff helpers shared by change summaries and the Change Tracker."""

from __future__ import annotations

import difflib


def diff_lines(old_content: str, new_content: str) -> tuple[list[str], list[str]]:
    """Return every added and removed line between two stored versions."""
    old_lines = old_content.splitlines()
    new_lines = new_content.splitlines()
    matcher = difflib.SequenceMatcher(a=old_lines, b=new_lines, autojunk=True)
    added: list[str] = []
    removed: list[str] = []
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag in ("insert", "replace"):
            added.extend(new_lines[j1:j2])
        if tag in ("delete", "replace"):
            removed.extend(old_lines[i1:i2])
    return added, removed


def non_empty_lines(lines: list[str]) -> list[str]:
    """Trimmed, non-blank lines for display samples."""
    return [line.strip() for line in lines if line.strip()]
