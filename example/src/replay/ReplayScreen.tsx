/**
 * Replay screen (MT-3, test build only; docs/adr/0005-device-lab.md). Opened
 * by the device-lab jobs with the `gfeReplay` launch extra, never reachable
 * from the app's menus. For each clip of the manifest it decodes the video
 * on the phone, runs the clip's detector (ADR-0006 candidate, the same
 * native path as the camera) and the DemoSession of the camera demo, and
 * writes replay-<id>.json and landmarks-<id>.json (joint coordinates in the
 * fixture format, face detail zeroed), then replay-done.json, in the
 * device-lab folder. Videos are pushed there by CI and deleted after the job.
 */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import {
  gfeDevice,
  nitroPoseExercises,
} from 'react-native-nitro-pose-exercises';
import { CUES, findExercise } from '../content/exercises';
import { applyDetector, poseSourceOf, type DetectorId } from '../detectors';
import { diag, logPerf } from '../diagnostics';
import { EXTRACTOR, LandmarkRecorder } from './landmarkExport';
import {
  parseManifest,
  runReplayClip,
  singleFlight,
  type ReplayFrameSource,
} from './replayRun';

const nativeSource: ReplayFrameSource = {
  open: (path) => nitroPoseExercises.openReplay(path),
  next: () => nitroPoseExercises.nextReplayFrame(),
  skip: () => nitroPoseExercises.skipReplayFrame(),
  close: () => nitroPoseExercises.closeReplay(),
  timings: () => nitroPoseExercises.drainTimings(),
};

async function runManifest(
  manifestName: string,
  progress: (line: string) => void
) {
  const errors: string[] = [];
  let done = 0;
  let clips = 0;
  try {
    const text = gfeDevice.readLabFile(manifestName);
    if (text === undefined) throw new Error(`missing ${manifestName}`);
    const manifest = parseManifest(text);
    clips = manifest.clips.length;
    const dir = gfeDevice.labDir();
    let current: DetectorId | null = null;
    for (const clip of manifest.clips) {
      progress(`▶ ${clip.id}`);
      try {
        const def = findExercise(clip.exercise);
        if (!def) throw new Error(`unknown exercise ${clip.exercise}`);
        if (clip.detector !== current) {
          const t0 = Date.now();
          await applyDetector(nitroPoseExercises, clip.detector);
          current = clip.detector;
          diag.log('detector-init', {
            model: clip.detector,
            ms: Date.now() - t0,
          });
        }
        const src = poseSourceOf(clip.detector);
        const recorder = new LandmarkRecorder(src);
        const report = await runReplayClip(
          clip,
          `${dir}/${clip.file}`,
          def,
          CUES,
          nativeSource,
          { onSample: logPerf, detector: src, recorder }
        );
        gfeDevice.writeLabFile(
          `replay-${clip.id}.json`,
          JSON.stringify(report, null, 1)
        );
        gfeDevice.writeLabFile(
          `landmarks-${clip.id}.json`,
          JSON.stringify(
            recorder.build({
              id: clip.id,
              exercise: clip.exercise,
              detector: clip.detector,
              extractor: EXTRACTOR[clip.detector],
              video: {
                width: report.video.width,
                height: report.video.height,
                rotation: report.video.rotation,
                fps: report.video.fps,
              },
            })
          )
        );
        if (report.perf.fallback) {
          // GFE_DIAG: the GPU candidate ran on CPU for this clip (R08).
          diag.log('gpu-fallback', {
            detector: clip.detector,
            clip: clip.id,
            reason: report.perf.fallback,
          });
        }
        diag.log('replay', {
          clip: clip.id,
          delegate: report.perf.delegate,
          frames: report.frames,
          reps: report.reps.total,
          wallMs: report.perf.wallMs,
        });
        progress(
          `✓ ${clip.id}: ${report.reps.total} rep, ${report.frames} khung`
        );
        done++;
      } catch (e) {
        const msg = `${clip.id}: ${String(e)}`;
        errors.push(msg);
        diag.log('error', { where: 'replay', message: msg });
        progress(`✗ ${msg}`);
      }
    }
  } catch (e) {
    errors.push(String(e));
    progress(`✗ ${String(e)}`);
  } finally {
    try {
      nitroPoseExercises.release();
    } catch {}
    gfeDevice.writeLabFile(
      'replay-done.json',
      JSON.stringify({ clips, done, errors })
    );
    progress('Xong.');
  }
}

/** Progress of the run in progress, shared by every mount of the screen. */
const progressLines: string[] = [];
const listeners = new Set<(lines: string[]) => void>();

export function ReplayScreen({
  manifest,
  onDone,
}: {
  manifest: string;
  onDone?: () => void;
}) {
  const [lines, setLines] = useState<string[]>([`Phát lại: ${manifest}`]);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  // Runs once per manifest for the life of the JS runtime: a re-render or a
  // remount after the activity is recreated joins the run in progress.
  useEffect(() => {
    let mounted = true;
    const show = (all: string[]) => {
      if (mounted) setLines([`Phát lại: ${manifest}`, ...all]);
    };
    listeners.add(show);
    show(progressLines);
    singleFlight(`replay:${manifest}`, () =>
      runManifest(manifest, (l) => {
        progressLines.push(l);
        for (const f of listeners) f(progressLines);
      })
    ).then(() => {
      if (mounted) onDoneRef.current?.();
    });
    return () => {
      mounted = false;
      listeners.delete(show);
    };
  }, [manifest]);
  return (
    <ScrollView contentContainerStyle={styles.body}>
      {lines.map((l, i) => (
        <Text key={i} style={styles.line}>
          {l}
        </Text>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 24, paddingTop: 48, gap: 8, backgroundColor: '#111' },
  line: { color: '#eee', fontSize: 15, fontFamily: 'monospace' },
});
