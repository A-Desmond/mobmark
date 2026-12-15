import type React from 'react';
import { useEffect } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import Animated, {
  cancelAnimation,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { styles } from '../styles';
import type { FixtureScreen } from '../types';

type Props = {
  count: number;
  onIncrement: () => void;
  onNavigate: (screen: FixtureScreen) => void;
};
const rows = Array.from({ length: 20 }, (_, index) => `Row ${index + 1}`);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function HomeScreen({ count, onIncrement, onNavigate }: Props): React.JSX.Element {
  const counterScale = useSharedValue(1);
  const counterButtonAnimation = useAnimatedStyle(() => ({
    transform: [{ scale: counterScale.value }],
  }));
  const beamProgress = useSharedValue(0);
  const counterWidth = useSharedValue(0);
  const beamStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(beamProgress.value, [0, 1], [-120, counterWidth.value + 120]),
      },
      { rotate: '18deg' },
    ],
  }));

  useEffect(() => {
    beamProgress.value = withRepeat(
      withTiming(1, {
        duration: 2500,
        reduceMotion: ReduceMotion.System,
      }),
      -1,
      false,
    );
    return () => cancelAnimation(beamProgress);
  }, [beamProgress]);

  return (
    <FlatList
      contentContainerStyle={styles.content}
      data={rows}
      keyExtractor={(item) => item}
      ListHeaderComponent={
        <View style={styles.page}>
          <Text>
            Tap the floating annotation icon to start, then tap a target or hold and drag an area to
            open feedback. App actions should not fire while selecting.
          </Text>
          <View style={styles.navigationGroup}>
            <Pressable
              onPress={() => onNavigate('inspect')}
              style={[styles.button, styles.yellowButton]}
            >
              <Text style={styles.buttonText}>Open second page</Text>
            </Pressable>
            <Pressable
              onPress={() => onNavigate('modal')}
              style={[styles.button, styles.greenButton]}
            >
              <Text style={styles.buttonText}>Open modal test page</Text>
            </Pressable>
            <Pressable
              onPress={() => onNavigate('sheet')}
              style={[styles.button, styles.indigoButton]}
            >
              <Text style={styles.buttonText}>Open bottom sheet test page</Text>
            </Pressable>
            <Pressable
              onPress={() => onNavigate('feed')}
              style={[styles.button, styles.pinkButton]}
            >
              <Text style={styles.buttonText}>Open feed page</Text>
            </Pressable>
            <Pressable
              onPress={() => onNavigate('profile')}
              style={[styles.button, styles.yellowButton]}
            >
              <Text style={[styles.buttonText, styles.yellowButtonText]}>Open profile page</Text>
            </Pressable>
            <Pressable onPress={() => onNavigate('settings')} style={styles.button}>
              <Text style={styles.buttonText}>Open settings page</Text>
            </Pressable>
          </View>
          <View
            onLayout={(event) => {
              counterWidth.value = event.nativeEvent.layout.width;
            }}
            style={[styles.card, styles.counterCard]}
          >
            <Text style={styles.counterText}>Counter: {count}</Text>
            <AnimatedPressable
              onPress={onIncrement}
              onPressIn={() => {
                counterScale.value = withTiming(0.96, {
                  duration: 100,
                  reduceMotion: ReduceMotion.System,
                });
              }}
              onPressOut={() => {
                counterScale.value = withSpring(1, {
                  damping: 12,
                  stiffness: 220,
                  reduceMotion: ReduceMotion.System,
                });
              }}
              style={[styles.button, styles.yellowButton, counterButtonAnimation]}
            >
              <Text style={styles.buttonText}>Increment counter</Text>
            </AnimatedPressable>
            <Animated.View pointerEvents="none" style={[styles.counterBeam, beamStyle]} />
          </View>
          <View style={styles.card}>
            <Text>Nested target</Text>
            <View style={styles.nested}>
              <Text>Nested View / Text</Text>
            </View>
          </View>
          <View style={styles.overlap}>
            <Text>Overlapping top view</Text>
          </View>
          <View style={[styles.card, styles.underlap]}>
            <Text>Overlapping lower view</Text>
          </View>
          <View style={[styles.card, styles.rotated]}>
            <Text>Transformed view</Text>
          </View>
          <TextInput
            accessibilityLabel="Private text input"
            placeholder="Sensitive test input"
            style={styles.input}
          />
          <Text style={[styles.label, styles.demoListTitle]}>Demo list</Text>
        </View>
      }
      renderItem={({ item }) => (
        <Pressable onPress={onIncrement} style={styles.row}>
          <Text style={styles.rowText}>{item} · tap increments counter</Text>
        </Pressable>
      )}
    />
  );
}
