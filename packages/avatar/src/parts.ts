/**
 * Which body parts a form rule talks about, so a faulted rule can tint the
 * avatar (docs/DESIGN.md §6.3). Joint refs follow @gfe/core naming:
 * `knee` (sideless: both sides), `left_knee`, `mid_hip`.
 */
import type { PartKey, PartName } from './types';

/** Structural subset of @gfe/core's ExerciseDef used here. */
export type RuleSource = {
  angles: ReadonlyArray<{
    id: string;
    kind?: string;
    points: readonly string[];
  }>;
  formRules: ReadonlyArray<{
    id: string;
    type: string;
    angle?: string;
    points?: readonly string[];
    from?: string;
    to?: string;
    numerator?: readonly string[];
    denominator?: readonly string[];
  }>;
};

type Edge = { a: string; b: string; parts: PartName[]; center?: boolean };

/** Skeleton tree on sideless joint names. */
const EDGES: readonly Edge[] = [
  { a: 'nose', b: 'shoulder', parts: ['neck', 'head'], center: true },
  { a: 'shoulder', b: 'hip', parts: ['torso'], center: true },
  { a: 'shoulder', b: 'elbow', parts: ['upperArm'] },
  { a: 'elbow', b: 'wrist', parts: ['forearm'] },
  { a: 'wrist', b: 'index', parts: ['hand'] },
  { a: 'wrist', b: 'pinky', parts: ['hand'] },
  { a: 'wrist', b: 'thumb', parts: ['hand'] },
  { a: 'hip', b: 'knee', parts: ['thigh'] },
  { a: 'knee', b: 'ankle', parts: ['shin'] },
  { a: 'ankle', b: 'heel', parts: ['foot'] },
  { a: 'ankle', b: 'foot_index', parts: ['foot'] },
];

type Ref = { base: string; sides: ('left' | 'right')[] };

function parseRef(ref: string): Ref {
  if (ref.startsWith('left_')) return { base: ref.slice(5), sides: ['left'] };
  if (ref.startsWith('right_')) return { base: ref.slice(6), sides: ['right'] };
  if (ref.startsWith('mid_'))
    return { base: ref.slice(4), sides: ['left', 'right'] };
  return { base: ref, sides: ['left', 'right'] };
}

function neighbours(node: string): Edge[] {
  return EDGES.filter((e) => e.a === node || e.b === node);
}

/** Edges on the tree path between two sideless joints. */
export function pathEdges(from: string, to: string): Edge[] {
  if (from === to) return [];
  const prev = new Map<string, { node: string; edge: Edge }>();
  const queue = [from];
  const seen = new Set([from]);
  while (queue.length) {
    const n = queue.shift()!;
    if (n === to) break;
    for (const e of neighbours(n)) {
      const m = e.a === n ? e.b : e.a;
      if (seen.has(m)) continue;
      seen.add(m);
      prev.set(m, { node: n, edge: e });
      queue.push(m);
    }
  }
  const out: Edge[] = [];
  let cur = to;
  while (prev.has(cur)) {
    const p = prev.get(cur)!;
    out.push(p.edge);
    cur = p.node;
  }
  return cur === from ? out.reverse() : [];
}

function edgeKeys(edges: Edge[], sides: ('left' | 'right')[]): PartKey[] {
  const keys: PartKey[] = [];
  for (const e of edges) {
    for (const part of e.parts) {
      if (e.center) keys.push(`center:${part}`);
      else for (const s of sides) keys.push(`${s}:${part}`);
    }
  }
  return keys;
}

function segment(a: string, b: string): PartKey[] {
  const ra = parseRef(a);
  const rb = parseRef(b);
  const sides = ra.sides.filter((s) => rb.sides.includes(s));
  if (sides.length) return edgeKeys(pathEdges(ra.base, rb.base), sides);
  // Left joint vs right joint (e.g. knee spread): the parts at each joint.
  return [...around(a), ...around(b)];
}

function around(ref: string): PartKey[] {
  const r = parseRef(ref);
  return edgeKeys(neighbours(r.base), r.sides);
}

function anglePairs(
  kind: string | undefined,
  pts: readonly string[]
): [string, string][] {
  switch (kind ?? 'joint') {
    case 'joint':
      return [
        [pts[0]!, pts[1]!],
        [pts[1]!, pts[2]!],
      ];
    case 'tiltDiff':
      return [
        [pts[0]!, pts[1]!],
        [pts[2]!, pts[3]!],
      ];
    case 'clearance':
      return [];
    default:
      return [[pts[0]!, pts[1]!]];
  }
}

/**
 * Part keys touched by a rule; `side` limits sided parts to the side the
 * engine measured. Unknown rules and `landmarkMissing` give an empty list
 * (an unseen part is not drawn, so there is nothing to tint).
 */
export function partsForRule(
  def: RuleSource,
  ruleId: string,
  side?: 'left' | 'right'
): PartKey[] {
  const rule = def.formRules.find((r) => r.id === ruleId);
  if (!rule) return [];
  let keys: PartKey[] = [];
  const angleKeys = (id: string | undefined) => {
    const a = def.angles.find((x) => x.id === id);
    if (!a) return [];
    if ((a.kind ?? 'joint') === 'clearance') return around(a.points[0]!);
    return anglePairs(a.kind, a.points).flatMap(([p, q]) => segment(p, q));
  };
  switch (rule.type) {
    case 'angleRange':
    case 'velocity':
    case 'symmetryDiff':
      keys = angleKeys(rule.angle);
      break;
    case 'lineDeviation': {
      const p = rule.points ?? [];
      for (let i = 0; i + 1 < p.length; i++)
        keys.push(...segment(p[i]!, p[i + 1]!));
      break;
    }
    case 'relativeOffset':
      if (rule.numerator) {
        keys = segment(rule.numerator[0]!, rule.numerator[1]!);
      } else if (rule.from && rule.to) {
        keys = segment(rule.from, rule.to);
      }
      break;
    default:
      keys = [];
  }
  const filtered = side
    ? keys.filter((k) => k.startsWith('center:') || k.startsWith(`${side}:`))
    : keys;
  return [...new Set(filtered)];
}

/** Highlight map for the avatar; danger wins over attention. */
export function highlightFor(
  def: RuleSource,
  faults: ReadonlyArray<{ ruleId: string; severity: string }>,
  side?: 'left' | 'right'
): Partial<Record<PartKey, 'attention' | 'danger'>> {
  const out: Partial<Record<PartKey, 'attention' | 'danger'>> = {};
  for (const f of faults) {
    const tone =
      f.severity === 'danger'
        ? 'danger'
        : f.severity === 'warn'
          ? 'attention'
          : null;
    if (!tone) continue;
    for (const k of partsForRule(def, f.ruleId, side)) {
      if (out[k] !== 'danger') out[k] = tone;
    }
  }
  return out;
}
