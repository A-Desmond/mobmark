import { AltArrowLeftIcon } from '@solar-icons/react-native/linear/alt-arrow-left';
import type React from 'react';
import { Pressable } from 'react-native';
import { styles } from './styles';

export function BackButton({ onPress }: { onPress: () => void }): React.JSX.Element {
  return (
    <Pressable
      accessibilityLabel="Back"
      accessibilityRole="button"
      hitSlop={4}
      onPress={onPress}
      style={styles.backIconButton}
    >
      <AltArrowLeftIcon color="#5146d9" size={20} />
    </Pressable>
  );
}
