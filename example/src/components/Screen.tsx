import type { ReactNode } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useI18n } from '../i18n';
import { colors, spacing } from '../theme';

// Edge-to-edge is enabled on Android; keep content clear of the status bar.
const TOP_INSET =
  Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) + spacing.sm : 56;

type Props = {
  title?: string;
  onBack?: () => void;
  children: ReactNode;
};

export function Screen({ title, onBack, children }: Props) {
  const { t } = useI18n();
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      {title || onBack ? (
        <View style={styles.header}>
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              onPress={onBack}
              hitSlop={12}
              style={styles.back}
            >
              <Text style={styles.backText}>{`‹ ${t('common.back')}`}</Text>
            </Pressable>
          ) : null}
          {title ? <Text style={styles.title}>{title}</Text> : null}
        </View>
      ) : null}
      <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: TOP_INSET,
  },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  back: { paddingVertical: spacing.sm },
  backText: { color: colors.primary, fontSize: 17, fontWeight: '600' },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  content: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl * 2,
    gap: spacing.md,
  },
});
