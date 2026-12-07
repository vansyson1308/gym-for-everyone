import { StyleSheet, Text } from 'react-native';
import { Button } from '../components/Button';
import { Screen } from '../components/Screen';
import { useI18n } from '../i18n';
import { nextDetector, usableDetector } from '../detectors';
import { buildDetectors } from '../buildDetectors';
import type { Navigate } from '../navigation';
import {
  setExperimentSettings,
  useExperimentSettings,
} from '../settings/experimentSettings';
import { colors } from '../theme';

export function ExperimentsScreen({
  navigate,
  onBack,
}: {
  navigate: Navigate;
  onBack: () => void;
}) {
  const { t } = useI18n();
  const settings = useExperimentSettings();
  const state = (on: boolean) => t(on ? 'experiments.on' : 'experiments.off');
  const available = buildDetectors();
  const detector = usableDetector(settings.detector, available);
  return (
    <Screen title={t('experiments.title')} onBack={onBack}>
      <Text style={styles.notice}>{t('experiments.notice')}</Text>
      <Button
        variant="secondary"
        label={t('experiments.cameraDemo')}
        hint={t('experiments.cameraDemoBody')}
        onPress={() => navigate('cameraDemo')}
      />
      <Button
        variant="secondary"
        label={t('experiments.detector')}
        badge={t(`detector.${detector}`)}
        hint={t('experiments.detectorBody')}
        onPress={() =>
          setExperimentSettings({
            detector: nextDetector(detector, available),
          })
        }
      />
      <Text style={styles.body}>{t('experiments.detectorBody')}</Text>
      <Button
        variant="secondary"
        label={t('experiments.showStats')}
        badge={state(settings.showStats)}
        onPress={() =>
          setExperimentSettings({ showStats: !settings.showStats })
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  notice: { color: colors.warning, fontSize: 14, lineHeight: 20 },
  body: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
});
