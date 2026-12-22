import { CodeSquareIcon } from '@solar-icons/react-native/linear/code-square';
import { LeafIcon } from '@solar-icons/react-native/linear/leaf';
import { MonitorIcon } from '@solar-icons/react-native/linear/monitor';
import type React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutRight, LinearTransition } from 'react-native-reanimated';
import type { Todo, TodoTag } from '../types';

type Props = { todo: Todo; index: number; onToggle: (id: string) => void };

const STAGGER_MS = 70;
const ENTER_DELAY_MS = 240;

export const tags: Record<
  TodoTag,
  { label: string; tint: string; ink: string; icon: typeof LeafIcon }
> = {
  work: { label: 'Work', tint: '#ede9fe', ink: '#6d28d9', icon: MonitorIcon },
  code: { label: 'Code', tint: '#dcfce7', ink: '#15803d', icon: CodeSquareIcon },
  personal: { label: 'Personal', tint: '#ffedd5', ink: '#c2410c', icon: LeafIcon },
};

export function TaskCard({ todo, index, onToggle }: Props): React.JSX.Element {
  const tag = tags[todo.tag ?? 'personal'];
  const Icon = tag.icon;
  return (
    <Animated.View
      entering={FadeInDown.delay(ENTER_DELAY_MS + index * STAGGER_MS)
        .springify()
        .damping(18)}
      exiting={FadeOutRight.duration(260)}
      layout={LinearTransition.springify().damping(20)}
    >
      <Pressable
        accessibilityLabel={`Complete ${todo.title}`}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: false }}
        onPress={() => onToggle(todo.id)}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      >
        <View style={[styles.tile, { backgroundColor: tag.ink }]}>
          <Icon color="#fff" size={21} />
        </View>
        <View style={styles.text}>
          <Text numberOfLines={1} style={styles.title}>
            {todo.title}
          </Text>
          {!!todo.detail && <Text style={styles.detail}>{todo.detail}</Text>}
        </View>
        <View style={[styles.tag, { backgroundColor: tag.ink }]}>
          <Text style={styles.tagText}>{tag.label}</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 20,
    backgroundColor: '#fff',
    shadowColor: '#18181b',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  tile: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 3 },
  title: { color: '#18181b', fontSize: 16, fontWeight: '700' },
  detail: { color: '#71717a', fontSize: 13 },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  tagText: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
