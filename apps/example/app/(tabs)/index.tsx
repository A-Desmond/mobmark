import type React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { styles } from '../../screens/styles';
import { TodayScreen } from '../../screens/today/TodayScreen';
import { useTodoState } from '../../todo-state';

export default function TodayRoute(): React.JSX.Element {
  const { todos, addTodo, toggleTodo } = useTodoState();
  return (
    <SafeAreaView edges={['top']} style={styles.root}>
      <TodayScreen onAdd={addTodo} onToggle={toggleTodo} todos={todos} />
    </SafeAreaView>
  );
}
