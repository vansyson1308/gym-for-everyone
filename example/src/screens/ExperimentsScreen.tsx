import { StyleSheet, Text } from 'react-native';
import { Button } from '../components/Button';
import { Screen } from '../components/Screen';
import { useI18n } from '../i18n';
import type { Navigate } from '../navigation';
import { colors } from '../theme';

export function ExperimentsScreen({
  navigate,
  onBack,
}: {
  navigate: Navigate;
  onBack: () => void;
}) {
  const { t } = useI18n();
  return (
    <Screen title={t('experiments.title')} onBack={onBack}>
      <Text style={styles.notice}>{t('experiments.notice')}</Text>
      <Button
        variant="secondary"
        label={t('experiments.cameraDemo')}
        hint={t('experiments.cameraDemoBody')}
        onPress={() => navigate('cameraDemo')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  notice: { color: colors.warning, fontSize: 14, lineHeight: 20 },
});
