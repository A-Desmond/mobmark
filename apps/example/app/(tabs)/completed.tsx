import type React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CompletedScreen } from '../../screens/completed/CompletedScreen';
import { styles } from '../../screens/styles';
import { useTodoState } from '../../todo-state';

export default function CompletedRoute(): React.JSX.Element {
  const { todos, toggleTodo, removeTodo } = useTodoState();
  return (
    <SafeAreaView edges={['top']} style={styles.root}>
      <CompletedScreen onRemove={removeTodo} onToggle={toggleTodo} todos={todos} />
    </SafeAreaView>
  );
}
