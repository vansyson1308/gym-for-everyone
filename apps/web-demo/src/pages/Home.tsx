/**
 * The landing page: what this is, and the ways to start. R14-web MS-17:
 * "Thử ngay 5 squat" (one tap to counting) and, opened from a challenge
 * link (`?c=squat-20x1`), the challenge with its start button.
 */
import { fillSlots } from '@gfe/session';
import { EXERCISES } from '../lib/content';
import { POSE_ASPECT, poseBox, startPose } from '../lib/poses';
import { useI18n } from '../lib/i18n';
import { useHistory } from '../lib/localData';
import {
  challengeHash,
  challengeWhat,
  type Challenge,
} from '../lib/share/link';
import { AvatarCanvas } from '../components/AvatarCanvas';
import { DraftCard } from '../components/HistoryPanel';
import { Disclaimer } from '../components/Disclaimer';

declare global {
  interface Window {
    /** performance.now() of the last "Thử ngay" tap (tests time it). */
    __gfeTap?: number;
  }
}

/** One tap: five squats, one set. Default camera, or an explicit replay. */
export function try5Href(src?: string): string {
  return `#/train?exercise=squat&reps=5&sets=1&quick=1${src ? `&src=${encodeURIComponent(src)}` : ''}`;
}

export function Home({
  challenge = null,
  src,
}: {
  challenge?: Challenge | null;
  /** Frame source for the one-tap workout (`replay:<set>` in tests). */
  src?: string;
}) {
  const { t, locale } = useI18n();
  const base = import.meta.env.BASE_URL;
  const markTap = () => {
    window.__gfeTap = performance.now();
  };
  const cdef = challenge ? EXERCISES[challenge.exercise] : undefined;
  const { workouts, damaged } = useHistory();
  const cards: Array<{ href: string; title: string; sub: string; id: string }> =
    [
      {
        href: '#/learn?exercise=squat',
        title: t('home.lesson'),
        sub: t('home.lesson.sub'),
        id: 'home-lesson',
      },
      {
        href: '#/train',
        title: t('home.train'),
        sub: t('home.train.sub'),
        id: 'home-train',
      },
      ...(workouts.length > 0 || damaged
        ? [
            {
              href: '#/history',
              title: t('home.history'),
              sub: workouts.length
                ? fillSlots(t('home.history.sub'), {
                    n: String(workouts.length),
                  })
                : t('history.damaged.short'),
              id: 'home-history',
            },
          ]
        : []),
      {
        href: '#/preview',
        title: t('home.preview'),
        sub: t('home.preview.sub'),
        id: 'home-preview',
      },
      {
        href: '#/video',
        title: t('home.video'),
        sub: t('home.video.sub'),
        id: 'home-video',
      },
    ];
  return (
    <div className="page home" data-testid="home">
      {challenge && cdef && (
        <section className="challenge" data-testid="challenge">
          <h2>
            {fillSlots(t('challenge.title'), {
              what: challengeWhat(
                challenge,
                cdef.name[locale],
                cdef.mode,
                locale
              ),
            })}
          </h2>
          <p className="note">{t('challenge.sub')}</p>
          <a
            className="button primary big"
            href={challengeHash(challenge, cdef.mode)}
            onClick={markTap}
            data-testid="challenge-start"
          >
            {t('challenge.start')}
          </a>
        </section>
      )}
      <div className="homeActions">
        <a
          className="try5"
          href={try5Href(src)}
          onClick={markTap}
          data-testid="home-try5"
        >
          <strong>{t('home.try5')}</strong>
          <span>{t('home.try5.sub')}</span>
        </a>
        <a
          className="homeCard sampleCard"
          href={try5Href('replay:squat-clean')}
          onClick={markTap}
          data-testid="home-replay"
        >
          <strong>{t('home.replay')}</strong>
          <span>{t('home.replay.sub')}</span>
        </a>
      </div>
      {/* R30: before any start, in one line; the rest on the terms page. */}
      <Disclaimer short />
      <div className="homeHero">
        <AvatarCanvas
          landmarks={startPose('squat')}
          aspect={POSE_ASPECT}
          fit="contain"
          box={poseBox(startPose('squat'))}
          smooth={false}
          className="heroAvatar"
          label="avatar"
        />
        <p className="lead">{t('home.lead')}</p>
      </div>
      <DraftCard />
      <ul className="homeCards">
        {cards.map((c, i) => (
          <li key={c.id}>
            <a
              href={c.href}
              className={`homeCard ${i === 0 ? 'primary' : ''}`}
              data-testid={c.id}
            >
              <strong>{c.title}</strong>
              <span>{c.sub}</span>
            </a>
          </li>
        ))}
      </ul>
      <p>
        <a href={`${base}voice.html`} data-testid="home-voice">
          {t('home.voice')}
        </a>
      </p>
    </div>
  );
}
