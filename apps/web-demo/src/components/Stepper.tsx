/** A number with a minus and a plus button (48 px targets). */
import { useI18n } from '../lib/i18n';

export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  testId,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  testId: string;
}) {
  const { t } = useI18n();
  return (
    <div className="stepper" data-testid={testId}>
      <span className="stepLabel">{label}</span>
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={`${t('train.less')}: ${label}`}
      >
        −
      </button>
      <output className="stepValue">{value}</output>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`${t('train.more')}: ${label}`}
      >
        +
      </button>
    </div>
  );
}
