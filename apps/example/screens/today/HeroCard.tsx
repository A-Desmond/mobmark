import type React from 'react';
import { useEffect } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

type Props = { openCount: number; doneCount: number };

const MINUTES_PER_TASK = 15;
const DRIFT_MS = 14_000;
const DRIFT_SCALE = 1.08;
const PROGRESS_MS = 700;
// Photo: "Sunrise Bettmerhorn snowy mountains" by Sam Ferrara, CC0, via Wikimedia Commons.
const morningFocus = require('../../assets/morning-focus.jpg');

function summary(openCount: number): string {
  if (openCount === 0) {
    return 'All done for today';
  }
  return `${openCount} ${openCount === 1 ? 'task' : 'tasks'} · ${openCount * MINUTES_PER_TASK} min`;
}

export function HeroCard({ openCount, doneCount }: Props): React.JSX.Element {
  const reduceMotion = useReducedMotion();
  const drift = useSharedValue(1);
  const progress = useSharedValue(0);
  const total = openCount + doneCount;
  const share = total === 0 ? 0 : doneCount / total;

  useEffect(() => {
    if (reduceMotion) {
      drift.value = 1;
      return;
    }
    drift.value = withRepeat(
      withTiming(DRIFT_SCALE, { duration: DRIFT_MS, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [drift, reduceMotion]);

  useEffect(() => {
    progress.value = reduceMotion ? share : withTiming(share, { duration: PROGRESS_MS });
  }, [progress, reduceMotion, share]);

  const photoStyle = useAnimatedStyle(() => ({ transform: [{ scale: drift.value }] }));
  const barStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return (
    <View style={styles.card}>
      <Animated.View style={[styles.art, photoStyle]}>
        <Image
          accessibilityIgnoresInvertColors
          accessibilityLabel="Sunrise over a glacier in the Alps"
          resizeMode="cover"
          source={morningFocus}
          style={styles.art}
        />
      </Animated.View>
      <View style={styles.copy}>
        <Text style={styles.title}>Morning focus</Text>
        <View style={styles.row}>
          <View style={styles.chip}>
            <Text style={styles.chipText}>{summary(openCount)}</Text>
          </View>
          <Text style={styles.done}>
            {doneCount} of {total} done
          </Text>
        </View>
        <View style={styles.track}>
          <Animated.View style={[styles.bar, barStyle]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    height: 196,
    borderRadius: 24,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    backgroundColor: '#2a2440',
    marginBottom: 22,
  },
  art: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  copy: { padding: 18, gap: 9 },
  title: { color: '#fff', fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  chipText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  done: { color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '700' },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  bar: { height: 6, borderRadius: 3, backgroundColor: '#8b5cf6' },
});
