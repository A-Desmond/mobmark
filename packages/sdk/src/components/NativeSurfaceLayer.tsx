import { PenToolIcon } from '@solar-icons/react-native/bold/pen-tool';
import type React from 'react';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import {
  areaHoldDurationMs,
  ExpandedToolbarMenu,
  useToolbarMotion,
} from '../components/Toolbar.js';
import { ModalContext } from '../provider/ModalContext.js';
import { clampPoint, isBounds } from '../shared/geometry.js';
import { defaultAnnotationSettings } from '../state/settings.js';
import { floatingButtonColors } from '../theme/colors.js';
import { styles } from '../theme/styles.js';
import type { ComponentInfo, Point } from '../types/core.js';
import type { NativeSurfaceLayerProps, NativeSurfaceProps } from '../types/provider.js';
import { SelectionPreview } from './SelectionPreview.js';

/** Mount inside a host React Native Modal to keep the annotation control in that native window. */
export function AnnotationModalLayer(props: NativeSurfaceProps): React.JSX.Element {
  return <AnnotationNativeSurfaceLayer {...props} surface="modal" />;
}

/** Mount inside a native bottom sheet's React Native content, such as Expo UI's BottomSheetModal. */
export function AnnotationSheetLayer(props: NativeSurfaceProps): React.JSX.Element {
  return <AnnotationNativeSurfaceLayer {...props} surface="sheet" />;
}

