import { SIDE_CHOICES, type ExerciseDef } from './exercise';
import { isKnownJointRef, isSideless } from './joints';

/**
 * Cross-reference checks that JSON Schema cannot express: every angle, phase,
 * joint and rule referenced by an ExerciseDef must exist and be usable.
 * Returns a list of problems; empty = OK.
 */
export function checkExerciseDef(def: ExerciseDef): string[] {
  const errors: string[] = [];
  const err = (msg: string) => errors.push(`${def.id}: ${msg}`);
  const joint = (ref: string, where: string) => {
    if (!isKnownJointRef(ref)) err(`unknown joint "${ref}" in ${where}`);
  };

  const angleIds = new Set<string>();
  for (const a of def.angles) {
    if (angleIds.has(a.id)) err(`duplicate angle id "${a.id}"`);
    angleIds.add(a.id);
    a.points.forEach((p) => joint(p, `angle ${a.id}`));
    if (a.fallback) {
      const pts = a.points as readonly string[];
      for (const [from, to] of Object.entries(a.fallback.replace)) {
        if (!pts.includes(from)) {
          err(
            `angle ${a.id}: fallback replaces "${from}", not one of its points`
          );
        }
        joint(to, `angle ${a.id} fallback`);
        if (to === from)
          err(`angle ${a.id}: fallback replaces "${from}" by itself`);
      }
    }
    if ((a as { valueOffset?: number }).valueOffset !== undefined) {
      err(`angle ${a.id}: valueOffset is set by sourceSupport, not authored`);
    }
    // The pooled `sym` side of R14 left the core (ADR-0018 keeps the
    // record), so a definition that still asks for it is refused here.
    if (a.side !== undefined && !SIDE_CHOICES.includes(a.side)) {
      err(`angle ${a.id}: side "${String(a.side)}" is not supported`);
    }
    if ((a as { pool?: unknown }).pool !== undefined) {
      err(`angle ${a.id}: pool is not supported (ADR-0018)`);
    }
  }
  const angle = (id: string, where: string) => {
    if (!angleIds.has(id)) err(`unknown angle "${id}" in ${where}`);
  };

  const phaseIds = new Set<string>();
  for (const p of def.phases) {
    if (phaseIds.has(p.id)) err(`duplicate phase id "${p.id}"`);
    phaseIds.add(p.id);
    if (p.when.length === 0) err(`phase ${p.id} has no condition`);
    p.when.forEach((c) => {
      angle(c.angle, `phase ${p.id}`);
      if (c.min === undefined && c.max === undefined) {
        err(`phase ${p.id} condition on ${c.angle} has no bound`);
      }
      if (c.min !== undefined && c.max !== undefined && c.min > c.max) {
        err(`phase ${p.id} condition on ${c.angle} has min > max`);
      }
    });
  }

  if (def.mode === 'rep') {
    if (def.repSequence.length < 2) err('rep exercise needs a repSequence');
    def.repSequence.forEach((p) => {
      if (!phaseIds.has(p)) err(`repSequence uses unknown phase "${p}"`);
    });
    for (let i = 1; i < def.repSequence.length; i++) {
      if (def.repSequence[i] === def.repSequence[i - 1]) {
        err('repSequence repeats the same phase twice in a row');
      }
    }
    if (def.countAt === 'peak' && def.repSequence.length < 3) {
      err('countAt "peak" needs a repSequence of at least 3 phases');
    }
  } else {
    if (def.countAt !== undefined) err('hold exercise must not have countAt');
    if (!phaseIds.has('hold')) err('hold exercise needs a phase "hold"');
    if (def.repSequence.length > 0) err('hold exercise must not have reps');
    if (def.defaults.holdSec === undefined) err('hold needs defaults.holdSec');
  }
  if (def.mode === 'rep' && def.defaults.reps === undefined) {
    err('rep exercise needs defaults.reps');
  }

  const ruleIds = new Set<string>();
  for (const r of def.formRules) {
    if (ruleIds.has(r.id)) err(`duplicate rule id "${r.id}"`);
    ruleIds.add(r.id);
    if (!r.id.startsWith(`${def.id}.`)) {
      err(`rule id "${r.id}" must start with "${def.id}."`);
    }
    r.phases?.forEach((p) => {
      if (!phaseIds.has(p)) err(`rule ${r.id} uses unknown phase "${p}"`);
    });
    if (r.inZone && !r.phases?.length) {
      err(`rule ${r.id}: inZone needs phases`);
    }
    const where = `rule ${r.id}`;
    switch (r.type) {
      case 'angleRange':
        angle(r.angle, where);
        if (r.min === undefined && r.max === undefined) {
          err(`${where} has no bound`);
        }
        break;
      case 'velocity':
        angle(r.angle, where);
        break;
      case 'symmetryDiff': {
        angle(r.angle, where);
        const a = def.angles.find((x) => x.id === r.angle);
        if (a && !a.points.some((p) => isSideless(p))) {
          err(`${where}: angle ${r.angle} must use sideless joints`);
        }
        break;
      }
      case 'lineDeviation':
        r.points.forEach((p) => joint(p, where));
        break;
      case 'relativeOffset':
        if (r.measure === 'distanceRatio') {
          [...r.numerator, ...r.denominator].forEach((p) => joint(p, where));
        } else {
          joint(r.from, where);
          joint(r.to, where);
        }
        if (r.min === undefined && r.max === undefined) {
          err(`${where} has no bound`);
        }
        break;
      case 'landmarkMissing':
        r.landmarks.forEach((p) => joint(p, where));
        break;
    }
  }

  if (def.counter) {
    if (def.mode !== 'rep') err('counter is only for rep exercises');
    const lists = Object.entries(def.counter.signals);
    if (lists.length === 0) err('counter has no signals');
    if (!def.counter.signals[def.camera.view]) {
      err(`counter has no signals for camera.view "${def.camera.view}"`);
    }
    for (const [view, list] of lists) {
      if (!list || list.length === 0) err(`counter.signals.${view} is empty`);
      list?.forEach((sig, i) => {
        const where = `counter.signals.${view}[${i}]`;
        angle(sig.measure, where);
        if (!(sig.minAmplitude > 0)) err(`${where}: minAmplitude must be > 0`);
        if (sig.rom && sig.rom.start === sig.rom.target) {
          err(`${where}: rom start equals target`);
        }
        if (sig.rom && sig.scale === 'rest' && sig.rom.start !== 1) {
          err(`${where}: rom.start must be 1 with scale "rest"`);
        }
        if (sig.start) {
          const a = def.angles.find((x) => x.id === sig.measure);
          if (a && a.kind !== 'height') {
            err(`${where}: start needs a "height" measure (image length)`);
          }
          const { min, max } = sig.start;
          if (min === undefined && max === undefined) {
            err(`${where}: start needs min or max`);
          }
          if (min !== undefined && max !== undefined && !(min < max)) {
            err(`${where}: start.min must be below start.max`);
          }
        }
      });
    }
    if (def.counter.hipDescent) {
      const { minShare, minOfShoulders } = def.counter.hipDescent;
      if (!(minShare > 0) || !(minOfShoulders > 0)) {
        err('counter.hipDescent: bounds must be > 0');
      }
      // The leg shortening is read off the knee angle, or off a height.
      for (const [view, list] of lists) {
        list?.forEach((sig) => {
          if (sig.scale !== 'rest' && sig.measure !== 'knee') {
            err(
              `counter.hipDescent: signals.${view} "${sig.measure}" does not tell how far the leg shortens`
            );
          }
        });
      }
    }
    def.counter.peakLimits?.forEach((c, i) => {
      const where = `counter.peakLimits[${i}]`;
      angle(c.angle, where);
      if (c.min === undefined && c.max === undefined) {
        err(`${where}: needs min or max`);
      }
    });
  }
  def.camera.altViews?.forEach((v) => {
    if (v === def.camera.view) err(`altViews repeats camera.view "${v}"`);
  });

  if (def.rom) {
    angle(def.rom.angle, 'rom');
    if (def.rom.start === def.rom.target) err('rom start equals target');
  }
  def.postureGate.required?.forEach((p) => joint(p, 'postureGate.required'));
  def.requiresLandmarks.forEach((p) => joint(p, 'requiresLandmarks'));
  return errors;
}
