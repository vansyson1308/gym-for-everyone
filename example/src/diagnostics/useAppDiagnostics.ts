import { useEffect } from 'react';
import { AppState } from 'react-native';
import { APP_VERSION } from '../appInfo';
import { diag, safeDeviceInfo } from '.';
import { JsWatchdog } from './watchdog';

/**
 * Logs app start + device info once, and JS thread stalls > 2 s for as long
 * as the app is in front (MT-6). The watchdog costs one 250 ms timer.
 */
export function useAppDiagnostics() {
  useEffect(() => {
    const info = safeDeviceInfo();
    diag.log('app-start', { version: APP_VERSION });
    if (info) diag.log('device', { ...info });
    const dog = new JsWatchdog();
    const report = (stall: number | null) => {
      if (stall !== null) diag.log('js-stall', { ms: stall });
    };
    const id = setInterval(() => report(dog.tick(Date.now())), dog.intervalMs);
    const sub = AppState.addEventListener('change', (state) =>
      report(dog.appState(state, Date.now()))
    );
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, []);
}
