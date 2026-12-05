/**
 * Replay screen (MT-3, test build only; docs/adr/0005-device-lab.md). Opened
 * by the device-lab jobs with the `gfeReplay` launch extra, never reachable
 * from the app's menus. For each clip of the manifest it decodes the video
 * on the phone, runs the same ML Kit path and DemoSession as the camera demo
 * and writes replay-<id>.json, then replay-done.json, in the device-lab
 * folder. Videos are pushed there by CI and deleted after the job.
 */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import {
  gfeDevice,
  nitroPoseExercises,
} from 'react-native-nitro-pose-exercises';
import { CUES, findExercise } from '../content/exercises';
import { diag, logPerf } from '../diagnostics';
import {
  parseManifest,
  runReplayClip,
  type ReplayFrameSource,
} from './replayRun';

const nativeSource: ReplayFrameSource = {
  open: (path) => nitroPoseExercises.openReplay(path),
  next: () => nitroPoseExercises.nextReplayFrame(),
  close: () => nitroPoseExercises.closeReplay(),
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
    await nitroPoseExercises.initialize('fast');
    const dir = gfeDevice.labDir();
    for (const clip of manifest.clips) {
      progress(`▶ ${clip.id}`);
      try {
        const def = findExercise(clip.exercise);
        if (!def) throw new Error(`unknown exercise ${clip.exercise}`);
        const report = await runReplayClip(
          clip,
          `${dir}/${clip.file}`,
          def,
          CUES,
          nativeSource,
          { onSample: logPerf }
        );
        gfeDevice.writeLabFile(
          `replay-${clip.id}.json`,
          JSON.stringify(report, null, 1)
        );
        diag.log('replay', {
          clip: clip.id,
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
  // Runs once per manifest; a re-render never starts a second run.
  useEffect(() => {
    runManifest(manifest, (l) => setLines((prev) => [...prev, l])).then(() =>
      onDoneRef.current?.()
    );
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