function AnnotationNativeSurfaceLayer({
  children,
  onRequestClose,
  surface,
}: NativeSurfaceLayerProps): React.JSX.Element {
  const context = useContext(ModalContext);
  const isSheet = surface === 'sheet';
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === 'dark';
  const buttonColors = floatingButtonColors(dark);
  const menuMotion = useToolbarMotion(!!context?.expanded, 52, dark);
  const color = context?.color ?? defaultAnnotationSettings.color;
  const selectionSurface = useRef<React.ComponentRef<typeof View>>(null);
  const selectionOrigin = useRef<Point>({ x: 0, y: 0 });
  const [sheetSize, setSheetSize] = useState({ width: 0, height: 0 });
  const setRootRef = useRef(context?.setRoot);
  const setCaptureRootRef = useRef(context?.setCaptureRoot);
  useEffect(() => {
    setRootRef.current = context?.setRoot;
  }, [context]);
  useEffect(() => {
    setCaptureRootRef.current = context?.setCaptureRoot;
  }, [context]);
  const attachRoot = useCallback(
    (node: React.ComponentRef<typeof View> | null) => setRootRef.current?.(node),
    [],
  );
  const attachCaptureRoot = useCallback(
    (node: React.ComponentRef<typeof View> | null) => setCaptureRootRef.current?.(node),
    [],
  );
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const moving = useSharedValue(false);
  const floatingX = useSharedValue(isSheet ? 16 : width - insets.right - 68);
  const floatingY = useSharedValue(isSheet ? 12 : 76);
  const floatingOriginX = useSharedValue(0);
  const floatingOriginY = useSharedValue(0);
  const floatingSize = useSharedValue({ width: 52, height: 52 });
  const floatingBounds = useSharedValue(
    isSheet
      ? { x: 0, y: 0, width, height }
      : {
          x: insets.left,
          y: insets.top,
          width: width - insets.left - insets.right,
          height: height - insets.top - insets.bottom,
        },
  );
  useEffect(() => {
    const next = {
      width: context?.expanded ? 270 : 52,
      height: 52,
    };
    floatingSize.value = next;
    if (!isBounds(floatingBounds.value)) {
      return;
    }
    const clamped = clampPoint(
      {
        x: floatingX.value,
        y: floatingY.value,
      },
      floatingBounds.value,
      next,
    );
    floatingX.value = clamped.x;
    floatingY.value = clamped.y;
  }, [context?.expanded, floatingBounds, floatingSize, floatingX, floatingY]);
  useEffect(() => {
    // Native sheets can report a zero-sized layout before their presentation finishes.
    if (isSheet && (sheetSize.width <= 0 || sheetSize.height <= 0)) {
      return;
    }
    const next = isSheet
      ? {
          x: 0,
          y: 0,
          width: sheetSize.width,
          height: sheetSize.height,
        }
      : {
          x: insets.left,
          y: insets.top,
          width: width - insets.left - insets.right,
          height: height - insets.top - insets.bottom,
        };
    if (!isBounds(next)) {
      return;
    }
    floatingBounds.value = next;
    const clamped = clampPoint(
      {
        x: floatingX.value,
        y: floatingY.value,
      },
      next,
      floatingSize.value,
    );
    floatingX.value = clamped.x;
    floatingY.value = clamped.y;
  }, [
    isSheet,
    width,
    height,
    sheetSize.width,
    sheetSize.height,
    insets.left,
    insets.top,
    insets.right,
    insets.bottom,
    floatingBounds,
    floatingSize,
    floatingX,
    floatingY,
  ]);
  const withScreenPoint = (point: Point, use: (screenPoint: Point) => void): void => {
    if (!isSheet) {
      use(point);
      return;
    }
    const target = selectionSurface.current;
    if (!target) {
      return;
    }
    target.measureInWindow((x, y) => {
      // Reuse the gesture's window offset when drawing the mark in this sheet.
      selectionOrigin.current = { x, y };
      use({ x: x + point.x, y: y + point.y });
    });
  };
  const submitArea = (bounds: ComponentInfo['bounds'], startedAt: number): void => {
    withScreenPoint({ x: bounds.x, y: bounds.y }, (point) =>
      context?.selectArea(
        {
          ...bounds,
          ...point,
        },
        startedAt,
      ),
    );
  };
  const floatingPan = Gesture.Pan()
    .minDistance(2)
    .averageTouches(true)
    .onBegin(() => {
      cancelAnimation(floatingX);
      cancelAnimation(floatingY);
      floatingOriginX.value = floatingX.value;
      floatingOriginY.value = floatingY.value;
    })
    .onUpdate((event) => {
      const b = floatingBounds.value;
      floatingX.value = Math.min(
        b.x + Math.max(0, b.width - floatingSize.value.width),
        Math.max(b.x, floatingOriginX.value + event.translationX),
      );
      floatingY.value = Math.min(
        b.y + Math.max(0, b.height - floatingSize.value.height),
        Math.max(b.y, floatingOriginY.value + event.translationY),
      );
    })
    .onEnd((event) => {
      const b = floatingBounds.value;
      const s = floatingSize.value;
      const maxX = b.x + Math.max(0, b.width - s.width);
      const maxY = b.y + Math.max(0, b.height - s.height);
      const restingX = Math.min(maxX, Math.max(b.x, floatingX.value + event.velocityX * 0.04));
      const restingY = Math.min(maxY, Math.max(b.y, floatingY.value + event.velocityY * 0.04));
      floatingX.value = withSpring(restingX, {
        damping: 20,
        stiffness: 180,
        mass: 0.8,
        overshootClamping: true,
        velocity: event.velocityX,
      });
      floatingY.value = withSpring(restingY, {
        damping: 20,
        stiffness: 180,
        mass: 0.8,
        overshootClamping: true,
        velocity: event.velocityY,
      });
    });
  const floatingStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: floatingX.value }, { translateY: floatingY.value }],
  }));
  useEffect(() => {
    if (context?.mode !== 'selecting') {
      return;
    }
    startX.value = context.area?.x ?? 0;
    startY.value = context.area?.y ?? 0;
    dragX.value = context.area?.width ?? 0;
    dragY.value = context.area?.height ?? 0;
  }, [
    context?.mode,
    context?.area?.x,
    context?.area?.y,
    context?.area?.width,
    context?.area?.height,
    startX,
    startY,
    dragX,
    dragY,
  ]);
  const pan = Gesture.Pan()
    .minDistance(8)
    .activateAfterLongPress(areaHoldDurationMs)
    .onBegin((event) => {
      const area = context?.area;
      const touchX = isSheet ? event.x : event.absoluteX;
      const touchY = isSheet ? event.y : event.absoluteY;
      moving.value =
        !isSheet &&
        !!area &&
        touchX >= area.x &&
        touchX <= area.x + area.width &&
        touchY >= area.y &&
        touchY <= area.y + area.height;
      startX.value = moving.value && area ? area.x : touchX;
      startY.value = moving.value && area ? area.y : touchY;
      dragX.value = moving.value && area ? area.width : 0;
      dragY.value = moving.value && area ? area.height : 0;
    })
    .onUpdate((event) => {
      if (moving.value) {
        startX.value = (context?.area?.x ?? 0) + event.translationX;
        startY.value = (context?.area?.y ?? 0) + event.translationY;
      } else {
        dragX.value = (isSheet ? event.x : event.absoluteX) - startX.value;
        dragY.value = (isSheet ? event.y : event.absoluteY) - startY.value;
      }
    })
    .onEnd(() => {
      const bounds = {
        x: startX.value + Math.min(0, dragX.value),
        y: startY.value + Math.min(0, dragY.value),
        width: Math.abs(dragX.value),
        height: Math.abs(dragY.value),
      };
      if (context && bounds.width >= 8 && bounds.height >= 8) {
        scheduleOnRN(submitArea, bounds, Date.now());
      }
    });
  const onSelectionPress = (point: Point, startedAt: number): void => {
    const area = context?.area;
    if (!context) {
      return;
    }
    withScreenPoint(point, (screenPoint) => {
      if (
        area &&
        screenPoint.x >= area.x &&
        screenPoint.x <= area.x + area.width &&
        screenPoint.y >= area.y &&
        screenPoint.y <= area.y + area.height
      ) {
        context.finishArea();
      } else {
        context.select(screenPoint, startedAt).catch((error) => {
          console.warn('MobMark could not inspect this selection.', error);
        });
      }
    });
  };
  const tap = Gesture.Tap().onEnd((event, success) => {
    if (success) {
      scheduleOnRN(
        onSelectionPress,
        isSheet
          ? {
              x: event.x,
              y: event.y,
            }
          : {
              x: event.absoluteX,
              y: event.absoluteY,
            },
        Date.now(),
      );
    }
  });
  const selectionGesture = Gesture.Race(pan, tap);
  const rectStyle = useAnimatedStyle(() => ({
    left: startX.value + Math.min(0, dragX.value),
    top: startY.value + Math.min(0, dragY.value),
    width: Math.abs(dragX.value),
    height: Math.abs(dragY.value),
    opacity: Math.abs(dragX.value) >= 8 && Math.abs(dragY.value) >= 8 ? 1 : 0,
  }));
  useEffect(() => {
    if (context?.editing) {
      onRequestClose?.();
    }
  }, [context?.editing, onRequestClose]);
  const surfaceStyle = isSheet ? styles.sheetSurface : styles.root;
  return (
    <GestureHandlerRootView style={surfaceStyle}>
      <View
        collapsable={false}
        onLayout={
          isSheet
            ? (event) =>
                setSheetSize({
                  width: event.nativeEvent.layout.width,
                  height: event.nativeEvent.layout.height,
                })
            : undefined
        }
        ref={attachRoot}
        style={surfaceStyle}
      >
        <View collapsable={false} ref={attachCaptureRoot} style={surfaceStyle}>
          {children}
        </View>
        {context?.mode === 'selecting' && (
          <GestureDetector gesture={selectionGesture}>
            <View
              accessibilityLabel={`Tap a ${surface} component, or hold and drag to select an area`}
              collapsable={false}
              ref={selectionSurface}
              style={StyleSheet.absoluteFill}
            />
          </GestureDetector>
        )}
        {context?.mode === 'selecting' && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.selectionRect,
              {
                borderColor: color,
                backgroundColor: `${color}22`,
              },
              rectStyle,
            ]}
          />
        )}
        {context?.mode === 'inspecting' && (
          <Text pointerEvents="none" style={styles.message}>
            Inspecting component…
          </Text>
        )}
        {context?.mode === 'selecting' && !!context.error && (
          <Text pointerEvents="none" style={styles.message}>
            {context.error}
          </Text>
        )}
        {context?.preview && (
          <SelectionPreview {...context.preview} origin={selectionOrigin.current} />
        )}
        {context && !context.editing && !context.preview && (
          <GestureDetector gesture={floatingPan}>
            <Animated.View style={[styles.modalFloating, menuMotion.shellStyle, floatingStyle]}>
              <Animated.View
                accessibilityElementsHidden={!context.expanded}
                importantForAccessibility={context.expanded ? 'auto' : 'no-hide-descendants'}
                pointerEvents={context.expanded ? 'auto' : 'none'}
                style={[styles.menuOptionsLayer, menuMotion.optionsStyle]}
              >
                <View style={styles.menuRow}>
                  <ExpandedToolbarMenu
                    connected={context.connected}
                    copyStatus={context.copyStatus}
                    count={context.count}
                    onClose={() => menuMotion.press(context.collapseMenu)}
                    onCopy={context.copySaved}
                    onDelete={context.deleteSaved}
                    onSettings={context.openSettings}
                    onViewAll={context.openSaved}
                  />
                </View>
              </Animated.View>
              <Animated.View
                accessibilityElementsHidden={context.expanded}
                importantForAccessibility={context.expanded ? 'no-hide-descendants' : 'auto'}
                pointerEvents={context.expanded ? 'none' : 'auto'}
                style={[
                  styles.menuIconLayer,
                  { borderColor: buttonColors.border },
                  menuMotion.iconStyle,
                ]}
              >
                <Pressable
                  accessibilityLabel={`${context.area ? 'Confirm selected area' : 'Start component inspection'}${context.count ? `, ${context.count} saved annotations` : ''}`}
                  accessibilityRole="button"
                  onPress={() => menuMotion.press(context.startOrFinish)}
                  style={styles.menuIconTouch}
                >
                  <View pointerEvents="none" style={styles.menuGlyph}>
                    <PenToolIcon color={buttonColors.icon} size={24} />
                  </View>
                  {context.count > 0 && (
                    <View
                      style={[
                        styles.countBadge,
                        {
                          backgroundColor: context.color,
                        },
                      ]}
                    >
                      <Text style={styles.countBadgeText}>
                        {context.count > 99 ? '99+' : context.count}
                      </Text>
                    </View>
                  )}
                </Pressable>
              </Animated.View>
            </Animated.View>
          </GestureDetector>
        )}
      </View>
    </GestureHandlerRootView>
  );
}
