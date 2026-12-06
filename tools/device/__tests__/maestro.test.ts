import { describe, expect, it } from '@jest/globals';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(__dirname, '..', 'maestro');
const flows = readdirSync(DIR).filter((f) => f.endsWith('.yaml'));
const read = (f: string) => readFileSync(join(DIR, f), 'utf8');

describe('device-smoke Maestro flows', () => {
  it('only run sub-flows that exist', () => {
    for (const f of flows) {
      for (const m of read(f).matchAll(/runFlow:\s+(\S+\.yaml)/g)) {
        expect(existsSync(join(DIR, m[1]!))).toBe(true);
      }
    }
  });

  it('clear a system "isn\'t responding" dialog before the first tap (R07)', () => {
    for (const f of [
      'open-camera-demo.yaml',
      'stop-and-back.yaml',
      'share-log.yaml',
    ]) {
      const s = read(f);
      const dismiss = s.indexOf('runFlow: dismiss-system-anr.yaml');
      expect(dismiss).toBeGreaterThan(0);
      expect(dismiss).toBeLessThan(s.indexOf('tapOn:'));
    }
    // The sub-flow only acts when the dialog is there.
    expect(read('dismiss-system-anr.yaml')).toMatch(/when:\s+visible:/);
  });

  it('scroll to Cài đặt, which is below the fold on the 320x640 screen', () => {
    const s = read('share-log.yaml');
    expect(s).toMatch(/scrollUntilVisible:\s+element: 'Cài đặt'/);
    expect(s).not.toMatch(/visible: 'Cài đặt'/);
  });
});

describe('GPU candidate flow (R08)', () => {
  it('taps the detector row until the GPU candidate the flow expects', async () => {
    const { DEFAULT_DETECTOR, nextDetector } =
      await import('../../../example/src/detectors');
    const { vi } = await import('../../../example/src/i18n/vi');
    const s = read('gpu-fallback.yaml');
    const taps = s.match(/- tapOn: 'Bộ nhận dạng tư thế'/g)?.length ?? 0;
    let d = DEFAULT_DETECTOR;
    for (let i = 0; i < taps; i++) d = nextDetector(d);
    expect(d).toBe('mp-full-gpu');
    const label = (vi as Record<string, string>)[`detector.${d}`];
    expect(s).toContain(`visible: '${label}'`);
  });
});
