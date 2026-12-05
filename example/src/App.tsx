import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler } from 'react-native';
import { gfeDevice } from 'react-native-nitro-pose-exercises';
import type { SetSummary } from '@gfe/core';
import { safeDeviceInfo } from './diagnostics';
import { useAppDiagnostics } from './diagnostics/useAppDiagnostics';
import { I18nProvider } from './i18n';
import type { Route } from './navigation';
import { CameraDemoScreen } from './screens/CameraDemoScreen';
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

/** Game loop scenario 1: 5 minutes of squat on the real camera, then exit. */
function LoopSmoke() {
  const onDone = useCallback((summary: SetSummary | null) => {
    try {
      gfeDevice.writeLabFile(
        'smoke-done.json',
        JSON.stringify({ reps: summary?.reps.total ?? null })
      );
    } catch {}
    setTimeout(() => BackHandler.exitApp(), 2000);
  }, []);
  const auto = useMemo(
    () => ({ exerciseId: 'squat', seconds: 300, onDone }),
    [onDone]
  );
  return <CameraDemoScreen onBack={() => {}} auto={auto} />;
}
