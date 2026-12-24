/** "Nhìn cơ" on the page (R20 MV-4, MV-5). */
import { beforeEach, describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ExerciseDef, PoseFrame } from '@gfe/core';
import type { Locale } from '@gfe/session';
import { findHardcodedStrings } from '../../../../tools/i18n/findHardcodedStrings';
import {
  LoadReadout,
  MuscleInfo,
  MuscleLegend,
  SetMuscles,
  type SetWork,
} from '../components/Muscles';
import { EXERCISES } from '../lib/content';
import { I18nContext, STRINGS } from '../lib/i18n';
import {
  drawnMuscles,
  EXERCISE_MUSCLES,
  livePaint,
  MUSCLE_SOURCES,
  musclePaint,
  muscleView,
} from '../lib/muscles';
import { Runner } from '../lib/runner';
import { Sources } from '../pages/Sources';

const ROOT = path.resolve(__dirname, '../../../..');
const HONEST = {
  vi: 'Mức của từng cơ lấy từ các nghiên cứu đo điện cơ trên người khác. App chỉ biết lúc nào bạn đang chuyển động. Không phải số đo cơ của bạn.',
  en: 'Muscle levels come from studies that measured other people. The app only knows when you are moving. They are not a measurement of your muscles.',
};

function render(el: ReactElement, locale: Locale = 'vi'): string {
  return renderToStaticMarkup(
    createElement(
      I18nContext.Provider,
      { value: { locale, t: (k) => STRINGS[locale][k] } },
      el
    )
  );
}

function clip(rel: string): PoseFrame[] {
  const file = path.join(ROOT, 'fixtures', `${rel}.mp-full.landmarks.json.gz`);
  return (
    JSON.parse(gunzipSync(readFileSync(file)).toString()) as {
      frames: PoseFrame[];
    }
  ).frames;
}

/** A whole clip as one set. */
function playSet(def: ExerciseDef, frames: PoseFrame[]) {
  const runner = new Runner({ def, locale: 'vi' });
  const drives = frames.map((f) => {
    runner.feed(f, f.t);
    return runner.muscles()!.drive;
  });
  const summary = runner.session.finish(frames[frames.length - 1]!.t).summary!;
  return { muscles: runner.muscles()!, drives, summary };
}

const SQUAT = 'squat/squat-mendeley-s001-good-side';

describe('before the set', () => {
  it('shows the fixed honest sentence word for word (MV-4h)', () => {
    expect(STRINGS.vi['muscle.honest']).toBe(HONEST.vi);
    expect(STRINGS.en['muscle.honest']).toBe(HONEST.en);
    for (const locale of ['vi', 'en'] as const)
      expect(
        render(createElement(MuscleInfo, { exercise: 'squat' }), locale)
      ).toContain(HONEST[locale]);
  });

  it.each(Object.keys(EXERCISE_MUSCLES))(
    '%s: map, names, reason and sources link',
    (id) => {
      const html = render(createElement(MuscleInfo, { exercise: id }));
      expect(html.match(/<canvas/g)).toHaveLength(2);
      expect(html).toContain(EXERCISE_MUSCLES[id]!.why.vi);
      expect(html).toContain('href="#/sources"');
      const drawn = drawnMuscles(id);
      expect(html.match(/<li/g)).toHaveLength(drawn.length);
      // One without a measurement is dashed and says so (grade C).
      const unmeasured = drawn.filter((m) => m.grade === 'C').length;
      expect(html.split(STRINGS.vi['muscle.unmeasured']).length - 1).toBe(
        unmeasured
      );
      expect(html.match(/mSwatch dashed/g) ?? []).toHaveLength(unmeasured);
      for (const m of drawn)
        expect(musclePaint(id)[m.group]).toEqual(
          m.grade === 'C' ? { shade: 1, dashed: true } : { shade: m.level }
        );
    }
  );

  it('lists every paper on the sources page', () => {
    const html = render(createElement(Sources));
    for (const s of Object.values(MUSCLE_SOURCES))
      if (s.doi) expect(html).toContain(`https://doi.org/${s.doi}`);
  });

  it('has no string written in the components', () => {
    const at = path.join(ROOT, 'apps/web-demo/src/components');
    expect(
      findHardcodedStrings(at).filter((f) => f.file.endsWith('Muscles.tsx'))
    ).toEqual([]);
  });
});

