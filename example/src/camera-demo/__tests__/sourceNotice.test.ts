import { describe, expect, it } from '@jest/globals';
import { sourceSupport } from '@gfe/core';
import { findExercise } from '../../content/exercises';
import { translate, type MessageKey } from '../../i18n';
import { jointNames, sourceNotice } from '../sourceNotice';

const t = (key: MessageKey, vars?: Record<string, string | number>) =>
  translate('vi', key, vars);
const def = (id: string) => findExercise(id)!;

describe('sourceNotice', () => {
  it('says nothing when the exercise runs as written', () => {
    expect(
      sourceNotice(sourceSupport(def('squat'), 'mediapipe'), t)
    ).toBeNull();
    // A fallback alone changes nothing the person needs to know.
    expect(
      sourceNotice(sourceSupport(def('plank'), 'apple-vision'), t)
    ).toBeNull();
  });

  it('blocks calf-raise on Apple Vision and names the joint in Vietnamese', () => {
    const n = sourceNotice(
      sourceSupport(def('calf-raise'), 'apple-vision'),
      t
    )!;
    expect(n.blocked).toBe(true);
    expect(n.text).toContain('mũi chân');
    expect(n.text).not.toContain('{{');
  });

  it('tells how many form cues are off, and still counts', () => {
    const n = sourceNotice(sourceSupport(def('squat'), 'apple-vision'), t)!;
    expect(n.blocked).toBe(false);
    expect(n.text).toContain('gót chân');
    expect(n.text).toContain('1');
  });

  it('reads sided and unknown joints', () => {
    expect(jointNames(['left_heel', 'right_heel', 'mid_hip'], t)).toBe(
      'gót chân, hip'
    );
  });
});
