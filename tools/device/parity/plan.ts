/**
 * C2 parity study (diagnostic, docs/parity/C2.md): plans of the manually
 * started `Parity` workflow. From the device-replay plan (replay.ts plan) it
 * keeps the core clips (squat and push-up clips that have a `dark` degraded
 * run; no negative clip), clean and `dark`:
 *
 *   clips.json    what prepare-clips.sh must cut (PlannedClip entries);
 *   android.json  one app replay per clip × profile × variant. A variant is
 *                 a copy of the clip file whose name carries a mark the test
 *                 build reads (NitroPoseExercises.openReplay): `base` (no
 *                 mark, the app as it is), `cbl` (bilinear chroma), `wts`
 *                 (the web page's timestamps);
 *   web.json      one browser run per clip × profile × variant (web.ts),
 *                 Mendeley clips only: every app/web count difference of C2
 *                 is on them, and the browser runs at 3–4 frames a second.
 *                 The MM-Fit w20 clips get the pixel comparison only.
 *
 *   yarn tsx tools/device/parity/plan.ts <replay plan.json> <out dir> [android shards]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import type { PlannedClip } from '../replayLib';

export const ANDROID_VARIANTS = ['base', 'cbl', 'wts'] as const;
export const PROFILES = ['clean', 'dark'] as const;
export type Profile = (typeof PROFILES)[number];
/** Web variants per profile (page.mjs); raw-frame ones need a declared range. */
export const WEB_VARIANTS: Record<Profile, readonly string[]> = {
  clean: ['video', 'vcanvas', 'nearest'],
  dark: ['video', 'vcanvas', 'nearest', 'bilinear'],
};

export type ParityRun = PlannedClip & { profile: Profile; variant: string };

/** File of a variant: `<clip>[.dark][.<mark>].mp4`. */
export function variantFile(file: string, variant: string): string {
  return variant === 'base' ? file : file.replace(/\.mp4$/, `.${variant}.mp4`);
}

export function parityPlans(plan: readonly PlannedClip[], shards: number) {
  const core = [
    ...new Set(
      plan
        .filter(
          (p) =>
            p.degrade?.profile === 'dark' &&
            /^(squat|pushup)-/.test(p.clipId) &&
            (p.exercise === 'squat' || p.exercise === 'pushup')
        )
        .map((p) => p.clipId)
    ),
  ].sort();
  const pick = (clipId: string, profile: Profile): PlannedClip => {
    const e = plan.find(
      (p) =>
        p.clipId === clipId &&
        !p.g6 &&
        (profile === 'dark' ? p.degrade?.profile === 'dark' : !p.degrade)
    );
    if (!e) throw new Error(`no ${profile} run of ${clipId} in the plan`);
    return e;
  };
  const clips: PlannedClip[] = [];
  const android: ParityRun[] = [];
  const web: ParityRun[] = [];
  core.forEach((clipId, i) => {
    for (const profile of PROFILES) {
      const e = pick(clipId, profile);
      clips.push(e);
      for (const variant of ANDROID_VARIANTS) {
        android.push({
          ...e,
          id: `${clipId}--${profile}--${variant}`,
          file: variantFile(e.file, variant),
          detector: 'mp-full',
          shard: i % shards,
          profile,
          variant,
        });
      }
      // MM-Fit w20 (the other full-range source): pixel comparison only.
      const variants = clipId.includes('-mendeley-')
        ? WEB_VARIANTS[profile]
        : clipId.includes('-mmfit-w20-')
          ? ['vcanvas']
          : [];
      for (const variant of variants) {
        web.push({
          ...e,
          id: `${clipId}--${profile}--${variant}`,
          profile,
          variant,
        });
      }
    }
  });
  return { core, clips, android, web };
}

if (require.main === module) {
  const [planFile, outDir, shardsArg] = process.argv.slice(2);
  if (!planFile || !outDir) {
    console.error(
      'usage: plan.ts <replay plan.json> <out dir> [android shards]'
    );
    process.exit(2);
  }
  const plan = JSON.parse(readFileSync(planFile, 'utf8')) as PlannedClip[];
  const p = parityPlans(plan, Number(shardsArg ?? 6));
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    path.join(outDir, 'clips.json'),
    JSON.stringify(p.clips, null, 1)
  );
  writeFileSync(
    path.join(outDir, 'android.json'),
    JSON.stringify(p.android, null, 1)
  );
  writeFileSync(path.join(outDir, 'web.json'), JSON.stringify(p.web, null, 1));
  console.log(
    `core clips ${p.core.length}; clip files ${p.clips.length}; android runs ${p.android.length}; web runs ${p.web.length}`
  );
}
