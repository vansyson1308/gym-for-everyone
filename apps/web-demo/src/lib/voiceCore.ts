/**
 * The coach voice without the browser (R13 MS-12, DESIGN §6.10): the queue
 * rules, and which clips a session line or a workout cue plays. Used by
 * the page (voice.ts) and by the voice pack build (tools/voice/clips.ts).
 */
import type { CoachLine, CueMap, SessionContent } from '@gfe/session';

export type Priority = 'safety' | 'high' | 'normal';

export type Part = { clip: string; text: string; role: 'number' | 'extra' };

export type Utterance = {
  key: string;
  parts: Part[];
  priority: Priority;
  /** Confirmed rep this line counts (null: not a count). */
  rep: number | null;
};

/** What actually makes sound (Web Audio, speech synthesis, or a test). */
export interface Player {
  play(part: Part, onEnd: () => void): void;
  stop(): void;
}

const RANK: Readonly<Record<Priority, number>> = {
  safety: 2,
  high: 1,
  normal: 0,
};

/**
 * The queue rules, independent of how sound is made (tested in Node).
 */
export class VoiceQueue {
  private queue: Utterance[] = [];
  private current: { u: Utterance; i: number } | null = null;
  /** Everything that started playing, for tests and the showcase mix. */
  readonly log: Array<{ key: string; clip: string; t: number }> = [];

  constructor(
    private readonly player: Player,
    private readonly now: () => number = () => performance.now()
  ) {}

  say(u: Utterance): void {
    if (u.parts.length === 0) return;
    if (u.priority === 'safety') {
      this.queue = [];
      this.stopCurrent();
      this.queue.push(u);
      this.pump();
      return;
    }
    if (u.rep !== null) {
      // Earlier counts not yet started are late now: drop them.
      this.queue = this.queue.filter((q) => q.rep === null);
      const cur = this.current;
      if (cur && cur.u.rep !== null && cur.u.priority !== 'safety') {
        const part = cur.u.parts[cur.i]!;
        if (part.role === 'extra') this.stopCurrent();
        else cur.u = { ...cur.u, parts: cur.u.parts.slice(0, cur.i + 1) };
      }
    }
    // Stable insert by priority.
    let at = this.queue.length;
    while (at > 0 && RANK[this.queue[at - 1]!.priority] < RANK[u.priority])
      at--;
    this.queue.splice(at, 0, u);
    this.pump();
  }

  /** Stops the sound and forgets everything queued. */
  clear(): void {
    this.queue = [];
    this.stopCurrent();
  }

  busy(): boolean {
    return this.current !== null || this.queue.length > 0;
  }

  private stopCurrent(): void {
    if (!this.current) return;
    this.current = null;
    this.player.stop();
  }

  private pump(): void {
    if (this.current) return;
    const u = this.queue.shift();
    if (!u) return;
    this.current = { u, i: 0 };
    this.playPart();
  }

  private playPart(): void {
    const cur = this.current;
    if (!cur) return;
    const part = cur.u.parts[cur.i];
    if (!part) {
      this.current = null;
      this.pump();
      return;
    }
    this.log.push({ key: cur.u.key, clip: part.clip, t: this.now() });
    this.player.play(part, () => {
      if (this.current !== cur) return;
      cur.i++;
      this.playPart();
    });
  }
}

// ---------------------------------------------------------------------------
// From session lines and workout cues to clips.

export type FlowLines = Readonly<
  Record<
    'go' | 'restStart' | 'restOver' | 'workoutDone',
    { vi: string; en: string }
  >
>;

const NUM = /^\{n\}\.\s*/;

/** Pre-start safety lines by exercise id (content/coach/session/start-safety.json). */
export type StartSafetyLines = Readonly<
  Record<string, { vi: string; en: string }>
>;

/**
 * R17 (golden rule 6): the pre-start safety line of an exercise, one clip
 * per sentence (each stays a short clip), every part kept (never dropped
 * like a count's extra phrase).
 */
export function startSafetyParts(id: string, vi: string): Part[] {
  const sentences = vi.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [];
  return sentences
    .map((x) => x.trim())
    .filter(Boolean)
    .map((text, i) => ({
      clip: `safety.start.${id}.${i + 1}`,
      text,
      role: 'number' as const,
    }));
}

/** The pre-start safety line as an utterance: safety priority, not a count. */
export function startSafetyUtterance(
  id: string,
  vi: string,
  t: number
): Utterance {
  return {
    key: `safety.start.${id}@${t}`,
    parts: startSafetyParts(id, vi),
    priority: 'safety',
    rep: null,
  };
}

