import { AnnotationModalLayer } from '@mobmark/sdk/auto';
import type React from 'react';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { styles } from '../styles';

export function ModalScreen(): React.JSX.Element {
  const [visible, setVisible] = useState(false);
  const close = () => setVisible(false);

  return (
    <>
      <ScrollView contentContainerStyle={styles.page}>
        <Text>Open the native modal and check whether the annotation toolbar remains visible.</Text>
        <Pressable onPress={() => setVisible(true)} style={styles.button}>
          <Text style={styles.buttonText}>Open native modal</Text>
        </Pressable>
      </ScrollView>
      <Modal animationType="fade" onRequestClose={close} transparent visible={visible}>
        <AnnotationModalLayer onRequestClose={close}>
          <View style={styles.modalShade}>
            <View style={styles.modalCard}>
              <Text style={styles.title}>Native modal fixture</Text>
              <Text>Check the annotation toolbar above this modal.</Text>
              <Pressable onPress={close} style={styles.button}>
                <Text style={styles.buttonText}>Close modal</Text>
              </Pressable>
            </View>
          </View>
        </AnnotationModalLayer>
      </Modal>
    </>
  );
}
