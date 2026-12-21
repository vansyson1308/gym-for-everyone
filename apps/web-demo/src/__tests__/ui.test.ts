import { describe, expect, it } from '@jest/globals';
import { numberWords } from '@gfe/session';
import {
  CUES,
  FLOW_LINES,
  SAFETY_CUES,
  SESSION_CONTENT,
  START_SAFETY,
} from '../lib/content';
import {
  chooseDelegate,
  delegateWithoutBench,
  isSoftwareRenderer,
  median,
} from '../lib/delegate';
import { angleKey, splitMessage } from '../lib/messages';
import {
  clipTexts,
  flowToUtterance,
  lineToUtterance,
  startSafetyUtterance,
  VoiceQueue,
  type Part,
  type Player,
  type Utterance,
} from '../lib/voice';

describe('two-line cards (DESIGN §6.7)', () => {
  it('splits a correction into the fix and the numbers', () => {
    expect(
      splitMessage('Siết bụng, nâng hông lên thẳng hàng: 17°, nên ≤ 15°', 'vi')
    ).toEqual({
      title: 'Siết bụng, nâng hông lên thẳng hàng',
      detail: 'đo được 17° · nên ≤ 15°',
    });
    expect(splitMessage('Go deeper: 70%, aim for ≥ 80%', 'en')).toEqual({
      title: 'Go deeper',
      detail: 'measured 70% · aim for ≥ 80%',
    });
  });

  it('splits the slowing notice', () => {
    expect(
      splitMessage('Đang chậm lại: lên 0,7 giây, đầu hiệp 0,5 giây', 'vi')
    ).toEqual({
      title: 'Đang chậm lại',
      detail: 'lên 0,7 giây · đầu hiệp 0,5 giây',
    });
  });

  it('leaves other text on one line', () => {
    expect(splitMessage('Dừng lại chút. Hông võng nhiều.', 'vi')).toEqual({
      title: 'Dừng lại chút. Hông võng nhiều.',
      detail: null,
    });
  });

  it('names the counting angle in plain words (DESIGN §6.6)', () => {
    expect(angleKey('knee')).toBe('angle.knee');
    expect(angleKey('elbow')).toBe('angle.elbow');
    expect(angleKey('body')).toBe('angle.body');
    expect(angleKey('whatever')).toBe('angle.other');
  });
});

