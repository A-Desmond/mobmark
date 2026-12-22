import { CheckCircleIcon } from '@solar-icons/react-native/linear/check-circle';
import { ChecklistIcon } from '@solar-icons/react-native/linear/checklist';
import { TestTubeMinimalisticIcon } from '@solar-icons/react-native/linear/test-tube-minimalistic';
import { Tabs } from 'expo-router';
import type React from 'react';
import type { ColorValue } from 'react-native';

function iconColor(color: ColorValue): string {
  return typeof color === 'string' ? color : '#a1a1aa';
}

export default function TabLayout(): React.JSX.Element {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#6d28d9',
        tabBarInactiveTintColor: '#a1a1aa',
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
        tabBarStyle: {
          backgroundColor: '#fff',
          borderTopColor: '#eeedf3',
          paddingTop: 7,
        },
        sceneStyle: {
          backgroundColor: '#f7f6fb',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Today',
          tabBarIcon: ({ color }) => <ChecklistIcon color={iconColor(color)} size={23} />,
        }}
      />
      <Tabs.Screen
        name="completed"
        options={{
          title: 'Done',
          tabBarIcon: ({ color }) => <CheckCircleIcon color={iconColor(color)} size={23} />,
        }}
      />
      <Tabs.Screen
        name="lab"
        options={{
          title: 'Lab',
          tabBarIcon: ({ color }) => (
            <TestTubeMinimalisticIcon color={iconColor(color)} size={23} />
          ),
        }}
      />
    </Tabs>
  );
}
