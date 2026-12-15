import type React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { styles } from '../styles';

const storyButtonStyles = [
  { backgroundColor: '#215bcb' },
  { backgroundColor: '#6d28d9' },
  { backgroundColor: '#0f766e' },
  { backgroundColor: '#b45309' },
  { backgroundColor: '#be185d' },
  { backgroundColor: '#4338ca' },
] as const;

export function FeedScreen(): React.JSX.Element {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text>Scroll this page and inspect cards, text, and buttons at different positions.</Text>
      {storyButtonStyles.map((buttonStyle, index) => (
        <View key={buttonStyle.backgroundColor} style={[styles.card, styles.feedCard]}>
          <Text style={styles.label}>Story {index + 1}</Text>
          <Text style={styles.body}>
            A separate content block for checking annotations while navigating and scrolling.
          </Text>
          <Pressable style={[styles.button, buttonStyle]}>
            <Text style={styles.buttonText}>Open story {index + 1}</Text>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}
