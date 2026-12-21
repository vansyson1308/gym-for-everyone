import { describe, expect, it } from '@jest/globals';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import {
  labelRepsFor,
  loadDefs,
  setStrictReps,
  type ClipLabels,
  type Evaluation,
} from '../../fixtures/evalLib';
import {
  checkHoldoutVersion,
  holdoutEntries,
  holdoutPaths,
  labelClipInfos,
  mergeHoldout,
  readLabels,
} from '../holdout';
import {
  exerciseVerdict,
  holdoutMarkdown,
  holdoutRows,
  reportHeader,
  scoredView,
  withStrict,
  worstPhantom,
} from '../holdoutReport';
import type { AppReplayReport, PlannedClip } from '../replayLib';

const ROOT = path.resolve(__dirname, '../../..');
const defs = loadDefs(path.join(ROOT, 'content/exercises'));

const entry = (id: string, extra = '') =>
  `  - id: ${id}
    url: https://example.org/${id}.mp4
    license: CC BY 4.0
    exercise: squat
    view: side
    trim: [1.0, 21.0]
    sha256: ${'0'.repeat(64)}
    split: holdout${extra}
`;

describe('holdoutEntries', () => {
  it('takes the entries, skips excluded ones, needs split holdout', () => {
    const yaml = `# sealed\nvideos:\n${entry('a')}\n${entry('b', '\n    excluded: duplicate')}\n${entry('c')}`;
    const e = holdoutEntries(yaml);
    expect(e.ids).toEqual(['a', 'c']);
    expect(e.excluded).toBe(1);
    expect(e.blocks[0]!.startsWith('  - id: a\n')).toBe(true);
    expect(() =>
      holdoutEntries(entry('d').replace('split: holdout', 'split: dev'))
    ).toThrow(/not split: holdout/);
  });
});

