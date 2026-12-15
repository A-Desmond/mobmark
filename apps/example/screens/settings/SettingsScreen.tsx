import type React from 'react';
import { useEffect } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { styles } from '../styles';
import type { PreviewSetting } from '../types';

type Props = {
  values: Readonly<Record<PreviewSetting, boolean>>;
  onToggle: (setting: PreviewSetting) => void;
};

const settings: readonly { key: PreviewSetting; title: string; description: string }[] = [
  {
    key: 'showDetails',
    title: 'Show details',
    description: 'Display the note below the task.',
  },
  {
    key: 'darkCard',
    title: 'Dark preview',
    description: 'Use a dark background in the preview.',
  },
  {
    key: 'showBadge',
    title: 'Show badge',
    description: 'Display the task category.',
  },
  {
    key: 'largeText',
    title: 'Larger text',
    description: 'Make the preview title easier to read.',
  },
];

export function SettingsScreen({ values, onToggle }: Props): React.JSX.Element {
  const previewTextColor = values.darkCard ? '#fff' : '#202238';
  const badgeProgress = useSharedValue(values.showBadge ? 1 : 0);
  useEffect(() => {
    badgeProgress.value = withTiming(values.showBadge ? 1 : 0, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
  }, [values.showBadge, badgeProgress]);
  const badgeStyle = useAnimatedStyle(() => ({
    width: interpolate(badgeProgress.value, [0, 1], [0, 58]),
    opacity: badgeProgress.value,
    transform: [
      {
        scale: interpolate(badgeProgress.value, [0, 1], [0.85, 1]),
      },
    ],
  }));
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.body}>Change a switch to update the preview below.</Text>
      {settings.map((setting) => (
        <View key={setting.key} style={styles.settingRow}>
          <View style={styles.settingCopy}>
            <Text style={styles.label}>{setting.title}</Text>
            <Text style={styles.settingDescription}>{setting.description}</Text>
          </View>
          <Switch
            accessibilityLabel={setting.title}
            onValueChange={() => onToggle(setting.key)}
            thumbColor="#fff"
            trackColor={{
              false: '#c8cbd0',
              true: '#6559dc',
            }}
            value={values[setting.key]}
          />
        </View>
      ))}
      <Text style={styles.settingsPreviewLabel}>Preview</Text>
      <View style={[styles.settingsPreview, values.darkCard && styles.settingsPreviewDark]}>
        <View style={styles.settingsPreviewHeader}>
          <Text
            style={[
              styles.settingsPreviewTitle,
              {
                color: previewTextColor,
              },
              values.largeText && styles.settingsPreviewTitleLarge,
            ]}
          >
            Plan the day
          </Text>
          <Animated.View
            accessibilityElementsHidden={!values.showBadge}
            importantForAccessibility={values.showBadge ? 'auto' : 'no-hide-descendants'}
            style={[styles.settingsPreviewBadge, badgeStyle]}
          >
            <Text style={styles.settingsPreviewBadgeText}>Today</Text>
          </Animated.View>
        </View>
        {values.showDetails && (
          <Text
            style={[styles.settingDescription, values.darkCard && styles.settingsPreviewDetailDark]}
          >
            Review the top priorities before starting.
          </Text>
        )}
      </View>
    </ScrollView>
  );
}
