import { CloseIcon } from '@solar-icons/react-native/linear/close';
import { CopyIcon } from '@solar-icons/react-native/linear/copy';
import { CopyCheckIcon } from '@solar-icons/react-native/linear/copy-check';
import { EyeIcon } from '@solar-icons/react-native/linear/eye';
import { SettingsIcon } from '@solar-icons/react-native/linear/settings';
import { TrashBinTrashIcon } from '@solar-icons/react-native/linear/trash-bin-trash';
import type React from 'react';
import { useEffect, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { reportLatency } from '../shared/performance.js';
import { darkSurfaces } from '../theme/colors.js';
import { styles } from '../theme/styles.js';
import type { ToolbarMenuProps } from '../types/provider.js';

export const areaHoldDurationMs = 180;

export function useToolbarMotion(expanded: boolean, collapsedSize: number, dark: boolean) {
  const progress = useSharedValue(expanded ? 1 : 0);
  const previous = useRef(expanded);
  const pressStart = useRef<number | null>(null);
  const press = (action: () => void) => {
    pressStart.current = Date.now();
    action();
  };
  useEffect(() => {
    if (previous.current === expanded) {
      return;
    }
    previous.current = expanded;
    const start = pressStart.current;
    pressStart.current = null;
    progress.value = withTiming(
      expanded ? 1 : 0,
      {
        duration: 70,
        easing: Easing.out(Easing.cubic),
      },
      (finished) => {
        if (finished && __DEV__ && start !== null) {
          scheduleOnRN(reportLatency, 'toolbar', start, Date.now());
        }
      },
    );
  }, [expanded, progress]);
  const shellStyle = useAnimatedStyle(() => ({
    width: interpolate(progress.value, [0, 1], [collapsedSize, 270]),
    height: interpolate(progress.value, [0, 1], [collapsedSize, 52]),
    borderRadius: interpolate(progress.value, [0, 1], [collapsedSize / 2, 16]),
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [dark ? '#fff' : '#111', darkSurfaces.background],
    ),
  }));
  const iconStyle = useAnimatedStyle(() => ({
    width: collapsedSize,
    height: collapsedSize,
    borderRadius: collapsedSize / 2,
    opacity: interpolate(progress.value, [0, 0.35, 0.7, 1], [1, 1, 0, 0]),
    transform: [
      {
        scale: interpolate(progress.value, [0, 1], [1, 0.86]),
      },
    ],
  }));
  const optionsStyle = useAnimatedStyle(() => ({
    width: interpolate(progress.value, [0, 1], [0, 262]),
    opacity: interpolate(progress.value, [0, 0.25, 1], [0, 0, 1]),
  }));
  return { shellStyle, iconStyle, optionsStyle, press };
}

export function ExpandedToolbarMenu({
  count,
  copyStatus,
  connected,
  onCopy,
  onDelete,
  onViewAll,
  onSettings,
  onClose,
}: ToolbarMenuProps): React.JSX.Element {
  const copyLabels: Record<typeof copyStatus, string> = {
    idle: 'Copy',
    copied: 'Copied',
    sending: 'Sending',
    retrying: 'Retrying',
    sent: 'Sent',
  };
  const copyLabel = copyLabels[copyStatus];
  let copyAccessibilityLabel = copyLabel;
  if (copyStatus === 'idle') {
    copyAccessibilityLabel = 'Copy all annotations';
  } else if (copyStatus === 'sent') {
    copyAccessibilityLabel = 'Sent to MCP';
  }
  return (
    <>
      <Pressable
        accessibilityLabel={copyAccessibilityLabel}
        accessibilityRole="button"
        disabled={!count}
        onPress={onCopy}
        style={[styles.menuButton, !count && styles.disabledButton]}
      >
        {copyStatus === 'idle' ? (
          <CopyIcon color="#e4e7ed" size={17} />
        ) : (
          <CopyCheckIcon color={copyStatus === 'sent' ? '#7dd7a0' : '#e4e7ed'} size={17} />
        )}
        <Text
          style={[
            styles.menuLabel,
            copyStatus === 'sent' && {
              color: '#7dd7a0',
            },
          ]}
        >
          {copyLabel}
        </Text>
      </Pressable>
      <Pressable
        accessibilityLabel="Delete all annotations"
        accessibilityRole="button"
        disabled={!count}
        onPress={onDelete}
        style={[styles.menuButton, !count && styles.disabledButton]}
      >
        <TrashBinTrashIcon color="#ff9a9a" size={17} />
        <Text style={styles.menuLabel}>Delete</Text>
      </Pressable>
      <Pressable
        accessibilityLabel="View all annotations"
        accessibilityRole="button"
        onPress={onViewAll}
        style={styles.menuButton}
      >
        <EyeIcon color="#e4e7ed" size={17} />
        <Text style={styles.menuLabel}>View all</Text>
      </Pressable>
      <View style={styles.menuButtonSlot}>
        <Pressable
          accessibilityLabel={connected ? 'Settings, MCP connected' : 'Settings'}
          accessibilityRole="button"
          onPress={onSettings}
          style={styles.menuButton}
        >
          <SettingsIcon color="#e4e7ed" size={17} />
          <Text style={styles.menuLabel}>Settings</Text>
        </Pressable>
        {connected && <View pointerEvents="none" style={styles.menuConnectionIndicator} />}
      </View>
      <Pressable
        accessibilityLabel="Close menu"
        accessibilityRole="button"
        onPress={onClose}
        style={styles.menuButton}
      >
        <CloseIcon color="#e4e7ed" size={17} />
        <Text style={styles.menuLabel}>Close</Text>
      </Pressable>
    </>
  );
}
