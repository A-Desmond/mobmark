import { AltArrowRightIcon } from '@solar-icons/react-native/linear/alt-arrow-right';
import { MagnifierIcon } from '@solar-icons/react-native/linear/magnifier';
import { PostsCarouselHorizontalIcon } from '@solar-icons/react-native/linear/posts-carousel-horizontal';
import { SettingsIcon } from '@solar-icons/react-native/linear/settings';
import { SquareBottomDownIcon } from '@solar-icons/react-native/linear/square-bottom-down';
import { UserCircleIcon } from '@solar-icons/react-native/linear/user-circle';
import { WidgetIcon } from '@solar-icons/react-native/linear/widget';
import { WindowFrameIcon } from '@solar-icons/react-native/linear/window-frame';
import type React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { styles } from '../styles';
import type { FixtureScreen } from '../types';

type Props = { onNavigate: (screen: FixtureScreen) => void };
type Fixture = { screen: FixtureScreen; title: string; detail: string; icon: typeof WidgetIcon };
type FixtureGroup = { title: string; description: string; fixtures: readonly Fixture[] };

const groups: readonly FixtureGroup[] = [
  {
    title: 'Inspection basics',
    description: 'Start with common layouts and navigation.',
    fixtures: [
      {
        screen: 'home',
        title: 'Component fixtures',
        detail: 'Nested, scrolling and overlapping views',
        icon: WidgetIcon,
      },
      {
        screen: 'inspect',
        title: 'Second screen',
        detail: 'Check source paths after navigation',
        icon: MagnifierIcon,
      },
    ],
  },
  {
    title: 'Native surfaces',
    description: 'Try selection above a modal or a sheet.',
    fixtures: [
      {
        screen: 'modal',
        title: 'Native modal',
        detail: 'Inspect components inside a modal',
        icon: WindowFrameIcon,
      },
      {
        screen: 'sheet',
        title: 'Bottom sheet',
        detail: 'Inspect components inside a sheet',
        icon: SquareBottomDownIcon,
      },
    ],
  },
  {
    title: 'Sample pages',
    description: 'More targets across separate files.',
    fixtures: [
      {
        screen: 'feed',
        title: 'Feed',
        detail: 'Cards at different scroll positions',
        icon: PostsCarouselHorizontalIcon,
      },
      {
        screen: 'profile',
        title: 'Profile',
        detail: 'Nested text and image targets',
        icon: UserCircleIcon,
      },
      {
        screen: 'settings',
        title: 'Settings',
        detail: 'Rows and toggles',
        icon: SettingsIcon,
      },
    ],
  },
];

export function LabScreen({ onNavigate }: Props): React.JSX.Element {
  return (
    <ScrollView contentContainerStyle={styles.labPage}>
      <Text style={styles.eyebrow}>MobMark</Text>
      <Text style={styles.heroTitle}>Lab</Text>
      <Text style={styles.labIntro}>Pick a screen to try annotations on different layouts.</Text>

      {groups.map((group) => (
        <View key={group.title} style={styles.labGroup}>
          <Text style={styles.labGroupTitle}>{group.title}</Text>
          <Text style={styles.labGroupDescription}>{group.description}</Text>
          {group.fixtures.map((fixture) => {
            const Icon = fixture.icon;
            return (
              <Pressable
                accessibilityLabel={`Open ${fixture.title}`}
                accessibilityRole="button"
                key={fixture.screen}
                onPress={() => onNavigate(fixture.screen)}
                style={styles.labCard}
              >
                <View style={styles.labFixtureIcon}>
                  <Icon color="#6156d9" size={20} />
                </View>
                <View style={styles.labCardText}>
                  <Text style={styles.labCardTitle}>{fixture.title}</Text>
                  <Text style={styles.labCardDetail}>{fixture.detail}</Text>
                </View>
                <AltArrowRightIcon color="#a0a0b2" size={19} />
              </Pressable>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}
