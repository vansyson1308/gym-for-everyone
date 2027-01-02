"""The voice a pack speaks with (R34). Pure, so its test needs no TTS."""

from __future__ import annotations


def voice_label(voice: str) -> str:
    return f"VieNeu-TTS v3 Turbo · {voice}"


def pack_voice(old_label: str | None, voice: str, remake_all: bool) -> str:
    """The manifest's voice. One pack speaks with one voice: a new voice is
    taken only when every clip is made again in this run (--redo all)."""
    new = voice_label(voice)
    if old_label in (None, new) or remake_all:
        return new
    raise ValueError(
        f"the committed pack speaks as {old_label!r}; a pack in {new!r} needs every clip made again (--redo all)"
    )
