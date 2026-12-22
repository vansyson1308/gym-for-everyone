/**
 * "Động tác mẫu" (R21, ADR-0032): the reference movement drawn from a
 * chosen side, with a floor that never moves. The figure is built by
 * geometry and has not been reviewed by a coach yet; its badge says so.
 */
import { useMemo } from 'react';
import {
  defaultStance,
  FRAME_SCALE,
  project,
  solveAt,
  type ReferenceMovement,
  type Stance,
} from '@gfe/core';
import { useI18n } from '../lib/i18n';
import { musclePaint } from '../lib/muscles';
import { AvatarCanvas, type Box } from './AvatarCanvas';

/** Camera angles offered: from the side, half-way, the front and behind. */
export const VIEWS = [
  { id: 'side', yaw: 90 },
  { id: 'half', yaw: 45 },
  { id: 'front', yaw: 0 },
  { id: 'back', yaw: 180 },
] as const;
export type ViewId = (typeof VIEWS)[number]['id'];

/** The floor in `project()`'s square frame, and what is shown around it. */
const FLOOR = 0.95;
const TOP = FLOOR - FRAME_SCALE - 0.07;
const BELOW = 0.05;

/** A fixed camera: the same crop for every moment and every side. */
function cameraBox(w: number, h: number): Box {
  const y0 = TOP;
  const y1 = FLOOR + BELOW;
  const half = (((y1 - y0) / 2) * w) / h;
  return { x0: 0.5 - half, x1: 0.5 + half, y0, y1 };
}
const FLOOR_PCT = (100 * (FLOOR - TOP)) / (FLOOR + BELOW - TOP);

export function ReferenceFigure({
  movement,
  t,
  view = 'side',
  stance,
  muscles = false,
  className = '',
}: {
  movement: ReferenceMovement;
  /** Time in the repetition, ms. */
  t: number;
  view?: ViewId;
  stance?: Stance;
  muscles?: boolean;
  className?: string;
}) {
  const { t: tr } = useI18n();
  const yaw = VIEWS.find((v) => v.id === view)!.yaw;
  const st = stance ?? defaultStance(movement);
  const { width, toeOutDeg } = st;
  const lm = useMemo(
    () => project(solveAt(movement, t, { width, toeOutDeg }), yaw),
    [movement, t, width, toeOutDeg, yaw]
  );
  const paint = useMemo(
    () => (muscles ? musclePaint(movement.exerciseId) : null),
    [muscles, movement.exerciseId]
  );
  return (
    <div className={`refStage ${className}`} data-testid="reference">
      <div className="refFloor" style={{ top: `${FLOOR_PCT}%` }} aria-hidden />
      <AvatarCanvas
        landmarks={lm}
        aspect={1}
        fit="contain"
        boxFor={cameraBox}
        smooth={false}
        muscles={paint}
        className="refCanvas"
        label={`${tr('role.reference')}: ${tr(`view.${view}`)}`}
      />
      <span className="stageTitle" data-testid="avatar-role">
        {tr('role.reference')}
      </span>
    </div>
  );
}
