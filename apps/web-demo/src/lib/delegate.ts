/**
 * GPU or CPU for the pose model (R13 MS-11 e): measure a few frames on
 * each and keep the faster, but never a software GPU (SwiftShader, llvmpipe:
 * a CPU pretending to be a GPU, slower and heavier than the CPU path).
 */
export type DelegateName = 'GPU' | 'CPU';

export type DelegateBench = {
  /** WebGL renderer string, or null when WebGL is unavailable. */
  renderer: string | null;
  /** Median ms per frame, or null when that delegate failed to start. */
  gpuMs: number | null;
  cpuMs: number | null;
};

export type DelegateChoice = {
  delegate: DelegateName;
  reason: 'software-gpu' | 'no-gpu' | 'faster' | 'gpu-failed' | 'cpu-failed';
};

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

export function isSoftwareRenderer(renderer: string | null): boolean {
  return renderer !== null && SOFTWARE.test(renderer);
}

/** GPU wins ties up to 10 %: it leaves the CPU free for the page. */
export function chooseDelegate(b: DelegateBench): DelegateChoice {
  if (b.renderer === null) return { delegate: 'CPU', reason: 'no-gpu' };
  if (isSoftwareRenderer(b.renderer))
    return { delegate: 'CPU', reason: 'software-gpu' };
  if (b.gpuMs === null) return { delegate: 'CPU', reason: 'gpu-failed' };
  if (b.cpuMs === null) return { delegate: 'GPU', reason: 'cpu-failed' };
  return {
    delegate: b.gpuMs <= b.cpuMs * 1.1 ? 'GPU' : 'CPU',
    reason: 'faster',
  };
}

/**
 * The delegate without a benchmark (scoring a video file, where no live
 * frame is there yet to time): the GPU unless there is none or it is a
 * software one.
 */
export function delegateWithoutBench(renderer: string | null): DelegateName {
  return renderer === null || isSoftwareRenderer(renderer) ? 'CPU' : 'GPU';
}

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** The WebGL renderer string (unmasked when the browser allows it). */
export function webglRenderer(): string | null {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ??
      c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext
      ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return typeof r === 'string' ? r : null;
  } catch {
    return null;
  }
}