describe('during the set', () => {
  it('follows the movement and lights nothing at rest', () => {
    expect(livePaint('squat', 0, false).quadriceps!.shade).toBe(0);
    expect(livePaint('squat', 1, false).quadriceps!.shade).toBe(3);
    expect(livePaint('squat', 0.5, false).quadriceps!.shade).toBe(1.5);
  });

  it('keeps still with reduced motion (MV-4f)', () => {
    const { drives } = playSet(EXERCISES.squat!, clip(SQUAT));
    expect(new Set(drives.map((d) => d.toFixed(2))).size).toBeGreaterThan(20);
    const still = new Set(
      drives.map((d) => JSON.stringify(livePaint('squat', d, true)))
    );
    expect([...still]).toEqual([JSON.stringify(musclePaint('squat'))]);
  });

  describe('the switch', () => {
    const store = new Map<string, string>();
    beforeEach(() => {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => void store.set(k, v),
        },
      });
    });
    it('is on by default, writes only when used, hides the scale', () => {
      expect(muscleView.get()).toBe(true);
      expect(store.size).toBe(0);
      const legend = () =>
        render(createElement(MuscleLegend, { exercise: 'squat' }));
      expect(legend()).toContain('aria-checked="true"');
      expect(legend()).toContain('level4');
      muscleView.set(false);
      expect(store.get('gfe.muscleView.v1')).toBe('off');
      expect(legend()).toContain('aria-checked="false"');
      expect(legend()).not.toContain('level4');
      muscleView.set(true);
    });
  });
});

describe('after the set (MV-5)', () => {
  const show = (exercise: string, work: SetWork | null, counted: number) =>
    render(createElement(SetMuscles, { exercise, work, counted }));

  it('shows the map and the top three of a counted set', () => {
    const { muscles, summary } = playSet(EXERCISES.squat!, clip(SQUAT));
    expect(summary.confirmedReps).toBeGreaterThan(0);
    const html = show('squat', muscles, summary.confirmedReps);
    expect(html.match(/<canvas/g)).toHaveLength(2);
    expect(html.match(/<li/g)).toHaveLength(3);
    expect(html).toContain('data-group="quadriceps"');
    expect(html).not.toMatch(/data-group="(chest|triceps)"/);
    expect(html).toContain(HONEST.vi);
  });

  it('shows nothing for a set with no valid rep', () => {
    // Someone sitting up does no push-up.
    const other = playSet(EXERCISES.pushup!, clip('situp/situp-mmfit-w05-s1'));
    expect(other.summary.confirmedReps).toBe(0);
    expect(show('pushup', other.muscles, 0)).toBe('');
    expect(show('squat', { ...other.muscles, workSec: 0 }, 3)).toBe('');
    expect(show('squat', null, 3)).toBe('');
  });
});

describe('posture load (MV-3)', () => {
  const hands = { kind: 'hands', share: 0.683 } as const;
  const legs = { kind: 'legs', knee: 0.2, hip: 0.1 } as const;

  it('is worded as an estimated load, never as muscle activity', () => {
    const vi = render(createElement(LoadReadout, { load: hands }));
    expect(vi).toContain(
      'Tải ước tính: tay đang đỡ khoảng 68% trọng lượng cơ thể'
    );
    expect(render(createElement(LoadReadout, { load: legs }))).toContain(
      'Tải lên khớp (ước tính)'
    );
    for (const locale of ['vi', 'en'] as const)
      for (const [key, text] of Object.entries(STRINGS[locale]))
        if (key.startsWith('load.') || key === 'sources.load')
          expect(text).not.toMatch(/kích hoạt|muscle|cơ (?!thể)/i);
  });

  it('shows the balance between knees and hips', () => {
    const html = render(createElement(LoadReadout, { load: legs }));
    // In words: the split is an estimate, not a measured percentage.
    expect(html).toContain('aria-label="Nghiêng về gối"');
    expect(html.replace(/style="[^"]*"/g, '')).not.toContain('%');
  });

  it('is absent from the legend when there is nothing sure to show', () => {
    const none = render(createElement(MuscleLegend, { exercise: 'squat' }));
    expect(none).not.toContain('loadRow');
    const some = render(
      createElement(MuscleLegend, { exercise: 'squat', load: legs })
    );
    expect(some).toContain('loadRow');
  });
});
