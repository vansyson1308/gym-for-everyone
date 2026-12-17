/** The landing page: what this is, and three ways to start. */
import { POSE_ASPECT, poseBox, startPose } from '../lib/poses';
import { useI18n } from '../lib/i18n';
import { AvatarCanvas } from '../components/AvatarCanvas';

export function Home() {
  const { t } = useI18n();
  const base = import.meta.env.BASE_URL;
  const cards: Array<{ href: string; title: string; sub: string; id: string }> =
    [
      {
        href: '#/train',
        title: t('home.train'),
        sub: t('home.train.sub'),
        id: 'home-train',
      },
      {
        href: '#/train?src=replay:squat-clean&exercise=squat&reps=5',
        title: t('home.replay'),
        sub: t('home.replay.sub'),
        id: 'home-replay',
      },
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
