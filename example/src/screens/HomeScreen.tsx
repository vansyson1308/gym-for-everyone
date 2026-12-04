import { StyleSheet, Text, View } from 'react-native';
import { APP_VERSION } from '../appInfo';
import { Button } from '../components/Button';
import { Logo } from '../components/Logo';
import { Screen } from '../components/Screen';
import { useI18n } from '../i18n';
import type { Navigate } from '../navigation';
import { colors, radius, spacing } from '../theme';

export function HomeScreen({ navigate }: { navigate: Navigate }) {
  const { t } = useI18n();
  return (
    <Screen>
      <View style={styles.hero}>
        <Logo size={88} />
        <Text style={styles.appName}>{t('app.name')}</Text>
        <Text style={styles.tagline}>{t('app.tagline')}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('home.todayTitle')}</Text>
        <Text style={styles.cardBody}>{t('home.todayBody')}</Text>
        <Button
          label={t('home.startWorkout')}
          badge={t('common.comingSoon')}
          disabled
        />
      </View>

      <Button
        variant="secondary"
        label={t('home.experiments')}
        hint={t('home.experimentsHint')}
        onPress={() => navigate('experiments')}
      />
      <Button
        variant="secondary"
        label={t('home.settings')}
        onPress={() => navigate('settings')}
      />

      <Text style={styles.footnote}>{t('home.privacy')}</Text>
      <Text style={styles.footnote}>
        {t('home.version', { version: APP_VERSION })}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: spacing.lg, gap: spacing.sm },
  appName: { color: colors.text, fontSize: 32, fontWeight: '800' },
  tagline: { color: colors.textMuted, fontSize: 16, textAlign: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  cardBody: { color: colors.textMuted, fontSize: 15, lineHeight: 22 },
  footnote: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
});
