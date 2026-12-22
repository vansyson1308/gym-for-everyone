/** How long going down, stopping and coming up took, each with its name. */
import { seconds, useI18n } from '../lib/i18n';

export function Tempo({
  tempo,
}: {
  tempo: { downMs: number; holdMs: number; upMs: number };
}) {
  const { t, locale } = useI18n();
  return (
    <>
      {t('tempo.down')} {seconds(tempo.downMs, locale)} · {t('tempo.hold')}{' '}
      {seconds(tempo.holdMs, locale)} · {t('tempo.up')}{' '}
      {seconds(tempo.upMs, locale)} {t('unit.s')}
    </>
  );
}
