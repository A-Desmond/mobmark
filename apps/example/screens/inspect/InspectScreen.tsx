import type React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { styles } from '../styles';

type Props = { count: number; onIncrement: () => void };

export function InspectScreen({ count, onIncrement }: Props): React.JSX.Element {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text>Check that the floating annotation button remains available after navigation.</Text>
      <View style={styles.card}>
        <Text>Page two counter: {count}</Text>
        <Pressable onPress={onIncrement} style={styles.button}>
          <Text style={styles.buttonText}>Increment counter</Text>
        </Pressable>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Nested inspection target</Text>
        <View style={[styles.nested, styles.redNested]}>
          <Text style={styles.redNestedText}>Tap this nested view to inspect it</Text>
        </View>
      </View>
    </ScrollView>
  );
}
