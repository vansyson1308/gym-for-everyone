/**
 * The app's one keeper of camera worklet runtimes (R32, see runtimeKeeper.ts
 * for why no runtime may be destroyed while worklets 0.9.3 keys its caches
 * on the runtime's address). Same calls as VisionCamera's useFrameOutput()
 * and useAsyncRunner(), made once per process instead of once per mount.
 */
import {
  VisionCamera,
  type AsyncRunner,
  type CameraFrameOutput,
  type FrameOutputOptions,
  type RuntimeThread,
} from 'react-native-vision-camera';
import { provider } from 'react-native-vision-camera-worklets';
import { makeRuntimeKeeper } from './runtimeKeeper';

export const cameraRuntimes = makeRuntimeKeeper<
  FrameOutputOptions,
  CameraFrameOutput,
  RuntimeThread,
  AsyncRunner
>({
  createFrameOutput: (options) => VisionCamera.createFrameOutput(options),
  createRuntime: (output) => provider.createRuntimeForThread(output.thread),
  createAsyncRunner: () => provider.createAsyncRunner(),
});
