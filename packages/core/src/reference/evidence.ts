/**
 * The evidence register (content/evidence, R21): what a lesson says, on what
 * basis, what the camera can measure of it, and what is still to be read or
 * reviewed. The checks keep it honest: an unread source supports nothing.
 */
import type { Bilingual } from '../muscles/evidence';

export type EvidenceReference = {
  title: string;
  url: string;
  /** Date it was read, or null: named, not read. */
  opened: string | null;
};

export type EvidenceClaim = {
  id: string;
  claim: Bilingual;
  /** study: read in the cited papers. decision: this project's choice. */
  basis: 'study' | 'decision';
  population: string | null;
  variation: string;
  references: string[];
  limitations: string;
  /** What the camera must see to measure it; null when it is not measured. */
  viewing: string | null;
  measurable: boolean;
  /** How the app gets from joints to a statement, or "none". */
  inference: string;
};

export type EvidenceRegister = {
  schemaVersion: 1;
  exerciseId: string;
  contentVersion: string;
  lastReview: string;
  /** `pending`, or who reviewed it and when. */
  expertReview: 'pending' | { reviewer: string; date: string };
  references: Record<string, EvidenceReference>;
  claims: EvidenceClaim[];
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function checkEvidence(
  r: EvidenceRegister,
  known: { exercises: readonly string[] }
): string[] {
  const e: string[] = [];
  const fail = (s: string) => e.push(`${r.exerciseId}: ${s}`);
  if (r.schemaVersion !== 1) fail('schemaVersion must be 1');
  if (!known.exercises.includes(r.exerciseId)) fail('unknown exercise');
  if (!/^\d+\.\d+\.\d+$/.test(r.contentVersion))
    fail('contentVersion must be x.y.z');
  if (!DATE.test(r.lastReview)) fail('lastReview must be a date');
  if (
    r.expertReview !== 'pending' &&
    !(r.expertReview?.reviewer && DATE.test(r.expertReview?.date ?? ''))
  )
    fail('an expert review needs the reviewer and the date');
  for (const [id, ref] of Object.entries(r.references)) {
    if (!ref.title || !ref.url) fail(`reference ${id} needs title and url`);
    if (ref.opened !== null && !DATE.test(ref.opened))
      fail(`reference ${id}: opened must be a date or null`);
  }
  const seen = new Set<string>();
  for (const c of r.claims) {
    if (seen.has(c.id)) fail(`claim ${c.id} twice`);
    seen.add(c.id);
    if (!c.claim?.vi || !c.claim.en) fail(`${c.id}: needs vi and en`);
    if (!c.variation || !c.limitations || !c.inference)
      fail(`${c.id}: needs variation, limitations and inference`);
    for (const x of c.references)
      if (!r.references[x]) fail(`${c.id}: unknown reference ${x}`);
    if (c.basis === 'study') {
      if (!c.population) fail(`${c.id}: a study needs its population`);
      if (
        !c.references.length ||
        c.references.some((x) => !r.references[x]?.opened)
      )
        fail(`${c.id}: a study claim may only cite sources that were read`);
    } else if (c.basis !== 'decision') fail(`${c.id}: unknown basis`);
    if (c.measurable !== (c.viewing !== null))
      fail(`${c.id}: say what the camera must see exactly when it is measured`);
    if (!c.measurable && c.inference !== 'none')
      fail(`${c.id}: nothing is inferred from what is not measured`);
  }
  return e;
}
