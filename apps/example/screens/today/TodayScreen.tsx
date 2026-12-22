import { AddCircleIcon } from '@solar-icons/react-native/linear/add-circle';
import type React from 'react';
import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { styles } from '../styles';
import type { Todo } from '../types';
import { type Filter, FilterChips } from './FilterChips';
import { HeroCard } from './HeroCard';
import { TaskCard } from './TaskCard';

type Props = {
  todos: readonly Todo[];
  onAdd: (title: string) => void;
  onToggle: (id: string) => void;
};

const MORNING_ENDS = 12;
const AFTERNOON_ENDS = 18;
const STEP_MS = 70;

function enter(step: number) {
  return FadeInDown.delay(step * STEP_MS)
    .springify()
    .damping(18);
}

function countByTag(open: readonly Todo[]): Record<Filter, number> {
  const count = (tag: Filter) =>
    tag === 'all' ? open.length : open.filter((todo) => (todo.tag ?? 'personal') === tag).length;
  return {
    all: count('all'),
    work: count('work'),
    code: count('code'),
    personal: count('personal'),
  };
}

function greeting(hour: number): string {
  if (hour < MORNING_ENDS) {
    return 'Good morning';
  }
  return hour < AFTERNOON_ENDS ? 'Good afternoon' : 'Good evening';
}

function Avatar(): React.JSX.Element {
  return (
    <View accessibilityLabel="Profile" accessibilityRole="image" style={local.avatar}>
      <Svg height={46} style={StyleSheet.absoluteFill} width={46}>
        <Defs>
          <LinearGradient id="avatar" x1="0" x2="1" y1="0" y2="1">
            <Stop offset="0" stopColor="#a78bfa" />
            <Stop offset="1" stopColor="#f472b6" />
          </LinearGradient>
        </Defs>
        <Circle cx={23} cy={23} fill="url(#avatar)" r={23} />
      </Svg>
      <Text style={local.avatarText}>A</Text>
    </View>
  );
}

export function TodayScreen({ todos, onAdd, onToggle }: Props): React.JSX.Element {
  const [input, setInput] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const open = todos.filter((todo) => !todo.completed);
  const shown =
    filter === 'all' ? open : open.filter((todo) => (todo.tag ?? 'personal') === filter);
  const add = (): void => {
    if (!input.trim()) {
      return;
    }
    onAdd(input);
    setInput('');
    Keyboard.dismiss();
  };

  return (
    <ScrollView contentContainerStyle={styles.todoPage} keyboardShouldPersistTaps="handled">
      <Animated.View entering={enter(0)} style={local.header}>
        <View>
          <Text style={styles.eyebrow}>{greeting(new Date().getHours())}</Text>
          <Text style={styles.heroTitle}>Today</Text>
        </View>
        <Avatar />
      </Animated.View>

      <Animated.View entering={enter(1)}>
        <HeroCard doneCount={todos.length - open.length} openCount={open.length} />
      </Animated.View>

      <Animated.View entering={enter(2)} style={styles.composer}>
        <TextInput
          accessibilityLabel="New task"
          onChangeText={setInput}
          onSubmitEditing={add}
          placeholder="Add a task..."
          placeholderTextColor="#a1a1aa"
          returnKeyType="done"
          style={styles.composerInput}
          value={input}
        />
        <Pressable
          accessibilityLabel="Add task"
          accessibilityRole="button"
          disabled={!input.trim()}
          onPress={add}
          style={[styles.addButton, !input.trim() && styles.addButtonDisabled]}
        >
          <AddCircleIcon color="#fff" size={22} />
        </Pressable>
      </Animated.View>

      <Animated.View entering={enter(3)}>
        <FilterChips counts={countByTag(open)} onChange={setFilter} value={filter} />
        <View style={local.sectionHeader}>
          <Text style={local.sectionTitle}>Up next</Text>
          <Text style={local.sectionCount}>{shown.length} open</Text>
        </View>
      </Animated.View>
      {shown.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptySymbol}>✓</Text>
          <Text style={styles.emptyTitle}>All caught up</Text>
          <Text style={styles.emptyCopy}>Add a task when something comes to mind.</Text>
        </View>
      ) : (
        <View style={local.cards}>
          {shown.map((todo, index) => (
            <TaskCard index={index} key={todo.id} onToggle={onToggle} todo={todo} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const local = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: { color: '#18181b', fontSize: 18, fontWeight: '800' },
  sectionCount: { color: '#71717a', fontSize: 13, fontWeight: '600' },
  cards: { gap: 12 },
});
