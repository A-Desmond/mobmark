import { router } from 'expo-router';
import type React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LabScreen } from '../../screens/lab/LabScreen';
import { styles } from '../../screens/styles';
import type { FixtureScreen } from '../../screens/types';

export default function LabRoute(): React.JSX.Element {
  const openFixture = (screen: FixtureScreen): void => {
    router.push({
      pathname: '/fixtures/[fixture]',
      params: { fixture: screen },
    });
  };
  return (
    <SafeAreaView edges={['top']} style={styles.root}>
      <LabScreen onNavigate={openFixture} />
    </SafeAreaView>
  );
}
