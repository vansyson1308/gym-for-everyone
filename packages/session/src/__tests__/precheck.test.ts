import { describe, expect, it } from '@jest/globals';
import { toLandmarks } from '../../../core/src/synth';
import { meanLuma, precheck, type PrecheckInput } from '../precheck';
import { ASPECT, CONTENT, def, snap, squatBody } from './helpers';

const SQUAT = def('squat');
const standing = toLandmarks(squatBody(178, 5), {
  aspect: ASPECT,
  mirrorFarSide: 0.5,
});
const base: PrecheckInput = {
  def: SQUAT,
  landmarks: standing,
  luma: 120,
  lumaMin: 60,
  snapshot: snap(0),
};
const run = (x: Partial<PrecheckInput>, locale: 'vi' | 'en' = 'vi') =>
  Object.fromEntries(
    precheck({ ...base, ...x }, CONTENT.precheck, locale).map((i) => [i.id, i])
  );

describe('precheck (MS-4)', () => {
  it('passes a standing person in frame, in light, in the start pose', () => {
    const r = run({});
    for (const id of ['inFrame', 'distance', 'light', 'startPose']) {
      expect(r[id]).toMatchObject({ ok: true, fix: null });
    }
    expect(r.light!.label).toBe('Ánh sáng');
  });

  it('says what to do when a check fails, never blocking', () => {
    expect(run({ luma: 40 }).light).toMatchObject({
      ok: false,
      fix: 'Phòng hơi tối, bật thêm đèn để đếm chuẩn hơn.',
    });
    expect(run({ luma: null }).light!.ok).toBeNull();
    const none = run({ landmarks: null });
    expect(none.inFrame!.ok).toBe(false);
    expect(none.inFrame!.fix).toMatch(/^Chưa thấy người/);
    expect(none.distance!.ok).toBeNull();
    // Feet below the frame edge.
    const low = standing.map((p) => ({ ...p, y: p.y + 0.14 }));
    expect(run({ landmarks: low }).inFrame!.ok).toBe(false);
    // Small in the frame: too far.
    const far = standing.map((p) => ({
      ...p,
      x: 0.5 + (p.x - 0.5) * 0.4,
      y: 0.5 + (p.y - 0.5) * 0.4,
    }));
    expect(run({ landmarks: far }).distance!.fix).toBe(
      'Hơi xa, tiến lại gần hơn.'
    );
    const close = standing.map((p) => ({ ...p, y: 0.5 + (p.y - 0.5) * 1.6 }));
    expect(run({ landmarks: close }).distance!.ok).toBe(false);
    expect(run({ snapshot: snap(0, { posture: 'lost' }) }).startPose!.ok).toBe(
      false
    );
    expect(
      run({ snapshot: snap(0, { viewMismatch: 'front' }) }).startPose!.ok
    ).toBe(false);
    expect(run({ snapshot: null }).startPose!.ok).toBeNull();
    expect(run({ luma: 10 }, 'en').light!.fix).toMatch(/dark/);
  });

  it('scenario 06: names the part the comments need and cannot see', () => {
    const parts = CONTENT.coverage.parts;
    expect(run({ parts }).inFrame).toMatchObject({ ok: true, fix: null });
    const noFeet = standing.map((p, i) =>
      [29, 30, 31, 32].includes(i) ? { ...p, v: 0.05 } : p
    );
    // The count does not need the feet: without `parts` nothing changes.
    expect(run({ landmarks: noFeet }).inFrame!.ok).toBe(true);
    expect(run({ landmarks: noFeet, parts }).inFrame).toMatchObject({
      ok: false,
      fix: 'Thấy bạn rồi nhưng chưa rõ bàn chân. Lùi xa thêm hoặc chỉnh máy.',
    });
  });

  it('measures mean luma (BT.601)', () => {
    expect(meanLuma([255, 255, 255, 255, 0, 0, 0, 255])).toBeCloseTo(127.5, 6);
    expect(meanLuma([255, 0, 0, 255])).toBeCloseTo(76.245, 3);
    expect(meanLuma([])).toBe(0);
  });
});
