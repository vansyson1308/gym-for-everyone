/**
 * Hands a card or clip to the system share sheet (Web Share API with a
 * file), or downloads it. Nothing is uploaded by this page: the share
 * sheet is the person's own choice of app (MS-16 c). In the Android app both
 * go through Android's own screens (androidFiles.ts).
 */
import { IN_ANDROID_APP } from '../shell';
import { androidFile } from './androidFiles';

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled' | 'failed';

export function canShareFile(file: File): boolean {
  const n = typeof navigator === 'undefined' ? null : navigator;
  return !!n?.canShare && !!n.share && n.canShare({ files: [file] });
}

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Android's answer; `failed` when it could not, for the page to say so. */
async function viaAndroid(
  method: 'share' | 'save',
  file: File,
  text?: string
): Promise<ShareOutcome> {
  try {
    return await androidFile(method, file, text);
  } catch (e) {
    console.error(`${method} ${file.name}`, e);
    return 'failed';
  }
}

export async function saveFile(file: File): Promise<ShareOutcome> {
  if (IN_ANDROID_APP) return viaAndroid('save', file);
  download(file);
  return 'downloaded';
}

export async function shareOrDownload(
  file: File,
  text: string
): Promise<ShareOutcome> {
  if (IN_ANDROID_APP) return viaAndroid('share', file, text);
  if (canShareFile(file)) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError')
        return 'cancelled';
      // Share sheet failed (permission, size): fall back to a download.
    }
  }
  download(file);
  return 'downloaded';
}

export function fileName(exercise: string, kind: string, ext: string) {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `gfe-${exercise}-${kind}-${ymd}.${ext}`;
}
