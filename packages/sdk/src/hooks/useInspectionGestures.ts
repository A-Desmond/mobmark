import { useEffect, useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { areaHoldDurationMs } from '../components/Toolbar.js';
import { clampPoint, isBounds } from '../shared/geometry.js';
import type { ModalContextValue } from '../types/provider.js';

type Options = Pick<
  ModalContextValue,
  'mode' | 'area' | 'expanded' | 'selectArea' | 'select' | 'finishArea'
>;

export function useInspectionGestures({
  mode,
  area,
  expanded,
  selectArea,
  select,
  finishArea,
}: Options) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const x = useSharedValue(16);
  const y = useSharedValue(100);
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const selectionX = useSharedValue(0);
  const selectionY = useSharedValue(0);
  const selectionWidth = useSharedValue(0);
  const selectionHeight = useSharedValue(0);
  const movingArea = useSharedValue(false);
  const toolbarSize = useMemo(
    () =>
      expanded
        ? {
            width: 270,
            height: 52,
          }
        : {
            width: 48,
            height: 48,
          },
    [expanded],
  );
  const bounds = useMemo(
    () => ({
      x: insets.left,
      y: insets.top,
      width: width - insets.left - insets.right,
      height: height - insets.top - insets.bottom,
    }),
    [width, height, insets.left, insets.top, insets.right, insets.bottom],
  );
  const viewport = useSharedValue(bounds);
  const size = useSharedValue(toolbarSize);
  useEffect(() => {
    if (!isBounds(bounds)) {
      return;
    }
    viewport.value = bounds;
    size.value = toolbarSize;
    const clamped = clampPoint({ x: x.value, y: y.value }, bounds, toolbarSize);
    x.value = clamped.x;
    y.value = clamped.y;
  }, [bounds, toolbarSize, viewport, size, x, y]);
  const pan = Gesture.Pan()
    .minDistance(2)
    .averageTouches(true)
    .onBegin(() => {
      cancelAnimation(x);
      cancelAnimation(y);
      originX.value = x.value;
      originY.value = y.value;
    })
    .onUpdate((event) => {
      const b = viewport.value;
      const s = size.value;
      x.value = Math.min(
        b.x + Math.max(0, b.width - s.width),
        Math.max(b.x, originX.value + event.translationX),
      );
      y.value = Math.min(
        b.y + Math.max(0, b.height - s.height),
        Math.max(b.y, originY.value + event.translationY),
      );
    })
    .onEnd((event) => {
      const b = viewport.value;
      const s = size.value;
      const bottom = b.y + Math.max(0, b.height - s.height);
      const restingX = Math.min(
        b.x + Math.max(0, b.width - s.width),
        Math.max(b.x, x.value + event.velocityX * 0.04),
      );
      const restingY = Math.min(bottom, Math.max(b.y, y.value + event.velocityY * 0.04));
      x.value = withSpring(restingX, {
        damping: 20,
        stiffness: 180,
        mass: 0.8,
        overshootClamping: true,
        velocity: event.velocityX,
      });
      y.value = withSpring(restingY, {
        damping: 20,
        stiffness: 180,
        mass: 0.8,
        overshootClamping: true,
        velocity: event.velocityY,
      });
    });
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }],
  }));
  const selectionPan = Gesture.Pan()
    .enabled(mode === 'selecting')
    .minDistance(8)
    .activateAfterLongPress(areaHoldDurationMs)
    .onBegin((event) => {
      movingArea.value =
        !!area &&
        event.absoluteX >= area.x &&
        event.absoluteX <= area.x + area.width &&
        event.absoluteY >= area.y &&
        event.absoluteY <= area.y + area.height;
      selectionX.value = movingArea.value && area ? area.x : event.absoluteX;
      selectionY.value = movingArea.value && area ? area.y : event.absoluteY;
      selectionWidth.value = movingArea.value && area ? area.width : 0;
      selectionHeight.value = movingArea.value && area ? area.height : 0;
    })
    .onUpdate((event) => {
      if (movingArea.value) {
        selectionX.value = (area?.x ?? 0) + event.translationX;
        selectionY.value = (area?.y ?? 0) + event.translationY;
      } else {
        selectionWidth.value = event.absoluteX - selectionX.value;
        selectionHeight.value = event.absoluteY - selectionY.value;
      }
    })
    .onEnd(() => {
      const rect = {
        x: selectionX.value + Math.min(0, selectionWidth.value),
        y: selectionY.value + Math.min(0, selectionHeight.value),
        width: Math.abs(selectionWidth.value),
        height: Math.abs(selectionHeight.value),
      };
      if (rect.width >= 8 && rect.height >= 8) {
        scheduleOnRN(selectArea, rect, Date.now());
      }
    });
  const selectionTap = Gesture.Tap()
    .enabled(mode === 'selecting')
    .onEnd((event, success) => {
      if (!success) {
        return;
      }
      if (
        area &&
        event.absoluteX >= area.x &&
        event.absoluteX <= area.x + area.width &&
        event.absoluteY >= area.y &&
        event.absoluteY <= area.y + area.height
      ) {
        scheduleOnRN(finishArea);
      } else {
        scheduleOnRN(
          select,
          {
            x: event.absoluteX,
            y: event.absoluteY,
          },
          Date.now(),
        );
      }
    });
  const selectionGesture = Gesture.Race(selectionPan, selectionTap);
  const selectionStyle = useAnimatedStyle(() => ({
    left: selectionX.value + Math.min(0, selectionWidth.value),
    top: selectionY.value + Math.min(0, selectionHeight.value),
    width: Math.abs(selectionWidth.value),
    height: Math.abs(selectionHeight.value),
    opacity: Math.abs(selectionWidth.value) >= 8 && Math.abs(selectionHeight.value) >= 8 ? 1 : 0,
  }));

  return {
    pan,
    animatedStyle,
    selectionGesture,
    selectionStyle,
    selectionWidth,
    selectionHeight,
  };
}
