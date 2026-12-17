/** The precheck items (docs/DESIGN.md §4): label, state icon, how to fix. */
import type { PrecheckItem } from '@gfe/session';
import { useI18n } from '../lib/i18n';
import { StatusIcon } from './StatusIcon';

export function PrecheckList({ items }: { items: PrecheckItem[] }) {
  const { t } = useI18n();
  return (
    <section className="precheck" data-testid="precheck">
      <h3>{t('precheck')}</h3>
      <ul>
        {items.map((i) => (
          <li
            key={i.id}
            className={i.ok === false ? 'attention' : i.ok ? 'ok' : 'muted'}
          >
            <StatusIcon
              tone={i.ok === false ? 'attention' : i.ok ? 'ok' : 'muted'}
              size={26}
            />
            <div>
              <div className="pcLabel">{i.label}</div>
              {i.ok === false && i.fix && <div className="pcFix">{i.fix}</div>}
            </div>
          </li>
        ))}
      </ul>
      <p className="note">{t('precheck.note')}</p>
    </section>
  );
}
