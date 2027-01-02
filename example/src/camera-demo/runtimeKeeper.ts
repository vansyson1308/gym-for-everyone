/**
 * R32: the camera's worklet runtimes live as long as the app process.
 *
 * react-native-worklets 0.9.3 keys its per-runtime caches and its
 * "is this runtime alive" registry on the `jsi::Runtime*` address
 * (`RetainingSerializable::secondaryRuntime_`, `WorkletRuntimeRegistry`).
 * When a worklet runtime is destroyed and a new one is allocated at the same
 * address, a cached value of the dead runtime is handed to the new one:
 * SIGSEGV in `SerializableObject::toJSValue` on the camera thread
 * (upstream software-mansion/react-native-reanimated#10910, fixed only from
 * worklets 0.13.3, PR #11073 / #11844).
 *
 * VisionCamera's `useFrameOutput()` and `useAsyncRunner()` create a new frame
 * output (with its own thread and worklet runtime) and a new async-runner
 * runtime on every mount, and the old ones are destroyed whenever Hermes
 * collects them. Every camera screen opened after the first, and every
 * segment of the device-lab loop, is one more chance of address reuse.
 *
 * So the camera asks this keeper instead: one frame output and its runtime
 * per set of options, one async runner, created on first use and never
 * released. No worklet runtime is ever destroyed, so no address is reused.
 * Pure TypeScript (the native factories are injected), tested on Node.
 */

/** What the keeper needs from VisionCamera (injected, so tests run on Node). */
export type RuntimeFactories<Options, Output, Runtime, Runner> = {
  createFrameOutput(options: Options): Output;
  /** Creates the worklet runtime on the output's own thread. */
  createRuntime(output: Output): Runtime;
  /** Creates an async runner (its own thread and worklet runtime). */
  createAsyncRunner(): Runner;
};

export type KeptFrameOutput<Output, Runtime> = {
  output: Output;
  runtime: Runtime;
};

export type RuntimeKeeper<Options, Output, Runtime, Runner> = {
  /** The frame output for these options, and the runtime on its thread. */
  frameOutput(options: Options): KeptFrameOutput<Output, Runtime>;
  asyncRunner(): Runner;
  /** Worklet runtimes created so far (frame outputs + async runner). */
  runtimesCreated(): number;
};

/** Options are plain data: same JSON, same output. */
const keyOf = (options: unknown): string => JSON.stringify(options);

export function makeRuntimeKeeper<Options, Output, Runtime, Runner>(
  factories: RuntimeFactories<Options, Output, Runtime, Runner>
): RuntimeKeeper<Options, Output, Runtime, Runner> {
  const outputs = new Map<string, KeptFrameOutput<Output, Runtime>>();
  let runner: { value: Runner } | null = null;
  let created = 0;
  return {
    frameOutput(options) {
      const key = keyOf(options);
      let kept = outputs.get(key);
      if (!kept) {
        const output = factories.createFrameOutput(options);
        const runtime = factories.createRuntime(output);
        created += 1;
        kept = { output, runtime };
        outputs.set(key, kept);
      }
      return kept;
    },
    asyncRunner() {
      if (!runner) {
        runner = { value: factories.createAsyncRunner() };
        created += 1;
      }
      return runner.value;
    },
    runtimesCreated: () => created,
  };
}

/** The part of VisionCamera's RuntimeThread the camera view uses. */
export type FrameCallbackTarget<Output, Callback> = {
  setOnFrameCallback(output: Output, callback: Callback | undefined): void;
};

/**
 * Installs `onFrame` on the kept output and returns the cleanup: the
 * callback is removed before the view goes away, so the camera thread never
 * runs the closure of an unmounted view (its synchronizables, its props).
 */
export function attachOnFrame<Output, Callback>(
  runtime: FrameCallbackTarget<Output, Callback>,
  output: Output,
  onFrame: Callback
): () => void {
  installed.set(output, onFrame);
  runtime.setOnFrameCallback(output, onFrame);
  return () => {
    // Another mount may have installed its own callback since: leave it.
    if (installed.get(output) !== onFrame) return;
    installed.delete(output);
    runtime.setOnFrameCallback(output, undefined);
  };
}

/** The callback each kept output runs now (who may remove it). */
const installed = new Map<unknown, unknown>();
