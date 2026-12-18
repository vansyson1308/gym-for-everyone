/**
 * Where to put the phone (DESIGN §6.8 step 2): the avatar in the exercise's
 * start pose as the camera should see it, a flat phone drawn at the right
 * height and distance, and one sentence. No photo of a person.
 */
import type { ExerciseDef } from '@gfe/core';
import { fillSlots } from '@gfe/session';
import { useI18n, type MessageKey } from '../lib/i18n';
import { floorBox, POSE_ASPECT, startPose } from '../lib/poses';
import { postureFor } from '../lib/stage';
import { AvatarCanvas } from './AvatarCanvas';

export function setupSentence(
  def: ExerciseDef,
  t: (k: MessageKey) => string,
  locale: 'vi' | 'en'
): string {
  const c = def.camera;
  const dist =
    locale === 'vi'
      ? String(c.distanceM).replace('.', ',')
      : String(c.distanceM);
  return fillSlots(t('setup.sentence'), {
    orient: t(`setup.orient.${c.orientation}` as MessageKey),
    height: t(`setup.height.${c.phoneHeight}` as MessageKey),
    dist,
    view: t(
      `setup.view.${c.view === 'front' ? 'front' : 'side'}` as MessageKey
    ),
  });
}

export function SetupGuide({ def, id }: { def: ExerciseDef; id: string }) {
  const { t, locale } = useI18n();
  const floor = def.camera.phoneHeight === 'floor';
  const landscape = def.camera.orientation === 'landscape';
  // Phone drawing in the scene's own units (0–100 wide, 0–60 high).
  const pw = landscape ? 9 : 5;
  const ph = landscape ? 5 : 9;
  const py = floor ? 56 - ph : 34 - ph / 2;
  // The avatar stands or lies on the same floor line as the phone (one
  // scene: 100 × 60 units, floor at 56).
  const lying = postureFor(id) === 'lying';
  const cx = lying ? 0.74 : 0.8;
  const size = lying ? 0.42 : 0.72;
  const arrowEnd = lying ? (cx - size / 2) * 100 - 4 : 66;
  const pose = startPose(id);
  return (
    <figure className="setup" data-testid="setup-guide">
      <div className="setupScene">
        <AvatarCanvas
          landmarks={pose}
          aspect={POSE_ASPECT}
          fit="contain"
          boxFor={(w, h) => floorBox(pose, w, h, { floor: 56 / 60, cx, size })}
          smooth={false}
          className="setupAvatar"
          minVis={0.25}
          label={def.name[locale]}
        />
        <svg viewBox="0 0 100 60" className="setupLines" aria-hidden>
          <line x1="2" y1="56" x2="98" y2="56" className="floorLine" />
          <rect
            x={4}
            y={py}
            width={pw}
            height={ph}
            rx="1.2"
            className="phone"
          />
          {!floor && (
            <line
              x1={4 + pw / 2}
              y1={py + ph}
              x2={4 + pw / 2}
              y2="56"
              className="stand"
            />
          )}
          <line
            x1={6 + pw}
            y1="50"
            x2={arrowEnd}
            y2="50"
            className="dist"
            markerEnd="url(#a)"
          />
          <defs>
            <marker
              id="a"
              viewBox="0 0 6 6"
              refX="5"
              refY="3"
              markerWidth="5"
              markerHeight="5"
              orient="auto"
            >
              <path d="M0 0 L6 3 L0 6 Z" className="distHead" />
            </marker>
          </defs>
          <text x={(6 + pw + arrowEnd) / 2 - 8} y="47" className="distText">
            ≈{' '}
            {String(def.camera.distanceM).replace(
              '.',
              locale === 'vi' ? ',' : '.'
            )}{' '}
            m
          </text>
        </svg>
      </div>
      <figcaption data-testid="setup-sentence">
        {setupSentence(def, t, locale)}
      </figcaption>
    </figure>
  );
}
