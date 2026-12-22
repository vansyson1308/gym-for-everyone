/**
 * Where to put the phone (DESIGN §6.8 step 2): the floor seen from above
 * (the phone, what it sees, how far, which way to stand), next to what the
 * phone should show then, and one sentence. No photo of a person.
 */
import type { ExerciseDef } from '@gfe/core';
import { fillSlots } from '@gfe/session';
import { useI18n, type MessageKey } from '../lib/i18n';
import { POSE_ASPECT, poseBox, startPose } from '../lib/poses';
import { postureFor } from '../lib/stage';
import { AvatarCanvas } from './AvatarCanvas';

const metres = (m: number, locale: 'vi' | 'en') =>
  locale === 'vi' ? String(m).replace('.', ',') : String(m);

export function setupSentence(
  def: ExerciseDef,
  t: (k: MessageKey) => string,
  locale: 'vi' | 'en'
): string {
  const c = def.camera;
  return fillSlots(t('setup.sentence'), {
    orient: t(`setup.orient.${c.orientation}` as MessageKey),
    height: t(`setup.height.${c.phoneHeight}` as MessageKey),
    dist: metres(c.distanceM, locale),
    view: t(
      `setup.view.${c.view === 'front' ? 'front' : 'side'}` as MessageKey
    ),
  });
}

/** Seen from above, facing right (+x), about (0, 0), in plan units. */
function PersonFromAbove({ lying }: { lying: boolean }) {
  return lying ? (
    <g className="planBody">
      <rect x="-15" y="-4" width="22" height="8" rx="4" />
      <circle cx="12" cy="0" r="4" />
    </g>
  ) : (
    <g className="planBody">
      <rect x="0" y="-5.5" width="7" height="4" rx="2" />
      <rect x="0" y="1.5" width="7" height="4" rx="2" />
      <ellipse cx="0" cy="0" rx="3.6" ry="8.5" />
      <circle cx="0" cy="0" r="4" />
      <path d="M3.4 -1.8 L6.4 0 L3.4 1.8 Z" />
    </g>
  );
}

export function SetupGuide({ def, id }: { def: ExerciseDef; id: string }) {
  const { t, locale } = useI18n();
  const landscape = def.camera.orientation === 'landscape';
  const front = def.camera.view === 'front';
  const lying = postureFor(id) === 'lying';
  const pose = startPose(id);
  return (
    <figure className="setup" data-testid="setup-guide">
      <div className="setupScene">
        <svg
          viewBox="0 0 60 64"
          className="setupPlan"
          role="img"
          aria-label={t('setup.plan')}
        >
          {/* What the phone sees, from its place at the bottom upwards. */}
          <path d="M30 56 L8 4 H52 Z" className="planView" />
          <line x1="30" y1="51" x2="30" y2="27" className="dist" />
          <path d="M28 28.5 L30 24.5 L32 28.5 Z" className="distHead" />
          <text x="32.5" y="43" className="distText">
            ≈ {metres(def.camera.distanceM, locale)} m
          </text>
          {/* Front: facing the phone. Side: the phone sees one side. */}
          <g transform={`translate(30 14) rotate(${front ? 90 : 0})`}>
            <PersonFromAbove lying={lying} />
          </g>
          <rect
            x={landscape ? 23.5 : 26}
            y="55"
            width={landscape ? 13 : 8}
            height="3"
            rx="1"
            className="phone"
          />
        </svg>
        <div className={`setupPhone ${landscape ? 'landscape' : ''}`}>
          <AvatarCanvas
            landmarks={pose}
            aspect={POSE_ASPECT}
            fit="contain"
            box={poseBox(pose)}
            smooth={false}
            className="setupAvatar"
            minVis={0.25}
            label={def.name[locale]}
          />
        </div>
        <span className="setupCap">{t('setup.plan')}</span>
        <span className="setupCap">{t('setup.sees')}</span>
      </div>
      <figcaption data-testid="setup-sentence">
        {setupSentence(def, t, locale)}
      </figcaption>
    </figure>
  );
}
