/**
 * The Android app's way out for a file (docs/adr/0037-android-package.md): a
 * WebView has no Web Share and ignores blob downloads, so the app's own
 * native plugin (apps/android-shell, FilesPlugin.java) opens Android's share
 * sheet or "save" screen. Only the person's choice there sends the file on.
 */
import { IN_ANDROID_APP } from '../shell';

export type NativeOutcome = 'shared' | 'downloaded' | 'cancelled';

type Bridge = {
  nativePromise(
    plugin: string,
    method: string,
    options: Record<string, unknown>
  ): Promise<{ outcome: NativeOutcome }>;
};

async function base64(file: File): Promise<string> {
  const url = await new Promise<string>((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => ko(r.error ?? new Error('file not read'));
    r.readAsDataURL(file);
  });
  return url.slice(url.indexOf(',') + 1);
}

/** Share or save through Android. Rejects when Android could not. */
export async function androidFile(
  method: 'share' | 'save',
  file: File,
  text = ''
): Promise<NativeOutcome> {
  const bridge = (globalThis as { Capacitor?: Bridge }).Capacitor;
  if (!IN_ANDROID_APP || !bridge) throw new Error('not in the Android app');
  const r = await bridge.nativePromise('GfeFiles', method, {
    name: file.name,
    type: file.type,
    text,
    base64: await base64(file),
  });
  return r.outcome;
}
