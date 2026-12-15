import type * as React from 'react';
import type { View } from 'react-native';
import type { ComponentInfo, InspectorAdapter, Point, ScreenshotAttachment } from './core.js';
import type { AnnotationPersistence } from './mcp.js';
import type { AnnotationColor } from './settings.js';

export interface MobmarkProviderProps {
  readonly children: React.ReactNode;
  readonly enabled?: boolean;
  readonly inspector?: InspectorAdapter;
  readonly persistence?: AnnotationPersistence;
}

/** @deprecated Use MobmarkProviderProps. */
export type AnnotationProviderProps = MobmarkProviderProps;

export type Draft = {
  component: ComponentInfo;
  feedback: string;
  sourcePending?: boolean;
  screenshot?: ScreenshotAttachment;
  annotationId?: string;
};
export type Snapshot = { uri: string; bounds: ComponentInfo['bounds'] };
export type CropRender = {
  uri: string;
  bounds: ComponentInfo['bounds'];
  selected: ComponentInfo['bounds'];
};
export type CopyStatus = 'idle' | 'copied' | 'sending' | 'retrying' | 'sent';
export type MeasurableTarget = {
  measureInWindow(callback: (x: number, y: number, width: number, height: number) => void): void;
};

export type SelectionPreviewProps = {
  bounds: ComponentInfo['bounds'];
  color: AnnotationColor;
  onLayout?: () => void;
};

export type ModalContextValue = {
  readonly mode: 'idle' | 'selecting' | 'inspecting';
  readonly count: number;
  readonly area: ComponentInfo['bounds'] | null;
  readonly error: string;
  readonly editing: boolean;
  readonly preview: SelectionPreviewProps | null;
  readonly expanded: boolean;
  readonly copyStatus: CopyStatus;
  readonly connected: boolean;
  readonly color: AnnotationColor;
  readonly startOrFinish: () => void;
  readonly cancelSelection: () => void;
  readonly openSaved: () => void;
  readonly openSettings: () => void;
  readonly copySaved: () => void;
  readonly deleteSaved: () => void;
  readonly collapseMenu: () => void;
  readonly select: (point: Point, startedAt?: number) => Promise<void>;
  readonly selectArea: (bounds: ComponentInfo['bounds'], startedAt?: number) => void;
  readonly finishArea: () => void;
  readonly setRoot: (root: React.ComponentRef<typeof View> | null) => void;
  readonly setCaptureRoot: (root: React.ComponentRef<typeof View> | null) => void;
};

export type ToolbarMenuProps = {
  readonly count: number;
  readonly copyStatus: CopyStatus;
  readonly connected: boolean;
  readonly onCopy: () => void;
  readonly onDelete: () => void;
  readonly onViewAll: () => void;
  readonly onSettings: () => void;
  readonly onClose: () => void;
};

export type NativeSurfaceProps = {
  readonly children: React.ReactNode;
  readonly onRequestClose?: () => void;
};
export type NativeSurfaceLayerProps = NativeSurfaceProps & { readonly surface: 'modal' | 'sheet' };
