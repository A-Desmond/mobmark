import type React from 'react';
import { View } from 'react-native';
import type { MobmarkProviderProps, NativeSurfaceProps } from './types/provider.js';

declare function require(id: string): typeof import('./dev.js');

/** Mounts MobMark in development and renders children unchanged in production. */
export function MobmarkProvider(props: MobmarkProviderProps): React.JSX.Element {
  if (__DEV__) {
    const DevProvider = require('./dev.js').MobmarkProvider;
    return <DevProvider {...props} />;
  }

  return <>{props.children}</>;
}

/** Keeps MobMark available inside a React Native Modal during development. */
export function AnnotationModalLayer(props: NativeSurfaceProps): React.JSX.Element {
  if (__DEV__) {
    const DevLayer = require('./dev.js').AnnotationModalLayer;
    return <DevLayer {...props} />;
  }

  return <View style={{ flex: 1 }}>{props.children}</View>;
}

/** Keeps MobMark available inside a native sheet during development. */
export function AnnotationSheetLayer(props: NativeSurfaceProps): React.JSX.Element {
  if (__DEV__) {
    const DevLayer = require('./dev.js').AnnotationSheetLayer;
    return <DevLayer {...props} />;
  }

  return <View style={{ flex: 1 }}>{props.children}</View>;
}
