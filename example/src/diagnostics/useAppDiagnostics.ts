import { useEffect } from 'react';
import { APP_VERSION } from '../appInfo';
import { diag, safeDeviceInfo } from '.';
import { JsWatchdog } from './watchdog';

/**
 * Logs app start + device info once, and JS thread stalls > 2 s for as long
 * as the app runs (MT-6). The watchdog costs one 250 ms timer.
 */
export function useAppDiagnostics() {
  useEffect(() => {
    const info = safeDeviceInfo();
    diag.log('app-start', { version: APP_VERSION });
    if (info) diag.log('device', { ...info });
    const dog = new JsWatchdog();
    const id = setInterval(() => {
      const stall = dog.tick(Date.now());
      if (stall !== null) diag.log('js-stall', { ms: stall });
    }, dog.intervalMs);
    return () => clearInterval(id);
  }, []);
}
