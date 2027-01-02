/**
 * "Khoe kết quả" (R14-web, MS-16): the result card (portrait or square)
 * and, where the browser can record, a 5-8 s avatar clip. Both are drawn
 * on this device from joint numbers; sharing goes through the system
 * share sheet or a download. Nothing is sent anywhere by this page.
 */
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { cardPng, type CardSize } from '../lib/share/card';
import { clipSupported, recordClip } from '../lib/share/clip';
import type { ShareInput } from '../lib/share/reel';
import {
  fileName,
  saveFile,
  shareOrDownload,
  type ShareOutcome,
} from '../lib/share/share';

declare global {
  interface Window {
    /** What the share panel made (tests read it). */
    __gfeShare?: {
      card?: { size: CardSize; bytes: number };
      clip?: { type: string; bytes: number; ms: number } | null;
      outcome?: string;
    };
  }
}

export function SharePanel({ input }: { input: ShareInput }) {
  const { t, locale } = useI18n();
  const [size, setSize] = useState<CardSize>('portrait');
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null);
  const [clip, setClip] = useState<{
    blob: Blob;
    url: string;
    type: string;
  } | null>(null);
  const [making, setMaking] = useState(false);
  const [failed, setFailed] = useState(false);
  const canClip = useMemo(() => clipSupported(), []);
  const exercise = input.reel.exercise;

  useEffect(() => {
    let url: string | null = null;
    let live = true;
    void cardPng(input, size, locale)
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setCard({ blob, url });
        window.__gfeShare = {
          ...window.__gfeShare,
          card: { size, bytes: blob.size },
        };
      })
      .catch((e: unknown) => {
        console.error('result card', e);
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [input, size, locale]);

  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url);
    },
    [clip]
  );

  const shareText = input.stats.challenge ?? input.stats.name;
  const cardFile = () =>
    new File([card!.blob], fileName(exercise, size, 'png'), {
      type: 'image/png',
    });
  const clipFile = () =>
    new File(
      [clip!.blob],
      fileName(exercise, 'clip', clip!.type.includes('mp4') ? 'mp4' : 'webm'),
      { type: clip!.type.split(';')[0] }
    );
  const report = (outcome: ShareOutcome) => {
    setFailed(outcome === 'failed');
    window.__gfeShare = { ...window.__gfeShare, outcome };
  };

  return (
    <section className="share" data-testid="share-panel">
      <h3>{t('share.title')}</h3>
      <p className="note">{t('share.private')}</p>
      <div className="row" role="group" aria-label={t('share.card')}>
        {(['portrait', 'square'] as const).map((s) => (
          <button
            key={s}
            type="button"
            className={s === size ? 'active' : ''}
            aria-pressed={s === size}
            onClick={() => setSize(s)}
            data-testid={`card-${s}`}
          >
            {t(s === 'portrait' ? 'share.portrait' : 'share.square')}
          </button>
        ))}
      </div>
      {card && (
        <img
          className={`shareCard ${size}`}
          src={card.url}
          alt={t('share.card')}
          data-testid="card-img"
        />
      )}
      <div className="row">
        <button
          type="button"
          className="primary"
          disabled={!card}
          onClick={() =>
            void shareOrDownload(cardFile(), shareText).then(report)
          }
          data-testid="card-share"
        >
          {t('share.share')}
        </button>
        <button
          type="button"
          disabled={!card}
          onClick={() => void saveFile(cardFile()).then(report)}
          data-testid="card-download"
        >
          {t('share.download')}
        </button>
      </div>
      {failed && (
        <p className="attentionText" role="status" data-testid="share-failed">
          {t('share.failed')}
        </p>
      )}
      <h4>{t('share.clip')}</h4>
      {!canClip ? (
        <p className="note" data-testid="clip-unsupported">
          {t('share.clip.unsupported')}
        </p>
      ) : clip ? (
        <>
          <video
            className="shareClip"
            src={clip.url}
            controls
            muted
            playsInline
            loop
            data-testid="clip-video"
          />
          <div className="row">
            <button
              type="button"
              className="primary"
              onClick={() =>
                void shareOrDownload(clipFile(), shareText).then(report)
              }
              data-testid="clip-share"
            >
              {t('share.share')}
            </button>
            <button
              type="button"
              onClick={() => void saveFile(clipFile()).then(report)}
              data-testid="clip-download"
            >
              {t('share.download')}
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          disabled={making}
          onClick={() => {
            setMaking(true);
            void recordClip(input, locale, input.stats.name)
              .then((r) => {
                window.__gfeShare = {
                  ...window.__gfeShare,
                  clip: r
                    ? { type: r.type, bytes: r.blob.size, ms: r.ms }
                    : null,
                };
                if (r)
                  setClip({
                    blob: r.blob,
                    url: URL.createObjectURL(r.blob),
                    type: r.type,
                  });
              })
              .finally(() => setMaking(false));
          }}
          data-testid="clip-make"
        >
          {making ? t('share.making') : t('share.clip.make')}
        </button>
      )}
    </section>
  );
}
