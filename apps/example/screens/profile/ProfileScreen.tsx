import type React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { styles } from '../styles';

export function ProfileScreen(): React.JSX.Element {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.profileHeader}>
        <View accessibilityLabel="Illustrated sample profile picture" style={styles.avatar}>
          <Svg height={58} viewBox="0 0 58 58" width={58}>
            <Circle cx={29} cy={29} fill="#d9eaff" r={29} />
            <Path d="M7 58c2-13 10-20 22-20s20 7 22 20" fill="#446a9f" />
            <Path d="M16 24c0-11 5-17 13-17s13 6 13 17v7H16z" fill="#263951" />
            <Circle cx={29} cy={27} fill="#d8a47d" r={11} />
            <Path
              d="M18 24c1-10 6-15 15-14 5 1 8 5 8 11-5 0-9-2-11-5-3 5-7 7-12 8z"
              fill="#263951"
            />
            <Circle cx={25} cy={27} fill="#263951" r={1} />
            <Circle cx={33} cy={27} fill="#263951" r={1} />
            <Path
              d="M26 32c2 2 4 2 6 0"
              fill="none"
              stroke="#8e5546"
              strokeLinecap="round"
              strokeWidth={1.5}
            />
          </Svg>
        </View>
        <View>
          <Text
            style={[
              styles.label,
              {
                color: '#ff0000',
              },
            ]}
          >
            Demo Member
          </Text>
          <Text style={styles.body}>Profile fixture · 12 annotations</Text>
        </View>
      </View>
      <Text style={styles.body}>
        This page has a different layout and nested targets for testing source paths across screens.
      </Text>
      <View style={styles.card}>
        <Text style={styles.label}>About</Text>
        <Text style={styles.body}>
          A sample profile card with text, spacing, and a contrasting action.
        </Text>
        <Pressable style={[styles.button, styles.pinkButton]}>
          <Text style={styles.buttonText}>Follow</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
