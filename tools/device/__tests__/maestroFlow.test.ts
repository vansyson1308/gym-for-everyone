import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

const DEVICE = path.resolve(__dirname, '..');

/**
 * Behaves per run as the words of $PLAN say: `ok`, `step` (a step of the flow
 * failed) or `driver` (its driver did not start: no commands.json).
 */
const FAKE_MAESTRO = `#!/usr/bin/env bash
n=$(( $(cat "$FAKE/runs" 2> /dev/null || echo 0) + 1 )); echo "$n" > "$FAKE/runs"
while [ $# -gt 0 ]; do case "$1" in
  --test-output-dir) dir=$2; shift 2 ;; --output) xml=$2; shift 2 ;; *) shift ;;
esac; done
set -- $PLAN; what=\${!n}
echo "$what" > "$xml"
[ "$what" = driver ] && exit 1
mkdir -p "$dir/t$n/flow"; echo '[]' > "$dir/t$n/flow/commands.json"
echo png > "$dir/t$n/shot-$n.png"
[ "$what" = ok ]
`;

describe('maestro_flow (R23)', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'gfe-maestro-'));
    mkdirSync(path.join(dir, 'bin'));
    mkdirSync(path.join(dir, 'out/screens'), { recursive: true });
    mkdirSync(path.join(dir, 'here/maestro'), { recursive: true });
    writeFileSync(path.join(dir, 'bin/maestro'), FAKE_MAESTRO);
    chmodSync(path.join(dir, 'bin/maestro'), 0o755);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const run = (plan: string) => {
    const r = spawnSync(
      'bash',
      ['-uc', `. "${DEVICE}/maestro-flow.sh"; maestro_flow stop.yaml stop`],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`,
          FAKE: dir,
          PLAN: plan,
          OUT: path.join(dir, 'out'),
          HERE: path.join(dir, 'here'),
        },
      }
    );
    const runs = Number(readFileSync(path.join(dir, 'runs'), 'utf8'));
    return { rc: r.status, runs, out: r.stdout };
  };
  const restarted = () =>
    existsSync(path.join(dir, 'out/maestro-restarts.txt'));

  it('runs a flow that passes once and keeps its screenshots', () => {
    expect(run('ok')).toMatchObject({ rc: 0, runs: 1, out: '' });
    expect(existsSync(path.join(dir, 'out/screens/shot-1.png'))).toBe(true);
    expect(restarted()).toBe(false);
  });

  it('never repeats a flow that started and failed in the app', () => {
    expect(run('step ok')).toMatchObject({ rc: 1, runs: 1 });
    expect(restarted()).toBe(false);
  });

  it("starts again when Maestro's own driver did not start, and says so", () => {
    const r = run('driver ok');
    expect(r).toMatchObject({ rc: 0, runs: 2 });
    expect(r.out).toMatch(/driver did not start for 'stop'/);
    expect(restarted()).toBe(true);
    expect(
      readFileSync(path.join(dir, 'out/maestro-stop-try1.xml'), 'utf8')
    ).toBe('driver\n');
  });

  it('fails when the second start fails too, and does not try a third', () => {
    expect(run('driver driver ok')).toMatchObject({ rc: 1, runs: 2 });
  });

  it('a flow that failed in the app after the restart stays failed', () => {
    expect(run('driver step ok')).toMatchObject({ rc: 1, runs: 2 });
  });
});
