import type React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { styles } from '../styles';
import type { Todo } from '../types';

type Props = {
  todos: readonly Todo[];
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
};

export function CompletedScreen({ todos, onToggle, onRemove }: Props): React.JSX.Element {
  const completed = todos.filter((todo) => todo.completed);
  return (
    <ScrollView contentContainerStyle={styles.todoPage}>
      <Text style={styles.eyebrow}>Progress</Text>
      <Text style={styles.heroTitle}>Done</Text>
      <Text style={styles.heroSubtitle}>
        {completed.length === 0
          ? 'Finished tasks will appear here.'
          : `${completed.length} ${completed.length === 1 ? 'task' : 'tasks'} completed`}
      </Text>
      <Text style={styles.sectionLabel}>Completed</Text>
      {completed.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptySymbol}>○</Text>
          <Text style={styles.emptyTitle}>A fresh start</Text>
          <Text style={styles.emptyCopy}>Complete a task on Today to see it here.</Text>
        </View>
      ) : (
        <View style={styles.todoList}>
          {completed.map((todo) => (
            <View key={todo.id} style={styles.todoRow}>
              <Pressable
                accessibilityLabel={`Mark ${todo.title} incomplete`}
                accessibilityRole="checkbox"
                accessibilityState={{
                  checked: true,
                }}
                onPress={() => onToggle(todo.id)}
                style={styles.completedCheckbox}
              >
                <Text style={styles.checkmark}>✓</Text>
              </Pressable>
              <Text style={[styles.todoTitle, styles.completedTitle]}>{todo.title}</Text>
              <Pressable
                accessibilityLabel={`Delete ${todo.title}`}
                accessibilityRole="button"
                onPress={() => onRemove(todo.id)}
                style={styles.deleteTask}
              >
                <Text style={styles.deleteTaskText}>Delete</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}