/** Clip id of a confirmed-rep number (1–20 are in the pack). */
export const numberClip = (n: number) => `num.${n}`;

/**
 * Every clip the pack needs, with the text to synthesise (vi). The voice
 * pack build (tools/voice) reads this same list.
 */
export function clipTexts(
  content: SessionContent,
  cues: CueMap,
  flow: FlowLines,
  safetyCues: readonly string[],
  startSafety: StartSafetyLines,
  numberWords: (n: number) => string,
  maxNumber = 20
): Record<string, string> {
  const out: Record<string, string> = {};
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  for (let n = 1; n <= maxNumber; n++)
    out[numberClip(n)] = `${cap(numberWords(n))}.`;
  for (const l of content.lines) {
    const vi = l.text.vi;
    if (NUM.test(vi)) {
      const rest = vi.replace(NUM, '');
      if (!rest) continue;
      if (rest.includes('{left}')) {
        for (const left of [1, 2])
          out[`sfx.${l.id}.left${left}`] = rest.replace(
            '{left}',
            numberWords(left)
          );
      } else {
        out[`sfx.${l.id}`] = rest;
      }
    } else if (l.when === 'safety') {
      out['safety.prefix'] = vi.replace(/\s*\{cue\}\.?\s*$/, '').trim();
    } else {
      out[`line.${l.id}`] = vi;
    }
  }
  for (const c of safetyCues) {
    const t = cues[c]?.vi;
    if (t) out[`cue.${c}`] = `${t}.`;
  }
  for (const [k, v] of Object.entries(flow)) out[`flow.${k}`] = v.vi;
  for (const [id, line] of Object.entries(startSafety))
    for (const p of startSafetyParts(id, line.vi)) out[p.clip] = p.text;
  return out;
}

/** A session coach line → the clips to play, in order. */
export function lineToUtterance(
  line: CoachLine,
  content: SessionContent,
  cues: CueMap
): Utterance {
  const def = content.lines.find((l) => l.id === line.id);
  const priority: Priority =
    line.priority === 'safety'
      ? 'safety'
      : line.priority === 'normal'
        ? 'normal'
        : 'high';
  const parts: Part[] = [];
  if (def && NUM.test(def.text.vi) && line.rep !== null) {
    parts.push({ clip: numberClip(line.rep), text: line.text, role: 'number' });
    const rest = def.text.vi.replace(NUM, '');
    if (rest) {
      const m = /\{left\}/.test(rest)
        ? line.text.match(/(một|hai)\.?$/i)
        : null;
      const left = m ? (m[1]!.toLowerCase() === 'một' ? 1 : 2) : null;
      parts.push({
        clip: left ? `sfx.${def.id}.left${left}` : `sfx.${def.id}`,
        text: line.text,
        role: 'extra',
      });
    }
  } else if (def && def.when === 'safety') {
    parts.push({ clip: 'safety.prefix', text: line.text, role: 'number' });
    const concept = Object.keys(cues).find((k) =>
      line.text.includes(cues[k]!.vi)
    );
    if (concept)
      parts.push({ clip: `cue.${concept}`, text: line.text, role: 'number' });
  } else if (def) {
    parts.push({ clip: `line.${def.id}`, text: line.text, role: 'number' });
  }
  return { key: `${line.id}@${line.t}`, parts, priority, rep: line.rep };
}

export type FlowCueLike =
  | { kind: 'countdown'; n: number }
  | { kind: 'go' | 'restStart' | 'restOver' | 'workoutDone' };

export function flowToUtterance(c: FlowCueLike, t: number): Utterance {
  if (c.kind === 'countdown')
    return {
      key: `cd${c.n}@${t}`,
      parts: [{ clip: numberClip(c.n), text: String(c.n), role: 'number' }],
      priority: 'high',
      rep: null,
    };
  return {
    key: `${c.kind}@${t}`,
    parts: [{ clip: `flow.${c.kind}`, text: c.kind, role: 'number' }],
    priority: 'high',
    rep: null,
  };
}

// ---------------------------------------------------------------------------
// The pack's manifest (tools/voice/build.py writes it).

export type Manifest = {
  version: string;
  voice: string;
  format: string;
  clips: Record<
    string,
    {
      file: string;
      sha256: string;
      ms: number;
      text: string;
      /** Round that made this clip again (R14-web: the listening gate). */
      rev?: string;
      /** What the recogniser heard, and whether it matches the text. */
      asr?: { heard: string; match: boolean; method: string };
    }
  >;
};