describe('GPU or CPU (MS-11 e)', () => {
  it('never picks a software GPU', () => {
    for (const r of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)',
      'llvmpipe (LLVM 15.0.7, 256 bits)',
      'Microsoft Basic Render Driver',
    ]) {
      expect(isSoftwareRenderer(r)).toBe(true);
      expect(chooseDelegate({ renderer: r, gpuMs: 1, cpuMs: 50 })).toEqual({
        delegate: 'CPU',
        reason: 'software-gpu',
      });
    }
  });

  it('keeps the faster one, GPU on a near tie', () => {
    const r = 'ANGLE (Apple, Apple M2, OpenGL 4.1)';
    expect(isSoftwareRenderer(r)).toBe(false);
    expect(chooseDelegate({ renderer: r, gpuMs: 12, cpuMs: 30 }).delegate).toBe(
      'GPU'
    );
    expect(chooseDelegate({ renderer: r, gpuMs: 40, cpuMs: 20 }).delegate).toBe(
      'CPU'
    );
    expect(chooseDelegate({ renderer: r, gpuMs: 21, cpuMs: 20 }).delegate).toBe(
      'GPU'
    );
  });

  it('scoring a video file: GPU only when it is a real one', () => {
    expect(delegateWithoutBench(null)).toBe('CPU');
    expect(delegateWithoutBench('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(
      'CPU'
    );
    expect(delegateWithoutBench('Adreno 640')).toBe('GPU');
  });

  it('falls back when one side cannot start', () => {
    expect(chooseDelegate({ renderer: null, gpuMs: null, cpuMs: 20 })).toEqual({
      delegate: 'CPU',
      reason: 'no-gpu',
    });
    expect(
      chooseDelegate({ renderer: 'Adreno 640', gpuMs: null, cpuMs: 20 }).reason
    ).toBe('gpu-failed');
    expect(
      chooseDelegate({ renderer: 'Adreno 640', gpuMs: 9, cpuMs: null })
    ).toEqual({
      delegate: 'GPU',
      reason: 'cpu-failed',
    });
  });

  it('median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

/** A fake player: each clip lasts `len` ms on a manual clock. */
class FakePlayer implements Player {
  now = 0;
  playing: { part: Part; end: number; onEnd: () => void } | null = null;
  started: string[] = [];
  constructor(private readonly len: (clip: string) => number) {}
  play(part: Part, onEnd: () => void) {
    this.started.push(part.clip);
    this.playing = { part, end: this.now + this.len(part.clip), onEnd };
  }
  stop() {
    this.playing = null;
  }
  advance(to: number) {
    while (this.playing && this.playing.end <= to) {
      const p = this.playing;
      this.now = p.end;
      this.playing = null;
      p.onEnd();
    }
    this.now = to;
  }
}

const count = (n: number, extra: string | null): Utterance => ({
  key: `rep${n}`,
  parts: [
    { clip: `num.${n}`, text: '', role: 'number' },
    ...(extra ? [{ clip: extra, text: '', role: 'extra' as const }] : []),
  ],
  priority: 'normal',
  rep: n,
});

describe('voice queue (DESIGN §6.10)', () => {
  it('a new count drops the last extra phrase, never the number', () => {
    const p = new FakePlayer((c) => (c.startsWith('num') ? 500 : 1500));
    const q = new VoiceQueue(p, () => p.now);
    q.say(count(1, 'sfx.a'));
    p.advance(600); // number done, extra playing
    q.say(count(2, 'sfx.b'));
    p.advance(5000);
    expect(p.started).toEqual(['num.1', 'sfx.a', 'num.2', 'sfx.b']);
    // num.2 started at 600 ms, not after sfx.a would have ended (2000 ms).
    expect(q.log.find((l) => l.clip === 'num.2')!.t).toBe(600);
  });

  it('a count during the previous number waits only for that number', () => {
    const p = new FakePlayer((c) => (c.startsWith('num') ? 500 : 1500));
    const q = new VoiceQueue(p, () => p.now);
    q.say(count(1, 'sfx.a'));
    p.advance(200);
    q.say(count(2, 'sfx.b'));
    p.advance(5000);
    expect(p.started).toEqual(['num.1', 'num.2', 'sfx.b']);
  });

  it('safety stops everything and clears the queue', () => {
    const p = new FakePlayer(() => 1000);
    const q = new VoiceQueue(p, () => p.now);
    q.say(count(1, 'sfx.a'));
    q.say({
      key: 'x',
      parts: [{ clip: 'flow.go', text: '', role: 'number' }],
      priority: 'high',
      rep: null,
    });
    p.advance(100);
    q.say({
      key: 's',
      parts: [
        { clip: 'safety.prefix', text: '', role: 'number' },
        { clip: 'cue.hips-up-now', text: '', role: 'number' },
      ],
      priority: 'safety',
      rep: null,
    });
    p.advance(10_000);
    expect(p.started).toEqual(['num.1', 'safety.prefix', 'cue.hips-up-now']);
  });

  it('higher priority goes first in the queue', () => {
    const p = new FakePlayer(() => 1000);
    const q = new VoiceQueue(p, () => p.now);
    q.say({
      key: 'a',
      parts: [{ clip: 'line.a', text: '', role: 'number' }],
      priority: 'normal',
      rep: null,
    });
    q.say({
      key: 'b',
      parts: [{ clip: 'line.b', text: '', role: 'number' }],
      priority: 'normal',
      rep: null,
    });
    q.say({
      key: 'c',
      parts: [{ clip: 'line.c', text: '', role: 'number' }],
      priority: 'high',
      rep: null,
    });
    p.advance(10_000);
    expect(p.started).toEqual(['line.a', 'line.c', 'line.b']);
    expect(q.busy()).toBe(false);
  });
});

describe('lines to clips', () => {
  const texts = clipTexts(
    SESSION_CONTENT,
    CUES,
    FLOW_LINES,
    SAFETY_CUES,
    START_SAFETY,
    (n) => numberWords(n, 'vi')
  );

  it('the pack covers counts 1–20, every line, flow and safety cues', () => {
    for (let n = 1; n <= 20; n++) expect(texts[`num.${n}`]).toBeTruthy();
    expect(texts['num.15']).toBe('Mười lăm.');
    expect(texts['num.4']).toBe('Bốn.');
    expect(texts['sfx.session.count.plain.04']).toBe('Đều lắm.');
    expect(texts['sfx.session.slowing.near.01.left2']).toBe(
      'Đang chậm lại. Còn hai.'
    );
    expect(texts['safety.prefix']).toBe('Dừng lại chút.');
    expect(texts['cue.hips-up-now']).toBe(
      'Hông võng nhiều, nâng hông lên hoặc nghỉ.'
    );
    expect(texts['flow.go']).toBe('Bắt đầu!');
    expect(texts['line.session.hold.done.01']).toBe('Xong! Hạ xuống nghỉ.');
    expect(SAFETY_CUES).toContain('hips-up-now');
    // R17: the pre-start safety lines, one clip per sentence.
    expect(texts['safety.start.step-down.1']).toBe('Dùng bục thấp.');
    expect(texts['safety.start.step-down.2']).toBe(
      'Đứng cạnh tường hoặc ghế chắc để vịn.'
    );
    expect(texts['safety.start.step-down.3']).toBe('Gối đau thì dừng lại.');
    expect(texts['safety.start.single-leg-squat.1']).toBe(
      'Đứng cạnh tường hoặc ghế chắc để vịn.'
    );
    expect(texts['safety.start.single-leg-squat.2']).toBe(
      'Gối đau thì dừng lại.'
    );
    expect(
      Object.keys(texts).filter((k) => k.startsWith('safety.start.'))
    ).toHaveLength(5);
  });

  it('says the pre-start safety line whole, at safety priority, with clips the pack has (R17)', () => {
    for (const id of ['single-leg-squat', 'step-down']) {
      const u = startSafetyUtterance(id, START_SAFETY[id]!.vi, 5);
      expect(u.priority).toBe('safety');
      expect(u.rep).toBeNull();
      expect(u.parts.length).toBeGreaterThanOrEqual(2);
      expect(u.parts.every((p) => p.role === 'number')).toBe(true);
      expect(u.parts.map((p) => p.text).join(' ')).toBe(START_SAFETY[id]!.vi);
      for (const p of u.parts) expect(texts[p.clip]).toBe(p.text);
    }
  });

  it('every utterance of a session line names clips the pack has', () => {
    const line = (id: string, text: string, rep: number | null) =>
      lineToUtterance(
        { id, text, priority: 'normal', t: 0, rep },
        SESSION_CONTENT,
        CUES
      );
    const u1 = line('session.count.plain.04', 'Ba. Đều lắm.', 3);
    expect(u1.parts.map((p) => p.clip)).toEqual([
      'num.3',
      'sfx.session.count.plain.04',
    ]);
    const u2 = line(
      'session.slowing.near.01',
      'Chín. Đang chậm lại. Còn một.',
      9
    );
    expect(u2.parts.map((p) => p.clip)).toEqual([
      'num.9',
      'sfx.session.slowing.near.01.left1',
    ]);
    const u3 = lineToUtterance(
      {
        id: 'session.safety.01',
        text: 'Dừng lại chút. Hông võng nhiều, nâng hông lên hoặc nghỉ.',
        priority: 'safety',
        t: 0,
        rep: null,
      },
      SESSION_CONTENT,
      CUES
    );
    expect(u3.priority).toBe('safety');
    expect(u3.parts.map((p) => p.clip)).toEqual([
      'safety.prefix',
      'cue.hips-up-now',
    ]);
    const u4 = line('session.count.plain.01', 'Hai.', 2);
    expect(u4.parts.map((p) => p.clip)).toEqual(['num.2']);
    for (const u of [u1, u2, u3, u4])
      for (const p of u.parts) expect(texts[p.clip]).toBeTruthy();
    expect(flowToUtterance({ kind: 'countdown', n: 3 }, 0).parts[0]!.clip).toBe(
      'num.3'
    );
    expect(
      texts[flowToUtterance({ kind: 'restOver' }, 0).parts[0]!.clip]
    ).toBeTruthy();
  });
});
