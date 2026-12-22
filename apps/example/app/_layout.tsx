import type { AnnotationPersistence } from '@mobmark/sdk';
import { MobmarkProvider } from '@mobmark/sdk/auto';
import { Stack } from 'expo-router';
import type React from 'react';
import { LogBox } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TodoProvider } from '../todo-state';

// A Reanimated dev warning from a dependency, not from this app or MobMark.
LogBox.ignoreLogs(['[Reanimated] Dependencies should only be used on the web']);

declare function require(id: string): { annotationStorage: AnnotationPersistence };

function NavigationRoot(): React.JSX.Element {
  return (
    <TodoProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: {
            backgroundColor: '#f7f8fc',
          },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="fixtures/[fixture]" />
      </Stack>
    </TodoProvider>
  );
}

export default function RootLayout(): React.JSX.Element {
  const persistence = __DEV__ ? require('../annotation-storage').annotationStorage : undefined;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <MobmarkProvider persistence={persistence}>
          <NavigationRoot />
        </MobmarkProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
