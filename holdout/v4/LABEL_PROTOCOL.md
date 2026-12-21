# Blind labelling protocol — holdout v4, Mendeley clips (PM, 2026-12-18; paths updated for v4 on 2026-12-21)

You are an independent labeller. You label exercise clips BY EYE from two kinds of images. You must NOT run any
exercise engine or pose code, must NOT read anything under `packages/`, `fixtures/` or `tools/` of the repository,
and must NOT look at another labeller's output (`labels/*.json` files other than your own). Only read the images
listed for you and this file. Do not try to identify any person. Do not copy the images anywhere.

Images (directory `/home/claude/hv4/.cache/sheets/`, decrypted locally, never committed):
- `slit/<id>.slit.jpg` — slit-scan: one pixel column per video frame, taken through the HIPS (squat clips) or the
  SHOULDERS (push-up clips). Time runs left to right, 60 px per second, a white tick and the time in seconds every
  second, 10 s per row (rows stacked top to bottom). The body shows as a band that moves down and up.
  Squat: hips go DOWN in the image at the bottom of a rep. Push-up: shoulders go DOWN in the image at the bottom.
- `sheets/<id>.jpg` — contact sheet: up to 24 frames of the clip in time order with the clip time in ms printed on
  each; heads are pixelated.

Clip ids: `<exercise>-mendeley-s<subject>-<good|bad>-side`. "good"/"bad" is the dataset's clip-level form label
(a starting point only). All clips are filmed from the side.

## What to produce for every clip

1. `reps` — number of full repetitions. Counting rule (same as the project's dev labels):
   - one rep = one full cycle top → bottom → top that STARTS inside the clip;
   - the first cycle counts only if the clip's first frames are still at the start (top) position, within about the
     top quarter of the range of motion; a clip that starts already going down or at the bottom: that first partial
     cycle is NOT counted;
   - the last cycle counts only if the person is back at the top in the last frames; a cycle cut off by the clip end
     is NOT counted;
   - shallow reps still count as reps if they are a visible down-and-up cycle of the same movement (about a quarter
     of the amplitude of the other reps or more). Tiny bounces do not.
   - movement that is not the exercise (walking in, getting down to the floor, standing up, adjusting) is not a rep.
2. `bottomsS` — the approximate time in seconds (one decimal) of the bottom of every counted rep, read off the
   slit-scan ticks. Its length must equal `reps`.
3. `uncountedCycles` — list of {atS, why} for every visible partial/extra cycle you did NOT count.
4. `window` — {fromMs, toMs, reason}: the stretch of the clip that contains only the exercise (cut off getting into
   position at the start and getting up at the end, if any). If the whole clip is exercise, use 0 and the clip end.
5. `startsAtTop`, `endsAtTop` — booleans.
6. Push-up clips only — `faults`: judge the body line on the contact sheet using these written criteria
   (hip line = straight line from shoulder to ankle; "torso thickness" = front-to-back depth of the trunk):
   - `pushup.hipSag` grade `clear`: hips lower than the shoulder–ankle line by AT LEAST HALF a torso thickness, or the
     lower back visibly curved downward at a glance, at the top AND bottom of at least half of the reps.
     grade `mild`: lower than the line by LESS than half a torso thickness, or only at the bottom / only in a few reps.
   - `pushup.hipPike` grade `clear`: hips higher than the shoulder–ankle line by at least half a torso thickness, an
     inverted V visible at a glance, in at least half of the reps. grade `mild`: less than that, or only a few reps.
   - If you hesitate between two grades, choose the LOWER one (mild rather than clear, none rather than mild).
   - Give {ruleId, grade, fromMs, toMs, gradeReason} for each fault you see; an empty list means a straight body.
   - Other things you notice (very shallow range, knees on the floor, head dropping, elbows) go in `notes`, not in
     `faults`.
   Squat clips: `faults` stays empty; put what you see (depth, torso lean, heels) in `notes`.
7. `confidence` — "high", "medium" or "low" for the rep count, and one sentence why if not high.
8. `visibility` — one sentence: is the whole body in frame, is anything blocking the person, does anyone else walk
   through, is the camera moving.

## Output

Write ONE JSON file at the path you are given: a list of objects
`{"id", "reps", "bottomsS", "uncountedCycles", "window", "startsAtTop", "endsAtTop", "faults", "notes",
"confidence", "visibility"}`, one per clip, in the order given. Then reply with only: the file path, and a table of
id → reps → confidence. Work clip by clip; look at the slit-scan first, then the sheet. If the two disagree, say so
in `notes` and lower the confidence.
