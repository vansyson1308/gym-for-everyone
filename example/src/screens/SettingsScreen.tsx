import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { gfeDevice } from 'react-native-nitro-pose-exercises';
import { APP_VERSION } from '../appInfo';
import { Button } from '../components/Button';
import { Screen } from '../components/Screen';
import { LOCALES, useI18n } from '../i18n';
import { colors, radius, spacing } from '../theme';

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const { t, locale, setLocale } = useI18n();
  const [shareFailed, setShareFailed] = useState(false);
  // Only ever runs from the user's tap (MT-6): the system share sheet opens
  // and the user picks where the log goes.
  const shareLog = () => {
    let ok = false;
    try {
      ok = gfeDevice.shareLog(t('settings.shareLogSubject'));
    } catch {}
    setShareFailed(!ok);
  };
  return (
    <Screen title={t('settings.title')} onBack={onBack}>
      <Text style={styles.section}>{t('settings.language')}</Text>
      {LOCALES.map((code) => (
        <Button
          key={code}
          variant={code === locale ? 'primary' : 'secondary'}
          label={t(code === 'vi' ? 'language.vi' : 'language.en')}
          onPress={() => setLocale(code)}
        />
      ))}
      <Text style={styles.note}>{t('settings.languageNote')}</Text>

      <Text style={styles.section}>{t('settings.diagnostics')}</Text>
      <Text style={styles.note}>{t('settings.diagnosticsBody')}</Text>
      <Button
        variant="secondary"
        label={t('settings.shareLog')}
        onPress={shareLog}
      />
      {shareFailed && (
        <Text style={styles.note}>{t('settings.shareLogFailed')}</Text>
      )}

      <Text style={styles.section}>{t('settings.about')}</Text>
      <View style={styles.card}>
        <Text style={styles.body}>{t('settings.aboutBody')}</Text>
        <Text style={styles.note}>
          {t('home.version', { version: APP_VERSION })}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
    marginTop: spacing.md,
  },
  note: { color: colors.textMuted, fontSize: 13 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  body: { color: colors.text, fontSize: 15, lineHeight: 22 },
});
