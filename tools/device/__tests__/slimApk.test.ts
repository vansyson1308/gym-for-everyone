/**
 * Store APK = MediaPipe full only (docs/adr/0007-slim-apk.md, R10): the
 * Gradle flag, the stand-in classes of the store build, the CI check of the
 * APK and the choice of APK per device-lab plan.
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

  it('defaults to MediaPipe full and adds ML Kit and lite only for "all" (R10)', () => {
    expect(gradle).toMatch(/findProperty\("gfeDetectors"\) \?: "mpfull"/);
    const deps = gradle.slice(gradle.indexOf('dependencies {'));
    const guardAt = deps.indexOf('if (gfeAllDetectors) {');
    expect(deps.indexOf('com.google.mediapipe:tasks-vision')).toBeLessThan(
      guardAt
    );
    for (const lib of [
      'com.google.mlkit:pose-detection:',
      'com.google.mlkit:pose-detection-accurate',
    ]) {
      expect(deps.indexOf(lib)).toBeGreaterThan(guardAt);
    }
    expect(gradle).toContain(
      'gfeAllDetectors ? (project.findProperty("gfePoseModels") ?: "lite,full") : "full"'
    );
    expect(gradle).toContain(
      'gfeAllDetectors ? "src/allDetectors/java" : "src/mpFullOnly/java"'
    );
  });

  it('keeps ML Kit out of the shared sources', () => {
    for (const f of [
      'NitroPoseExercises.kt',
      'MediaPipePose.kt',
      'YuvToArgb.kt',
      'YuvPacking.kt',
      'StepTimings.kt',
      'DetectorBuild.kt',
    ]) {
      const src = read(`android/src/main/${PKG}/${f}`);
      expect(src).not.toMatch(/import com\.google\.(mlkit|android\.gms)/);
    }
  });

  it('gives both builds the same classes and members', () => {
    for (const f of ['MlKitPose.kt', 'ExtraDetectors.kt']) {
      const all = read(`android/src/allDetectors/${PKG}/${f}`);
      const slim = read(`android/src/mpFullOnly/${PKG}/${f}`);
      const decl = (s: string) =>
        [...s.matchAll(/^internal (?:class|object) (\w+)(\([^)]*\))?/gm)].map(
          (m) => m[0]
        );
      expect(decl(slim)).toEqual(decl(all));
      for (const member of [
        'val models',
        'fun detect(',
        'override fun close',
      ]) {
        expect(all.includes(member)).toBe(slim.includes(member));
      }
    }
    const sig = (s: string) => s.match(/fun detect\([^)]*\): [\w?]+/)?.[0];
    expect(sig(read(`android/src/mpFullOnly/${PKG}/MlKitPose.kt`))).toBe(
      sig(read(`android/src/allDetectors/${PKG}/MlKitPose.kt`))
    );
    expect(read(`android/src/mpFullOnly/${PKG}/ExtraDetectors.kt`)).toContain(
      'arrayOf(PoseModel.MPFULL)'
    );
  });

  it('rejects a model the build does not carry before using any resource', () => {
    const mp = read(`android/src/main/${PKG}/MediaPipePose.kt`);
    const check = mp.indexOf('variant.model !in ExtraDetectors.models');
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(mp.indexOf('private val converter'));
  });

  it('asks for the vendor OpenCL library, not required (GPU delegate)', () => {
    expect(read('android/src/main/AndroidManifest.xml')).toMatch(
      /<uses-native-library\s+android:name="libOpenCL.so"\s+android:required="false"\s*\/>/
    );
  });
});

describe('APK for a device-lab plan', () => {
  it('builds the store APK when only MediaPipe full is measured', () => {
    expect(gradleDetectors(['mp-full'])).toBe('mpfull');
    expect(gradleDetectors(['mp-full-gpu', 'mp-full', 'mp-full-r07'])).toBe(
      'mpfull'
    );
    expect(gradleDetectors(['mlkit', 'mp-full'])).toBe('all');
    expect(gradleDetectors(['mp-lite'])).toBe('all');
    expect(gradleDetectors(['mp-full-x'])).toBe('all');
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
    'classes.dex':
      'Lcom/google/mediapipe/tasks/vision/poselandmarker/PoseLandmarker;',
    'lib/arm64-v8a/libmediapipe_tasks_vision_jni.so': 'so',
    'assets/gfe_models/pose_landmarker_full.task': 'm',
  };

  it('passes MediaPipe full and prints the size', () => {
    const r = run(base);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/\d+ bytes/);
    expect(r.stdout).toContain('store APK: MediaPipe full only');
  });

  it.each([
    ['assets/gfe_models/pose_landmarker_lite.task'],
    ['assets/mlkit_pose/pose_landmark_detector_lite_f16_inf.tflite'],
    ['assets/mlkit_pose/pose_landmark_detector_full_f16_inf.tflite'],
  ])('fails on %s', (extra) => {
    const r = run({ ...base, [extra]: 'x' });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain(extra);
  });

  it.each([
    ['assets/gfe_models/pose_landmarker_full.task'],
    ['lib/arm64-v8a/libmediapipe_tasks_vision_jni.so'],
  ])('fails without %s', (gone) => {
    const files: Record<string, string> = { ...base };
    delete files[gone];
    const r = run(files);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('missing');
  });

  it('makes CI fail when the check fails behind tee', () => {
    const ci = read('.github/workflows/ci.yml');
    const at = ci.indexOf('bash tools/device/check-slim-apk.sh');
    expect(ci.lastIndexOf('set -o pipefail', at)).toBeGreaterThan(
      ci.lastIndexOf('- name:', at)
    );
  });

  it('fails on ML Kit pose classes in a dex file', () => {
    const r = run({
      ...base,
      'classes2.dex': 'Lcom/google/mlkit/vision/pose/PoseDetection;',
    });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('classes2.dex');
  });
});
