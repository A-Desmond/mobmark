import { StyleSheet, View } from 'react-native';
import { styles } from '../theme/styles.js';
import type { Point } from '../types/core.js';
import type { SelectionPreviewProps } from '../types/provider.js';

export function SelectionPreview({
  bounds,
  color,
  onLayout,
  origin = { x: 0, y: 0 },
}: SelectionPreviewProps & { origin?: Point }) {
  return (
    <View pointerEvents={onLayout ? 'box-only' : 'none'} style={StyleSheet.absoluteFill}>
      <View
        onLayout={onLayout}
        style={[
          styles.highlight,
          {
            left: bounds.x - origin.x,
            top: bounds.y - origin.y,
            width: bounds.width,
            height: bounds.height,
            borderColor: color,
            backgroundColor: `${color}22`,
          },
        ]}
      />
    </View>
  );
}
