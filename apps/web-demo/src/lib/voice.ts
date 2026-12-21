/**
 * Coach voice on the web (R13 MS-12, docs/DESIGN.md §6.10, ADR-0015).
 *
 * - Clips are the VieNeu-TTS pack in `voice/` (same origin), listed by
 *   `voice/manifest.json` with a sha256 each; all are fetched and decoded
 *   before a workout starts, never mid-set.
 * - A queue by priority: safety stops everything and clears the queue; a
 *   new rep's number never waits behind the previous rep's extra phrase
 *   (that phrase is dropped, the number kept); one line per rep.
 * - Audio starts only after a tap (unlock), and the mute button stops it.
 * - Without the pack: the browser's speech synthesis, only with a voice the
 *   device has locally (`localService`), labelled as a temporary voice;
 *   otherwise text only.
 */
import { useSyncExternalStore } from 'react';
import type { CoachLine, CueMap, SessionContent } from '@gfe/session';
import {
  flowToUtterance,
  lineToUtterance,
  startSafetyUtterance,
  VoiceQueue,
  type FlowCueLike,
  type Manifest,
  type Player,
  type Part,
  type Utterance,
} from './voiceCore';
import { sha256Hex } from './model';

export * from './voiceCore';

// ---------------------------------------------------------------------------
// Browser players.

export const VOICE_BASE = 'voice/';

class WebAudioPlayer implements Player {
  private src: AudioBufferSourceNode | null = null;
  constructor(
    private readonly ctx: AudioContext,
    private readonly buffers: Map<string, AudioBuffer>
  ) {}
  play(part: Part, onEnd: () => void): void {
    const b = this.buffers.get(part.clip);
    if (!b) {
      // A clip the pack lacks: skip it, keep the queue moving.
      setTimeout(onEnd, 0);
      return;
    }
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.connect(this.ctx.destination);
    s.onended = () => {
      if (this.src === s) this.src = null;
      onEnd();
    };
    this.src = s;
    s.start();
  }
  stop(): void {
    const s = this.src;
    this.src = null;
    if (s) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
  }
}

/** Speech synthesis, only with a voice installed on the device. */
class LocalSpeechPlayer implements Player {
  constructor(private readonly voice: SpeechSynthesisVoice) {}
  play(part: Part, onEnd: () => void): void {
    // Speech reads the whole line once: one part per utterance.
    if (part.role === 'extra') {
      setTimeout(onEnd, 0);
      return;
    }
    const u = new SpeechSynthesisUtterance(part.text);
    u.voice = this.voice;
    u.lang = this.voice.lang;
    u.onend = () => onEnd();
    u.onerror = () => onEnd();
    speechSynthesis.speak(u);
  }
  stop(): void {
    speechSynthesis.cancel();
  }
}

export type VoiceStatus = {
  muted: boolean;
  /** 'pack' VieNeu clips; 'local' device voice (temporary); 'text' none. */
  engine: 'pack' | 'local' | 'text' | 'loading' | 'off';
  clips: number;
};

class VoiceController {
  private status: VoiceStatus = { muted: false, engine: 'off', clips: 0 };
  private listeners = new Set<() => void>();
  private ctx: AudioContext | null = null;
  private queue: VoiceQueue | null = null;
  private loading: Promise<void> | null = null;
  private content: { content: SessionContent; cues: CueMap } | null = null;
  /** The pack is Vietnamese: in English the coach is text only. */
  private locale: 'vi' | 'en' = 'vi';
  manifest: Manifest | null = null;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  get = () => this.status;
  private set(p: Partial<VoiceStatus>) {
    this.status = { ...this.status, ...p };
    this.listeners.forEach((f) => f());
  }

  setContent(content: SessionContent, cues: CueMap) {
    this.content = { content, cues };
  }

  setLocale(locale: 'vi' | 'en') {
    this.locale = locale;
    if (locale !== 'vi') this.queue?.clear();
  }

