import { useCallback, useEffect, useState } from 'react';
import { BackHandler } from 'react-native';
import { I18nProvider } from './i18n';
import type { Route } from './navigation';
import { CameraDemoScreen } from './screens/CameraDemoScreen';
import { ExperimentsScreen } from './screens/ExperimentsScreen';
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

export default function App() {
  return (
    <I18nProvider>
      <Navigator />
    </I18nProvider>
  );
}
