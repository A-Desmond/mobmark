import type React from 'react';
import { createContext, useContext, useMemo, useState } from 'react';
import type { PreviewSetting, Todo } from './screens/types';

type TodoState = {
  todos: readonly Todo[];
  addTodo: (title: string) => void;
  toggleTodo: (id: string) => void;
  removeTodo: (id: string) => void;
  fixtureCount: number;
  incrementFixtureCount: () => void;
  previewSettings: Readonly<Record<PreviewSetting, boolean>>;
  togglePreviewSetting: (setting: PreviewSetting) => void;
};

const initialTodos: Todo[] = [
  { id: 'plan-day', title: 'Plan the day', completed: false },
  { id: 'review-notes', title: 'Review project notes', completed: false },
  { id: 'take-break', title: 'Take a short break', completed: true },
];

const TodoContext = createContext<TodoState | null>(null);

export function TodoProvider({ children }: React.PropsWithChildren): React.JSX.Element {
  const [todos, setTodos] = useState<Todo[]>(initialTodos);
  const [fixtureCount, setFixtureCount] = useState(0);
  const [previewSettings, setPreviewSettings] = useState<Record<PreviewSetting, boolean>>({
    showDetails: true,
    darkCard: false,
    showBadge: true,
    largeText: false,
  });
  const value = useMemo<TodoState>(
    () => ({
      todos,
      addTodo(title) {
        const trimmed = title.trim();
        if (!trimmed) {
          return;
        }
        setTodos((current) => [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            title: trimmed,
            completed: false,
          },
          ...current,
        ]);
      },
      toggleTodo(id) {
        setTodos((current) =>
          current.map((todo) =>
            todo.id === id
              ? {
                  ...todo,
                  completed: !todo.completed,
                }
              : todo,
          ),
        );
      },
      removeTodo(id) {
        setTodos((current) => current.filter((todo) => todo.id !== id));
      },
      fixtureCount,
      incrementFixtureCount() {
        setFixtureCount((current) => current + 1);
      },
      previewSettings,
      togglePreviewSetting(setting) {
        setPreviewSettings((current) => ({
          ...current,
          [setting]: !current[setting],
        }));
      },
    }),
    [todos, fixtureCount, previewSettings],
  );

  return <TodoContext.Provider value={value}>{children}</TodoContext.Provider>;
}

export function useTodoState(): TodoState {
  const state = useContext(TodoContext);
  if (!state) {
    throw new Error('useTodoState must be used within TodoProvider');
  }
  return state;
}
