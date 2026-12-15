import type React from 'react';
import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { styles } from '../styles';
import type { Todo } from '../types';

type Props = {
  todos: readonly Todo[];
  onAdd: (title: string) => void;
  onToggle: (id: string) => void;
};

export function TodayScreen({ todos, onAdd, onToggle }: Props): React.JSX.Element {
  const [input, setInput] = useState('');
  const open = todos.filter((todo) => !todo.completed);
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
      <Text style={styles.eyebrow}>Your space</Text>
      <Text style={styles.heroTitle}>Today</Text>
      <Text style={styles.heroSubtitle}>
        {open.length === 0
          ? 'Everything is done. Enjoy the moment.'
          : `${open.length} ${open.length === 1 ? 'task' : 'tasks'} to focus on`}
      </Text>

      <View style={styles.composer}>
        <TextInput
          accessibilityLabel="New task"
          onChangeText={setInput}
          onSubmitEditing={add}
          placeholder="Add a task..."
          placeholderTextColor="#9a9aaa"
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
          <Text style={styles.addButtonText}>+</Text>
        </Pressable>
      </View>

      <Text style={styles.sectionLabel}>To do</Text>
      {open.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptySymbol}>✓</Text>
          <Text style={styles.emptyTitle}>All caught up</Text>
          <Text style={styles.emptyCopy}>Add a task when something comes to mind.</Text>
        </View>
      ) : (
        <View style={styles.todoList}>
          {open.map((todo) => (
            <Pressable
              accessibilityLabel={`Complete ${todo.title}`}
              accessibilityRole="checkbox"
              accessibilityState={{
                checked: false,
              }}
              key={todo.id}
              onPress={() => onToggle(todo.id)}
              style={styles.todoRow}
            >
              <View style={styles.checkbox} />
              <Text style={styles.todoTitle}>{todo.title}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}
