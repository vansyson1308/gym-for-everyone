import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { attachOnFrame, makeRuntimeKeeper } from '../runtimeKeeper';

/**
 * R32 (Device run 53187505949): SIGSEGV in worklets
 * `SerializableObject::toJSValue` on the camera thread at a segment change.
 * worklets 0.9.3 keys its caches on the runtime's address, so a runtime
 * created where a destroyed one was gets the dead one's values
 * (react-native-reanimated#10910). The camera must never destroy a runtime.
 */
type Output = { id: number; thread: string };
type Callback = (frame: string) => void;

function fakeCamera() {
  const log: string[] = [];
  let outputs = 0;
  let runners = 0;
  const runtimeOf = (output: Output) => ({
    current: undefined as Callback | undefined,
    setOnFrameCallback(o: Output, cb: Callback | undefined) {
      log.push(`set ${o.id} ${cb ? 'callback' : 'none'}`);
      this.current = cb;
    },
    output,
  });
  const keeper = makeRuntimeKeeper({
    createFrameOutput: (options: { w: number; fmt: string }) => {
      outputs += 1;
      return { id: outputs, thread: `frame-${options.w}` } as Output;
    },
    createRuntime: (output: Output) => runtimeOf(output),
    createAsyncRunner: () => {
      runners += 1;
      return { id: runners };
    },
  });
  return { keeper, log, counts: () => ({ outputs, runners }) };
}

describe('camera worklet runtimes live for the whole process (R32)', () => {
  it('twenty mounts create one frame output, one runtime, one runner', () => {
    const { keeper, counts } = fakeCamera();
    const first = keeper.frameOutput({ w: 640, fmt: 'yuv' });
    const runner = keeper.asyncRunner();
    for (let mount = 0; mount < 20; mount++) {
      const kept = keeper.frameOutput({ w: 640, fmt: 'yuv' });
      expect(kept.output).toBe(first.output);
      expect(kept.runtime).toBe(first.runtime);
      expect(keeper.asyncRunner()).toBe(runner);
    }
    expect(counts()).toEqual({ outputs: 1, runners: 1 });
    expect(keeper.runtimesCreated()).toBe(2);
  });

  it('other options get their own output, kept as well', () => {
    const { keeper, counts } = fakeCamera();
    const a = keeper.frameOutput({ w: 640, fmt: 'yuv' });
    const b = keeper.frameOutput({ w: 1280, fmt: 'yuv' });
    expect(b.output).not.toBe(a.output);
    expect(keeper.frameOutput({ w: 1280, fmt: 'yuv' }).output).toBe(b.output);
    expect(counts().outputs).toBe(2);
    expect(keeper.runtimesCreated()).toBe(2);
  });

  it('unmount removes the callback before the next mount installs its own', () => {
    const { keeper, log } = fakeCamera();
    const { output, runtime } = keeper.frameOutput({ w: 640, fmt: 'yuv' });
    const mountA: Callback = () => {};
    const mountB: Callback = () => {};
    const detachA = attachOnFrame(runtime, output, mountA);
    expect(runtime.current).toBe(mountA);
    detachA();
    // Between two mounts the camera thread runs no closure at all.
    expect(runtime.current).toBeUndefined();
    const detachB = attachOnFrame(runtime, output, mountB);
    expect(runtime.current).toBe(mountB);
    detachB();
    expect(log).toEqual([
      'set 1 callback',
      'set 1 none',
      'set 1 callback',
      'set 1 none',
    ]);
  });

  it("a late cleanup does not remove the next mount's callback", () => {
    const { keeper } = fakeCamera();
    const { output, runtime } = keeper.frameOutput({ w: 640, fmt: 'yuv' });
    const mountA: Callback = () => {};
    const mountB: Callback = () => {};
    const detachA = attachOnFrame(runtime, output, mountA);
    const detachB = attachOnFrame(runtime, output, mountB);
    detachA();
    expect(runtime.current).toBe(mountB);
    detachB();
    expect(runtime.current).toBeUndefined();
  });
});

describe('SkeletonCameraView uses the kept runtimes (R32)', () => {
  const src = readFileSync(
    path.join(__dirname, '..', 'SkeletonCameraView.tsx'),
    'utf8'
  );
  // Comments may name the hooks; only code counts.
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  it('creates no frame output or async runner per mount', () => {
    expect(code).not.toMatch(/\buseFrameOutput\s*\(/);
    expect(code).not.toMatch(/\buseAsyncRunner\s*\(/);
    expect(code).not.toMatch(/createFrameOutput|createAsyncRunner/);
    expect(code).toMatch(/cameraRuntimes\.asyncRunner\(\)/);
    expect(code).toMatch(/cameraRuntimes\.frameOutput\(FRAME_OUTPUT_OPTIONS\)/);
  });

  it('builds the frame closure once per mount, not per render', () => {
    expect(code).toMatch(
      /const onFrame = useMemo\(\s*\(\) => \(frame: Frame\) => \{\s*'worklet';/
    );
    expect(code).toMatch(/\[sync, asyncRunner, worker\]\s*\);/);
    expect(code).toMatch(
      /useEffect\(\s*\(\) => attachOnFrame\(frameRuntime, frameOutput, onFrame\),\s*\[frameRuntime, frameOutput, onFrame\]\s*\);/
    );
  });

  it('passes the kept output to the Camera', () => {
    expect(code).toMatch(/outputs=\{\[frameOutput\]\}/);
  });
});