describe('holdout versions (R17)', () => {
  it('builds the two contract paths from a version, v3 as before', () => {
    expect(holdoutPaths('v3')).toEqual({
      manifest: 'tools/fixtures/manifest.holdout-v3.yaml',
      labels: 'holdout/v3/labels',
    });
    expect(holdoutPaths('v4')).toEqual({
      manifest: 'tools/fixtures/manifest.holdout-v4.yaml',
      labels: 'holdout/v4/labels',
    });
    expect(holdoutPaths('v12').labels).toBe('holdout/v12/labels');
  });

  it('refuses anything but v<number>', () => {
    for (const bad of [
      undefined,
      '',
      'v',
      '3',
      'V4',
      'v4a',
      'v4 ',
      ' v4',
      'v4\n',
      'v-1',
      'v1.2',
      'v4/../v3',
      '../v4',
      'v4;rm',
      'dev',
    ]) {
      expect(() => checkHoldoutVersion(bad)).toThrow(/bad holdout version/);
      if (bad !== undefined)
        expect(() => holdoutPaths(bad)).toThrow(/bad holdout version/);
    }
    expect(checkHoldoutVersion('v5')).toBe('v5');
  });

  it('names the version in the report header', () => {
    const h = reportHeader('v4', 'abc', 'def').join('\n');
    expect(h).toMatch(/^# Máy đo holdout v4\n/);
    expect(h).toContain('Bộ holdout: `v4`');
    expect(h).toContain('nhánh dữ liệu: `abc`');
    expect(h).toContain('engine: `def`');
    expect(reportHeader('v3')[1]).toContain('nhánh dữ liệu: `?`');
    expect(() => reportHeader('v4x')).toThrow(/bad holdout version/);
  });

  it('the fetch script refuses a bad version before fetching anything', () => {
    const script = path.join(ROOT, 'tools/device/holdout-fetch.sh');
    const tmp = mkdtempSync(path.join(tmpdir(), 'holdout-fetch-'));
    try {
      for (const v of ['', 'v4;true', '../v3', 'v3/x', 'V3']) {
        const r = spawnSync('bash', [script, 'main', path.join(tmp, 'd'), v], {
          cwd: tmp,
          encoding: 'utf8',
        });
        expect({ v, status: r.status, out: r.stdout.trim() }).toEqual({
          v,
          status: 1,
          out: 'bad holdout version',
        });
      }
      expect(existsSync(path.join(tmp, 'd'))).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('mergeHoldout', () => {
  const P = holdoutPaths('v4');
  const labels = (id: string, extra: Partial<ClipLabels> = {}) => ({
    id,
    split: 'holdout',
    window: { fromMs: 500, toMs: 10500, reason: 'test' },
    evaluate: [{ exercise: 'squat', kind: 'positive', reps: 5 }],
    method: 'test',
    labeledBy: 'test',
    reviewed: true,
    ...extra,
  });

  function setup() {
    const tmp = mkdtempSync(path.join(tmpdir(), 'holdout-'));
    const root = path.join(tmp, 'root');
    const src = path.join(tmp, 'sealed');
    mkdirSync(path.join(root, 'tools/fixtures'), { recursive: true });
    mkdirSync(path.join(root, 'fixtures/squat'), { recursive: true });
    writeFileSync(
      path.join(root, 'tools/fixtures/manifest.yaml'),
      `videos:\n${entry('dev-1').replace('holdout', 'dev')}`
    );
    mkdirSync(path.join(src, path.dirname(P.manifest)), {
      recursive: true,
    });
    writeFileSync(
      path.join(src, P.manifest),
      `${entry('h-1')}\n${entry('h-2', '\n    excluded: bad source')}`
    );
    mkdirSync(path.join(src, P.labels, 'squat'), { recursive: true });
    writeFileSync(
      path.join(src, P.labels, 'squat', 'h-1.labels.json'),
      JSON.stringify(labels('h-1'))
    );
    return { tmp, root, src };
  }

  it('appends entries and copies labels without touching dev', () => {
    const { tmp, root, src } = setup();
    try {
      const c = mergeHoldout(src, 'v4', root);
      expect(c).toEqual({
        entries: 1,
        excluded: 1,
        labels: 1,
        labelsWithoutEntry: 0,
      });
      const yaml = readFileSync(
        path.join(root, 'tools/fixtures/manifest.yaml'),
        'utf8'
      );
      expect(yaml).toContain('  - id: dev-1');
      expect(yaml).toContain('  - id: h-1');
      expect(yaml).not.toContain('h-2');
      expect(
        existsSync(path.join(root, 'fixtures/squat/h-1.labels.json'))
      ).toBe(true);
      const read = readLabels(path.join(root, 'fixtures'), 'holdout');
      const infos = labelClipInfos(read, yaml, defs);
      expect(infos).toEqual([
        {
          id: 'h-1',
          window: labels('h-1').window,
          durationMs: 10000,
          exercises: ['squat'],
          g6: true,
        },
      ]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('refuses ids the dev data already has', () => {
    const { tmp, root, src } = setup();
    try {
      writeFileSync(path.join(src, P.manifest), entry('dev-1'));
      expect(() => mergeHoldout(src, 'v4', root)).toThrow(
        /already in the manifest/
      );
      const s2 = setup();
      cpSync(
        path.join(s2.src, P.labels, 'squat', 'h-1.labels.json'),
        path.join(s2.root, 'fixtures/squat/h-1.labels.json')
      );
      expect(() => mergeHoldout(s2.src, 'v4', s2.root)).toThrow(
        /already exists/
      );
      rmSync(s2.tmp, { recursive: true, force: true });
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('reads only the paths of the version asked for', () => {
    const { tmp, root, src } = setup();
    try {
      // The sealed data is v4: asking for v3 finds no v3 manifest.
      expect(() => mergeHoldout(src, 'v3', root)).toThrow(/ENOENT/);
      expect(() => mergeHoldout(src, 'v4x', root)).toThrow(
        /bad holdout version/
      );
      expect(mergeHoldout(src, 'v4', root).entries).toBe(1);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('repsAlt', () => {
  const ev: Evaluation = {
    exercise: 'squat',
    kind: 'positive',
    reps: 10,
    repsAlt: [9, 10],
  };
  it('accepts an alternative count unless strict', () => {
    expect(labelRepsFor(ev, 9)).toBe(9);
    expect(labelRepsFor(ev, 11)).toBe(10);
    const was = setStrictReps(true);
    expect(labelRepsFor(ev, 9)).toBe(10);
    setStrictReps(was);
    expect(labelRepsFor({ ...ev, repsAlt: undefined }, 9)).toBe(10);
  });
});

describe('holdout scoring', () => {
  const squat = defs.get('squat')!;
  it('inView decides the scored view', () => {
    expect(scoredView({ inView: true }, squat, 'front')).toBe(
      squat.camera.view
    );
    expect(scoredView({ inView: false }, squat, squat.camera.view)).toBe(
      'off-view'
    );
    expect(scoredView({}, squat, 'oblique')).toBe('oblique');
  });

  const plan = (clipId: string): PlannedClip => ({
    id: clipId,
    clipId,
    exercise: 'squat',
    detector: 'mp-full',
    view: 'side',
    url: '',
    sha256: '',
    cut: null,
    offsetMs: 0,
    durationS: 10,
    file: `${clipId}.mp4`,
    shard: 0,
  });
  const report = (id: string, reps: number): AppReplayReport => ({
    id,
    exercise: 'squat',
    frames: 300,
    framesWithPose: 300,
    reps: { total: reps, valid: reps, partial: 0 },
    repCountMs: Array.from({ length: reps }, (_, i) => 1000 * (i + 1)),
    perf: {
      detectFps: 30,
      inferP50: null,
      inferP95: null,
      decodeP50: null,
      jsP95: null,
    },
  });
  const lab = (
    id: string,
    ev: Partial<Evaluation>,
    extra: Partial<ClipLabels> = {}
  ): ClipLabels => ({
    id,
    split: 'holdout',
    evaluate: [{ exercise: 'squat', kind: 'positive', reps: 5, ...ev }],
    method: 't',
    labeledBy: 't',
    reviewed: true,
    inView: true,
    ...extra,
  });

  it('medians per generation, phantom from the worst run, repsAlt', () => {
    const labels = new Map([
      ['p1', lab('p1', {})],
      ['p2', lab('p2', { repsAlt: [4, 5] })],
      ['n1', lab('n1', { kind: 'negative', reps: 0 }, { squatLike: true })],
    ]);
    const reports = {
      A: new Map([
        ['p1', [report('p1', 5), report('p1', 5), report('p1', 6)]],
        ['p2', [report('p2', 4), report('p2', 4), report('p2', 4)]],
        ['n1', [report('n1', 0), report('n1', 0), report('n1', 0)]],
      ]),
      B: new Map([
        ['p1', [report('p1', 5), report('p1', 5), report('p1', 5)]],
        ['p2', [report('p2', 4), report('p2', 4), report('p2', 4)]],
        ['n1', [report('n1', 0), report('n1', 2), report('n1', 0)]],
      ]),
    };
    const rows = holdoutRows(
      ['p1', 'p2', 'n1'].map(plan),
      reports,
      labels,
      defs
    );
    expect(rows).toHaveLength(3);
    expect(worstPhantom(rows.find((r) => r.clipId === 'n1')!)).toBe(2);
    const v = exerciseVerdict(rows, 'squat');
    expect(v.perGen.A.exact).toBe(2);
    expect(v.perGen.B.exact).toBe(2);
    expect(v.phantom).toBe(2);
    expect(v.pass).toBe(false);
    const strictRows = withStrict(() =>
      holdoutRows(['p1', 'p2', 'n1'].map(plan), reports, labels, defs)
    );
    const strict = exerciseVerdict(strictRows, 'squat');
    expect(strict.perGen.A.exact).toBe(1);
    expect(holdoutMarkdown(rows, strictRows)).toContain(
      '| squat | 2/2 | 2/2 | 1/2 / 1/2 |'
    );
  });

  it('a generation without runs counts the clip wrong', () => {
    const labels = new Map([['p1', lab('p1', {})]]);
    const rows = holdoutRows(
      [plan('p1')],
      { A: new Map([['p1', [report('p1', 5)]]]), B: new Map() },
      labels,
      defs
    );
    const v = exerciseVerdict(rows, 'squat');
    expect(v.perGen.A.exact).toBe(1);
    expect(v.perGen.B).toEqual({
      clips: 1,
      exact: 0,
      labelReps: 5,
      absError: 5,
      missing: 1,
    });
    expect(v.errorShare).toBe(1);
  });
});

describe('holdout.yml contract (QC-R13)', () => {
  const wf = readFileSync(
    path.join(ROOT, '.github/workflows/holdout.yml'),
    'utf8'
  );
  const fetch = readFileSync(
    path.join(ROOT, 'tools/device/holdout-fetch.sh'),
    'utf8'
  );

  it('is dispatched with the five inputs and the PM confirmation', () => {
    for (const input of [
      'holdout_ref:',
      'holdout_version:',
      'engine_ref:',
      'qc_round:',
      'confirm:',
    ])
      expect(wf).toContain(`      ${input}\n        description:`);
    // Every input is required (R17: the round and version too).
    expect(wf.match(/        required: true\n/g)).toHaveLength(5);
    // The confirmation: PM-QC-<round>, the round strictly R<number>.
    expect(wf).toContain('if ! [[ "$QC_ROUND" =~ ^R[0-9]+$ ]]; then');
    expect(wf).toContain('if [ "$CONFIRM" != "PM-QC-$QC_ROUND" ]; then');
    expect(wf).toContain('if ! [[ "$HOLDOUT_VERSION" =~ ^v[0-9]+$ ]]; then');
    expect(wf).toContain('HOLDOUT_VERSION: ${{ inputs.holdout_version }}');
    // A push only registers the workflow: no job runs on it.
    expect(wf).toContain("if: github.event_name == 'workflow_dispatch'");
    expect(wf).not.toMatch(/pull_request|schedule:/);
  });

  it('takes exactly the two contract paths of the version asked for', () => {
    expect(fetch).toContain(
      'git archive FETCH_HEAD -- "tools/fixtures/manifest.holdout-${VERSION}.yaml" "holdout/${VERSION}/labels"'
    );
    expect(fetch).toContain(
      'yarn tsx tools/device/holdout.ts merge "$DEST" "$VERSION"'
    );
    // The script builds the same paths as holdoutPaths.
    const P = holdoutPaths('v7');
    const v7 = (x: string) => x.replace('${VERSION}', 'v7');
    expect(v7('tools/fixtures/manifest.holdout-${VERSION}.yaml')).toBe(
      P.manifest
    );
    expect(v7('holdout/${VERSION}/labels')).toBe(P.labels);
    // Every fetch and the report get the version; nothing names v3.
    const fetches = [...wf.matchAll(/holdout-fetch\.sh .*/g)].map((m) => m[0]);
    expect(fetches).toHaveLength(3);
    for (const f of fetches)
      expect(f).toContain('.cache/holdout-src "$HOLDOUT_VERSION"');
    expect(wf).toContain(
      '"$HOLDOUT_VERSION" "${{ needs.clips.outputs.holdout_sha }}" "${{ needs.clips.outputs.engine_sha }}"'
    );
    expect(wf).not.toMatch(/holdout-v3|holdout\/v3|PM-QC-R14/);
  });

  it('cuts two generations and replays each', () => {
    expect(wf).toContain('CUT_IMAGE: gfe-cut:pinned');
    expect(wf).toContain('GEN_B_DIR: .cache/holdout-clips-B');
    expect(wf).toMatch(/gen: \[A, B\]/);
  });

  it('uploads reports, landmarks and digests only', () => {
    const paths = [
      ...wf.matchAll(
        /upload-artifact@v4\n\s+with:\n(?:\s+\w+:.*\n)*?\s+path: (.+)/g
      ),
    ].map((m) => m[1]!.trim());
    expect(paths.sort()).toEqual([
      '.cache/holdout-digests',
      '.cache/holdout-replay',
      '.cache/holdout-report',
    ]);
    expect(wf).toContain("-name '*.png' -o -name '*.mp4'");
    expect(wf).toContain(
      "find .cache/holdout-report -type f ! -name '*.landmarks.json*' ! -name 'holdout-report.md' -delete"
    );
    // Caches of the run are deleted at the end.
    expect(wf).toContain(
      'gh api -X DELETE "repos/$REPO/actions/caches?key=$CACHE_TAG-$k"'
    );
  });
});
