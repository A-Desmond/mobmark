import type React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import type { TodoTag } from '../types';
import { tags } from './TaskCard';

export type Filter = 'all' | TodoTag;

type Props = {
  value: Filter;
  counts: Readonly<Record<Filter, number>>;
  onChange: (f: Filter) => void;
};

const filters: readonly Filter[] = ['all', 'work', 'code', 'personal'];

function label(filter: Filter): string {
  return filter === 'all' ? 'All' : tags[filter].label;
}

export function FilterChips({ value, counts, onChange }: Props): React.JSX.Element {
  return (
    <ScrollView
      contentContainerStyle={styles.row}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroller}
    >
      {filters.map((filter) => {
        const selected = filter === value;
        return (
          <Pressable
            accessibilityLabel={`Show ${label(filter)} tasks`}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            key={filter}
            onPress={() => onChange(filter)}
            style={[styles.chip, selected && styles.chipSelected]}
          >
            <Text style={[styles.text, selected && styles.textSelected]}>{label(filter)}</Text>
            <Text style={[styles.count, selected && styles.countSelected]}>{counts[filter]}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroller: { marginHorizontal: -22, marginBottom: 18 },
  row: { gap: 8, paddingHorizontal: 22 },
  chip: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ececf2',
  },
  chipSelected: { backgroundColor: '#18181b', borderColor: '#18181b' },
  text: { color: '#3f3f46', fontSize: 14, fontWeight: '700' },
  textSelected: { color: '#fff' },
  count: { color: '#a1a1aa', fontSize: 12, fontWeight: '700' },
  countSelected: { color: '#c4b5fd' },
});
