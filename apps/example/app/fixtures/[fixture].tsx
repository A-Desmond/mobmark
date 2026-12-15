import { Redirect, router, useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '../../screens/BackButton';
import { FeedScreen } from '../../screens/feed/FeedScreen';
import { HomeScreen } from '../../screens/home/HomeScreen';
import { InspectScreen } from '../../screens/inspect/InspectScreen';
import { ModalScreen } from '../../screens/modal/ModalScreen';
import { ProfileScreen } from '../../screens/profile/ProfileScreen';
import { SettingsScreen } from '../../screens/settings/SettingsScreen';
import { SheetScreen } from '../../screens/sheet/SheetScreen';
import { styles } from '../../screens/styles';
import type { FixtureScreen } from '../../screens/types';
import { useTodoState } from '../../todo-state';

const fixtureNames: readonly FixtureScreen[] = [
  'home',
  'inspect',
  'modal',
  'sheet',
  'feed',
  'profile',
  'settings',
];
const fixtureTitles: Readonly<Record<FixtureScreen, string>> = {
  home: 'Component fixtures',
  inspect: 'Second screen',
  modal: 'Native modal',
  sheet: 'Bottom sheet',
  feed: 'Feed',
  profile: 'Profile',
  settings: 'Settings',
};

export default function FixtureRoute(): React.JSX.Element {
  const { fixture: screen } = useLocalSearchParams<{ fixture: string }>();
  const { fixtureCount, incrementFixtureCount, previewSettings, togglePreviewSetting } =
    useTodoState();
  const back = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/lab');
    }
  };
  const navigate = (target: FixtureScreen): void => {
    router.push({
      pathname: '/fixtures/[fixture]',
      params: { fixture: target },
    });
  };

  if (!fixtureNames.includes(screen as FixtureScreen)) {
    return <Redirect href="/lab" />;
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.root}>
      <View style={styles.fixtureAppBar}>
        <BackButton onPress={back} />
        <Text numberOfLines={1} style={styles.fixtureAppBarTitle}>
          {fixtureTitles[screen as FixtureScreen]}
        </Text>
      </View>
      <View style={styles.fixtureContent}>
        {screen === 'home' && (
          <HomeScreen
            count={fixtureCount}
            onIncrement={incrementFixtureCount}
            onNavigate={navigate}
          />
        )}
        {screen === 'inspect' && (
          <InspectScreen count={fixtureCount} onIncrement={incrementFixtureCount} />
        )}
        {screen === 'feed' && <FeedScreen />}
        {screen === 'profile' && <ProfileScreen />}
        {screen === 'settings' && (
          <SettingsScreen onToggle={togglePreviewSetting} values={previewSettings} />
        )}
        {screen === 'modal' && <ModalScreen />}
        {screen === 'sheet' && <SheetScreen />}
      </View>
    </SafeAreaView>
  );
}
