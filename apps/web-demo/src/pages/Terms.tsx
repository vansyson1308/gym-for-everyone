import { LegalDocView } from '../components/LegalDocView';
import { useI18n } from '../lib/i18n';
import { TERMS } from '../lib/legal';

/** Terms of use (R30). */
export function Terms() {
  const { locale } = useI18n();
  return <LegalDocView doc={TERMS[locale]} self="terms" testId="terms" />;
}
