import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import { gfeDevice } from 'react-native-nitro-pose-exercises';
import type { SetSummary } from '@gfe/core';
import { safeDeviceInfo } from './diagnostics';
import type { PerfSample } from './diagnostics/perf';
import { parseLoopPlan, segmentFileName } from './deviceLab/loopPlan';
import { DEFAULT_DETECTOR } from './detectors';
import { useAppDiagnostics } from './diagnostics/useAppDiagnostics';
import { I18nProvider } from './i18n';
import type { Route } from './navigation';
import { CameraDemoScreen } from './screens/CameraDemoScreen';
import { cameraRuntimes } from './camera-demo/cameraRuntimes';
import { ExperimentsScreen } from './screens/ExperimentsScreen';
import { ReplayScreen } from './replay/ReplayScreen';
import { HomeScreen } from './screens/HomeScreen';
import { SettingsScreen } from './screens/SettingsScreen';

/**
 * Minimal in-house stack navigator for M0 (ADR-0002: a navigation library is
 * chosen when the workout player lands in M2).
 */
function Navigator() {
  const [stack, setStack] = useState<Route[]>(['home']);
  const route = stack[stack.length - 1] ?? 'home';

  const navigate = useCallback(
    (next: Route) => setStack((s) => [...s, next]),
    []
  );
  const goBack = useCallback(
    () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
    []
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 1) {
        goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, goBack]);

  switch (route) {
    case 'experiments':
      return <ExperimentsScreen navigate={navigate} onBack={goBack} />;
    case 'settings':
      return <SettingsScreen onBack={goBack} />;
    case 'cameraDemo':
      return <CameraDemoScreen onBack={goBack} />;
    case 'home':
    default:
      return <HomeScreen navigate={navigate} />;
  }
}

/**
 * Launch props come from MainActivity. `gfeReplay` (a manifest name in the
 * device-lab folder) is only passed by the test build, and is ignored unless
 * the native side also reports a test build (docs/adr/0005-device-lab.md).
 */
export default function App(props: { gfeReplay?: string; gfeLoop?: string }) {
  useAppDiagnostics();
  const testBuild = safeDeviceInfo()?.testBuild === true;
  const replay =
    testBuild && typeof props.gfeReplay === 'string' ? props.gfeReplay : null;
  // Test Lab game loop: the app closes itself when the scenario is done.
  const loop = testBuild ? props.gfeLoop : undefined;
  return (
    <I18nProvider>
      {loop === 'smoke' ? (
        <LoopSmoke />
      ) : replay !== null ? (
        <ReplayScreen
          manifest={replay}
          onDone={loop === 'replay' ? () => BackHandler.exitApp() : undefined}
        />
      ) : (
        <Navigator />
      )}
    </I18nProvider>
  );
}

/**
 * Game loop scenario 1: squat on the real camera, one segment per detector
 * of `loop.json` (R08; default one 5-minute segment), then exit. Each
 * segment's GFE_PERF samples go to a device-lab file for the Test Lab report.
 */
function LoopSmoke() {
  const plan = useMemo(() => {
    let text: string | undefined;
    try {
      text = gfeDevice.readLabFile('loop.json');
    } catch {}
    return parseLoopPlan(text, DEFAULT_DETECTOR);
  }, []);
  const [index, setIndex] = useState(0);
  const samples = useRef<PerfSample[]>([]);
  const results = useRef<{ detector: string; reps: number | null }[]>([]);
  const segment = plan[index];

  const onDone = useCallback(
    (summary: SetSummary | null) => {
      if (!segment) return;
      const reps = summary?.reps.total ?? null;
      try {
        gfeDevice.writeLabFile(
          segmentFileName(index, segment.detector),
          JSON.stringify({
            detector: segment.detector,
            seconds: segment.seconds,
            ...(segment.pipeline ? { pipeline: segment.pipeline } : {}),
            // R32: worklet runtimes created since launch; must not grow
            // from one segment to the next (tools/device/pipeline.ts).
            runtimes: cameraRuntimes.runtimesCreated(),
            reps,
            samples: samples.current,
          })
        );
      } catch {}
      samples.current = [];
      results.current.push({ detector: segment.detector, reps });
      if (index + 1 < plan.length) {
        // Let the camera close before the next segment opens it.
        setTimeout(() => setIndex(index + 1), 2000);
        return;
      }
      try {
        gfeDevice.writeLabFile(
          'smoke-done.json',
          JSON.stringify({ reps, segments: results.current })
        );
      } catch {}
      setTimeout(() => BackHandler.exitApp(), 2000);
    },
    [index, plan.length, segment]
  );
  const auto = useMemo(
    () =>
      segment
        ? {
            exerciseId: 'squat',
            seconds: segment.seconds,
            detector: segment.detector,
            pipeline: segment.pipeline,
            onSample: (s: PerfSample) => samples.current.push(s),
            onDone,
          }
        : undefined,
    [segment, onDone]
  );
  if (!auto) return null;
  return <CameraDemoScreen key={index} onBack={() => {}} auto={auto} />;
}
