/**
 * Store APK = ML Kit fast only (docs/adr/0007-slim-apk.md): the Gradle flag,
 * the stand-in classes of the ML Kit-only build, the CI check of the APK and
 * the choice of APK per device-lab plan.
 */
import { describe, expect, it } from '@jest/globals';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { gradleDetectors } from '../replayLib';

const ROOT = path.resolve(__dirname, '../../..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const PKG = 'java/com/margelo/nitro/nitroposeexercises';

describe('Gradle flag gfeDetectors', () => {
  const gradle = read('android/build.gradle');

  it('defaults to ML Kit only and adds the other candidates only for "all"', () => {
    expect(gradle).toMatch(/findProperty\("gfeDetectors"\) \?: "mlkit"/);
    const deps = gradle.slice(gradle.indexOf('dependencies {'));
    const guarded = deps.slice(deps.indexOf('if (gfeAllDetectors) {'));
    for (const lib of [
      'com.google.mediapipe:tasks-vision',
      'com.google.mlkit:pose-detection-accurate',
    ]) {
      expect(deps.indexOf(lib)).toBeGreaterThan(
        deps.indexOf('if (gfeAllDetectors) {')
      );
      expect(guarded).toContain(lib);
    }
    expect(gradle).toContain(
      'gfeAllDetectors ? (project.findProperty("gfePoseModels") ?: "lite,full") : "none"'
    );
    expect(gradle).toContain(
      'gfeAllDetectors ? "src/allDetectors/java" : "src/mlkitOnly/java"'
    );
  });

  it('keeps MediaPipe and the accurate model out of the shared sources', () => {
    for (const f of [
      'NitroPoseExercises.kt',
      'YuvToArgb.kt',
      'StepTimings.kt',
      'DetectorBuild.kt',
    ]) {
      const src = read(`android/src/main/${PKG}/${f}`);
      expect(src).not.toMatch(
        /com\.google\.mediapipe|AccuratePoseDetectorOptions/
      );
    }
  });

  it('gives both builds the same classes and constructor', () => {
    for (const f of ['MediaPipePose.kt', 'ExtraDetectors.kt']) {
      const all = read(`android/src/allDetectors/${PKG}/${f}`);
      const slim = read(`android/src/mlkitOnly/${PKG}/${f}`);
      const decl = (s: string) =>
        [...s.matchAll(/^internal (?:class|object) (\w+)/gm)].map((m) => m[1]);
      expect(decl(slim)).toEqual(decl(all));
      for (const member of [
        'val models',
        'fun accurateMlKit',
        'fun detect(',
        'override fun close',
        'enum class Variant',
      ]) {
        expect(all.includes(member)).toBe(slim.includes(member));
      }
    }
    const ctor = (s: string) =>
      [
        ...s.matchAll(
          /^ {2}(?:@Suppress\("UNUSED_PARAMETER"\) )?(?:private )?(?:val )?(\w+): (\w+),$/gm
        ),
      ].map((m) => `${m[1]}: ${m[2]}`);
    expect(ctor(read(`android/src/mlkitOnly/${PKG}/MediaPipePose.kt`))).toEqual(
      ctor(read(`android/src/allDetectors/${PKG}/MediaPipePose.kt`))
    );
    expect(read(`android/src/mlkitOnly/${PKG}/ExtraDetectors.kt`)).toContain(
      'arrayOf(PoseModel.FAST)'
    );
  });
});

describe('APK for a device-lab plan', () => {
  it('builds the store APK when only ML Kit fast is measured', () => {
    expect(gradleDetectors(['mlkit'])).toBe('mlkit');
    expect(gradleDetectors(['mlkit', 'mp-full'])).toBe('all');
    expect(gradleDetectors(['mlkit-accurate'])).toBe('all');
  });

  it('passes the flag in both device workflows', () => {
    expect(read('.github/workflows/device.yml')).toContain(
      '-PgfeDetectors="$det"'
    );
    const lab = read('.github/workflows/test-lab.yml');
    expect(lab).toContain('-PgfeDetectors=${{ steps.plan.outputs.detectors }}');
    // The plan step (which sets the output) runs before the build.
    expect(lab.indexOf('gradle-detectors "$STAGE"')).toBeLessThan(
      lab.indexOf('./gradlew assembleRelease')
    );
  });
});

describe('check-slim-apk.sh', () => {
  const script = path.join(ROOT, 'tools/device/check-slim-apk.sh');
  const apk = (files: Record<string, string>) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gfe-apk-'));
    for (const [name, body] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, 'x', name)), { recursive: true });
      writeFileSync(path.join(dir, 'x', name), body);
    }
    execFileSync('zip', ['-qr', '../app.apk', '.'], {
      cwd: path.join(dir, 'x'),
    });
    return { file: path.join(dir, 'app.apk'), dir };
  };
  const run = (files: Record<string, string>) => {
    const a = apk(files);
    try {
      return spawnSync('bash', [script, a.file], { encoding: 'utf8' });
    } finally {
      rmSync(a.dir, { recursive: true, force: true });
    }
  };
  const base = {
    'classes.dex': 'Lcom/google/mlkit/vision/pose/PoseDetection;',
    'assets/mlkit_pose/pose_landmark_detector_lite_f16_inf.tflite': 'm',
    'assets/mlkit_pose/pose_person_detector_f16.tflite': 'p',
  };

  it('passes ML Kit fast and prints the size', () => {
    // ML Kit fast ships this version file itself (R08 CI APK).
    const r = run({
      ...base,
      'mediapipe-internal.properties': 'client=mediapipe-internal',
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/\d+ bytes/);
    expect(r.stdout).toContain('slim APK');
  });

  it.each([
    ['lib/arm64-v8a/libmediapipe_tasks_vision_jni.so'],
    ['assets/gfe_models/pose_landmarker_full.task'],
    ['assets/mlkit_pose/pose_landmark_detector_full_f16_inf.tflite'],
  ])('fails on %s', (extra) => {
    const r = run({ ...base, [extra]: 'x' });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain(extra);
  });

  it('makes CI fail when the check fails behind tee', () => {
    const ci = read('.github/workflows/ci.yml');
    const at = ci.indexOf('bash tools/device/check-slim-apk.sh');
    expect(ci.lastIndexOf('set -o pipefail', at)).toBeGreaterThan(
      ci.lastIndexOf('- name:', at)
    );
  });

  it('fails on MediaPipe classes in a dex file', () => {
    const r = run({
      ...base,
      'classes2.dex':
        'Lcom/google/mediapipe/tasks/vision/poselandmarker/PoseLandmarker;',
    });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('classes2.dex');
  });
});
