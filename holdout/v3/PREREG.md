# Holdout v3 — pre-registration (written 2026-12-18, before any holdout video was downloaded or viewed)

Split rule between v3 and the v4 reserve, fixed before looking at any reserved data:
- Mendeley (doi:10.17632/kgbb3yn47p.2), side view, squat + push-up, good + bad:
  unused subjects with an ODD number -> v3 (005, 009, 011, 015, 017, 019, 021, 023);
  unused subjects with an EVEN number -> stay reserved for v4 (006, 008, 012, 014, 018, 020, 022, 024, 026).
- MM-Fit (zenodo 7672767): w00 and w12 -> v3; w13 stays reserved for v4.
- Plank: one or more people who are not dvids-840093 / dvids-825280, side view, from a rule-3 source.
- No clip is dropped after the engine has been run on it. A clip may be excluded only for reasons visible in the
  video itself (wrong exercise, person out of frame, file unreadable), recorded with `excluded: <reason>` before sealing.
- Labels are made from the original frames (slit-scan + frame strips) and from dataset labels, never from the engine.
- The engine is not run on any v3 clip before the single official measurement.
