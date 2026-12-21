/**
 * The exercise's pre-start safety line (R17, golden rule 6): shown before
 * the set (choose, setup and precheck screens) whenever the exercise has
 * one, never skipped; the coach also says it at the start.
 */
import { startSafetyLine } from '../lib/content';
import { useI18n } from '../lib/i18n';
import { StatusIcon } from './StatusIcon';

export function StartSafety({ id }: { id: string }) {
  const { t, locale } = useI18n();
  const line = startSafetyLine(id, locale);
  if (!line) return null;
  return (
    <div
      className="message attention small"
      role="note"
      data-testid="start-safety"
    >
      <StatusIcon tone="attention" size={22} />
      <span>
        <strong>{t('exercise.safetyTitle')}</strong> {line}
      </span>
    </div>
  );
}
