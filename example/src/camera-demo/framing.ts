import type { Landmark } from 'react-native-nitro-pose-exercises';
import type { MessageKey } from '../i18n';

export type FramingIssue =
  'noPerson' | 'tooFar' | 'offCenter' | 'wrongAngle' | 'standing' | null;

export interface FramingStatus {
  ready: boolean;
  issue: FramingIssue;
  /** i18n key of the hint to show the user. */
  hint: MessageKey;
}

export interface FramingOptions {
  /** Floor exercises (push-up): wrists must be below shoulders. */
  floorPose?: boolean;
}

export function getFramingStatus(
  landmarks: Landmark[] | null | undefined,
  requiredView: 'side' | 'front',
  options: FramingOptions = {}
): FramingStatus {
  if (!landmarks || landmarks.length < 33) {
    return { ready: false, issue: 'noPerson', hint: 'framing.noPerson' };
  }

  const ls = landmarks[11];
  const rs = landmarks[12];
  const lw = landmarks[15];
  const rw = landmarks[16];

  if (!ls || !rs || ls.visibility < 0.2 || rs.visibility < 0.2) {
    return { ready: false, issue: 'noPerson', hint: 'framing.noPerson' };
  }

  const shoulderDx = Math.abs(ls.x - rs.x);
  const midX = (ls.x + rs.x) / 2;

  if (Math.abs(midX - 0.5) > 0.4) {
    return {
      ready: false,
      issue: 'offCenter',
      hint: midX < 0.5 ? 'framing.moveRight' : 'framing.moveLeft',
    };
  }

  if (requiredView === 'side' && shoulderDx > 0.25) {
    return { ready: false, issue: 'wrongAngle', hint: 'framing.turnSideways' };
  }
  if (requiredView === 'front' && shoulderDx < 0.05) {
    return { ready: false, issue: 'wrongAngle', hint: 'framing.faceCamera' };
  }

  // Shoulders must span at least 12% of the frame for front-facing setups.
  if (requiredView === 'front' && shoulderDx < 0.12) {
    return { ready: false, issue: 'tooFar', hint: 'framing.tooFar' };
  }

  if (options.floorPose && requiredView === 'front' && lw && rw) {
    const wristsVisible = lw.visibility > 0.2 && rw.visibility > 0.2;
    if (wristsVisible) {
      const wristY = (lw.y + rw.y) / 2;
      const shoulderY = (ls.y + rs.y) / 2;
      if (wristY < shoulderY) {
        return {
          ready: false,
          issue: 'standing',
          hint: 'framing.getIntoPushup',
        };
      }
    }
  }

  return { ready: true, issue: null, hint: 'framing.ready' };
}
