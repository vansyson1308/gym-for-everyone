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

  it('let every wait before a dismiss also stop at the dialog (R08)', () => {
    // With the dialog focused Maestro sees only the dialog, so a wait for an
    // app text alone times out even though the app is drawn under it.
    for (const f of [
      'open-camera-demo.yaml',
      'stop-and-back.yaml',
      'share-log.yaml',
    ]) {
      const lines = read(f).split('\n');
      lines.forEach((line, i) => {
        if (!/^- runFlow: dismiss-system-anr\.yaml/.test(line)) return;
        const wait = lines
          .slice(0, i)
          .reverse()
          .find((l) => /^\s+visible: /.test(l));
        if (wait === undefined) return;
        expect(wait).toMatch(/\|\.\*isn\.t responding'$/);
      });
      // The first command waits for the app or the dialog, never for the
      // app alone.
      const first = lines.findIndex((l) => /^\s+visible: /.test(l));
      const dismiss = lines.findIndex((l) =>
        /^- runFlow: dismiss-system-anr\.yaml/.test(l)
      );
      expect(
        first === -1 ||
          dismiss < first ||
          /isn\.t responding/.test(lines[first]!)
      ).toBe(true);
    }
  });

  it('scroll to Cài đặt, which is below the fold on the 320x640 screen', () => {
    const s = read('share-log.yaml');
    expect(s).toMatch(/scrollUntilVisible:\s+element: 'Cài đặt'/);
    expect(s).not.toMatch(/visible: 'Cài đặt'/);
  });
});
