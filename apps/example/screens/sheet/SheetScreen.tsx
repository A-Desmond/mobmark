import {
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
} from '@expo/ui/community/bottom-sheet';
import { AnnotationSheetLayer } from '@mobmark/sdk/auto';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { styles } from '../styles';

export function SheetScreen(): React.JSX.Element {
  const [visible, setVisible] = useState(false);
  const sheetRef = useRef<BottomSheetModal>(null);
  const close = () => sheetRef.current?.dismiss();

  useEffect(() => {
    if (visible) {
      sheetRef.current?.present();
    }
  }, [visible]);

  return (
    <>
      <ScrollView contentContainerStyle={styles.page}>
        <Text>
          Open the Expo UI sheet. Start inspection from the floating icon inside it, then tap a
          target or draw across the sheet.
        </Text>
        <Pressable onPress={() => setVisible(true)} style={[styles.button, styles.indigoButton]}>
          <Text style={styles.buttonText}>Open bottom sheet</Text>
        </Pressable>
      </ScrollView>
      <BottomSheetModal
        backgroundStyle={{
          backgroundColor: '#fff',
        }}
        enableDynamicSizing={false}
        enablePanDownToClose
        index={0}
        onDismiss={() => setVisible(false)}
        ref={sheetRef}
        snapPoints={['60%', '90%']}
      >
        <BottomSheetView
          style={{
            flex: 1,
          }}
        >
          {visible && (
            <AnnotationSheetLayer onRequestClose={close}>
              <BottomSheetScrollView
                contentContainerStyle={{
                  padding: 24,
                  paddingBottom: 80,
                }}
              >
                <Text style={styles.title}>Sheet content</Text>
                <Text style={styles.body}>
                  Tap the blue target to inspect its source path. Draw across the card to test area
                  selection.
                </Text>
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: '#8b4513',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.label,
                      {
                        color: '#fff',
                      },
                    ]}
                  >
                    Nested sheet card
                  </Text>
                  <Pressable
                    onPress={() => {
                      /* Intentionally inert callback. */
                    }}
                    style={[styles.button, styles.feedButton]}
                  >
                    <Text style={styles.buttonText}>Blue sheet target</Text>
                  </Pressable>
                </View>
                <View
                  style={[
                    styles.card,
                    {
                      minHeight: 140,
                      backgroundColor: '#e9f4ff',
                    },
                  ]}
                >
                  <Text style={styles.label}>Draw across this area</Text>
                  <Text>Check that the selected bounds and source path refer to this sheet.</Text>
                </View>
                <Pressable onPress={close} style={styles.button}>
                  <Text style={styles.buttonText}>Close sheet</Text>
                </Pressable>
              </BottomSheetScrollView>
            </AnnotationSheetLayer>
          )}
        </BottomSheetView>
      </BottomSheetModal>
    </>
  );
}