  toggle = () => {
    const muted = !this.status.muted;
    if (muted) this.queue?.clear();
    this.set({ muted });
  };

  /**
   * Call from a tap handler: creates (or resumes) the audio context, then
   * loads the pack. Never throws; falls back quietly.
   */
  unlock(): Promise<void> {
    try {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AC) {
        this.ctx ??= new AC();
        this.ctx.resume().catch(() => undefined);
      }
    } catch {
      this.ctx = null;
    }
    this.loading ??= this.load();
    return this.loading;
  }

  private async load(): Promise<void> {
    this.set({ engine: 'loading' });
    try {
      if (!this.ctx) throw new Error('no audio');
      const r = await fetch(`${VOICE_BASE}manifest.json`);
      if (!r.ok) throw new Error(`manifest ${r.status}`);
      const m = (await r.json()) as Manifest;
      this.manifest = m;
      const buffers = new Map<string, AudioBuffer>();
      const ctx = this.ctx;
      await Promise.all(
        Object.entries(m.clips).map(async ([id, c]) => {
          const res = await fetch(`${VOICE_BASE}${c.file}`);
          if (!res.ok) throw new Error(`${c.file} ${res.status}`);
          const buf = await res.arrayBuffer();
          if ((await sha256Hex(buf)) !== c.sha256)
            throw new Error(`${c.file} sha256`);
          buffers.set(id, await ctx.decodeAudioData(buf));
        })
      );
      this.queue = new VoiceQueue(new WebAudioPlayer(ctx, buffers));
      this.set({ engine: 'pack', clips: buffers.size });
    } catch {
      const local =
        typeof speechSynthesis !== 'undefined'
          ? speechSynthesis
              .getVoices()
              .find(
                (v) => v.localService && v.lang.toLowerCase().startsWith('vi')
              )
          : undefined;
      if (local) {
        this.queue = new VoiceQueue(new LocalSpeechPlayer(local));
        this.set({ engine: 'local', clips: 0 });
      } else {
        this.queue = null;
        this.set({ engine: 'text', clips: 0 });
      }
    }
  }

  /** Stops the sound and drops what is queued (leaving a workout). */
  stopAll(): void {
    this.queue?.clear();
  }

  /** Plays an utterance as it is (the listen page, voice.html). */
  say(u: Utterance): void {
    if (!this.status.muted) this.queue?.say(u);
  }

  line(l: CoachLine): void {
    if (this.status.muted || !this.queue || !this.content) return;
    if (this.locale !== 'vi') return;
    this.queue.say(lineToUtterance(l, this.content.content, this.content.cues));
  }

  flow(c: FlowCueLike, t: number): void {
    if (this.status.muted || !this.queue || this.locale !== 'vi') return;
    this.queue.say(flowToUtterance(c, t));
  }

  /**
   * R17 (golden rule 6): the exercise's pre-start safety line (Vietnamese
   * text, the pack's clips), at safety priority. Muted or English: the
   * screen shows the same line as text.
   */
  startSafety(id: string, vi: string, t: number): void {
    if (this.status.muted || !this.queue || this.locale !== 'vi') return;
    this.queue.say(startSafetyUtterance(id, vi, t));
  }

  /** Clips played so far (the showcase mixes audio from this). */
  log(): ReadonlyArray<{ key: string; clip: string; t: number }> {
    return this.queue?.log ?? [];
  }
}

export const voice = new VoiceController();

declare global {
  interface Window {
    __gfeVoice?: VoiceController;
  }
}
if (typeof window !== 'undefined') window.__gfeVoice = voice;

export function useVoice() {
  const status = useSyncExternalStore(voice.subscribe, voice.get, voice.get);
  return { ...status, toggle: voice.toggle };
}

/**
 * Speaks the session's new coach lines since `seen` (index into the
 * transcript); returns the new index.
 */
export function speakNew(
  transcript: readonly CoachLine[],
  seen: number
): number {
  for (let i = seen; i < transcript.length; i++) voice.line(transcript[i]!);
  return transcript.length;
}
