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

---

# Holdout v4 — addendum (written 2026-12-21, before any v4 video, label file or frame was downloaded or viewed)

v4 uses only the reserve fixed above on 2026-12-18. Nothing from v3 or dev moves into v4.

## Sources and selection rule

1. **Mendeley Multi-View Fitness** (doi:10.17632/kgbb3yn47p.2, CC BY 4.0): every file of the dataset's
   `Dataset Exercise-wise/{squat,push_up}/{good,bad}/side/` folders for subjects 006, 008, 012, 014, 018, 020, 022,
   024, 026 — up to 36 clips. The list comes from the dataset's public folder API, not from looking at videos.
   If a subject has no file in a folder, that clip is simply missing (recorded in the README).
2. **MM-Fit w13** (zenodo 7672767, CC BY 4.0): every set labelled in the authors' `w13_labels.csv` (from the
   authors' `mm-fit.zip`) whose exercise is squats, pushups, lunges or situps. Clip = labelled set from 3.0 s before
   its first frame to 1.5 s after its last frame (30 fps), as in dev and v3. Squat and push-up sets are the core group;
   lunge and sit-up sets are reported apart ("ngoài nhóm lõi"). Rep counts are the authors' numbers.
   Negatives: every rest gap between two consecutive labelled sets of w13 where at least one of the two sets is a
   squat, push-up, lunge or sit-up set, cut from 3.0 s after the end of the earlier set to 3.5 s before the start of
   the later one (same rule as v3), kept if that window is at least 10 s long.
3. **Plank:** DVIDS videos (dvidshub.net, page marked PUBLIC DOMAIN, U.S. Government work) found with the site's own
   search for "plank" (type video, sort relevance), taken in the site's result order, whose title or description
   says that someone does a front plank (on forearms or hands). Not taken: variants that are not the app's plank
   (side plank, walking plank, TRX/suspension or supine plank, rope or lateral plank drills, plank with hand raise or
   leg extension, "3 way plank"), results unrelated to the exercise ("plank holders/owner"), the dev and v3 videos
   (840093, 825280, 871026, 832907, 773312), and, because a person's identity cannot be checked across videos, every
   video of the series that holds the dev knee-demo clips 548723 and 551038 (author Capt. Matthew Holfinger, U.S.
   Marine Corps TECOM) and every video naming the person of that series' plank videos (GySgt Gates, e.g. 753559).
   Applied to the result pages 1-3 read on 2026-12-21 (page text only, no video played), this gives, in order:
   **859787** (ACFT - Plank), **745041** (PFT Planks), **789259** (CNP Plank Challenge), **757662** (One Minute Plank
   Challenge); next in line if one of them has no usable clip: 1025375. At most 4 videos, at most 2 clips per video.
   A clip is one continuous plank hold by one person, inside one shot (no cut), whole body in frame, camera fixed, no
   on-screen graphic over the body and no second person in frame; it starts at least 0.2 s after the hold or shot
   starts and ends at least 0.2 s before the hold, shot or graphic ends; at most 60 s. Within a video, the two
   longest such holds are taken. Side view -> core; any other view -> reported apart (`inView: false`).

## Fixed before labelling

- A clip may be excluded only for reasons visible in the video file itself (wrong exercise, person out of frame,
  file unreadable, byte-identical duplicate of another file, graphic over the body), written as `excluded: <reason>`
  in the manifest before sealing. No clip is dropped or relabelled after any engine run.
- Labels come only from: the dataset authors' labels (MM-Fit reps and set boundaries), and looking at original
  frames (slit-scans, contact sheets) rendered on a CI runner, encrypted to the PM's key, decrypted only in the PM's
  sandbox and deleted after labelling. Mendeley clips: two independent blind labellers + reconciliation rule of v3
  (`LABEL_PROTOCOL.md`). Never from the engine, never from landmarks except to place the slit column and pixelate heads.
- The engine (`packages/core`, `packages/session`, eval, gates, any counter) is not run on any v4 clip before the
  single official measurement. v4 is measured exactly once.
- Core in-view group (M1-6 threshold): squat side or front, push-up side, plank side. Everything else is reported apart.
