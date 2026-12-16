import { PenToolIcon } from '@solar-icons/react-native/bold/pen-tool';
import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  DeviceEventEmitter,
  Image,
  Keyboard,
  Modal,
  NativeModules,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  SafeAreaInsetsContext,
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { releaseCapture } from 'react-native-view-shot';
import { scheduleOnRN } from 'react-native-worklets';
import { AnnotationEditor } from '../components/AnnotationEditor.js';
import { AnnotationList } from '../components/AnnotationList.js';
import { SelectionPreview } from '../components/SelectionPreview.js';
import { SettingsScreen } from '../components/SettingsScreen.js';
import { ExpandedToolbarMenu, useToolbarMotion } from '../components/Toolbar.js';
import { toMarkdown } from '../export/markdown.js';
import { useInspectionGestures } from '../hooks/useInspectionGestures.js';
import { useDeliveryRetry, useForeground, useMcpEvents } from '../hooks/useMcpSync.js';
import { useMetroDiscovery } from '../hooks/useMetroDiscovery.js';
import { usePersistence } from '../hooks/usePersistence.js';
import { useSavedConnection } from '../hooks/useSavedConnection.js';
import { takeSnapshot, useScreenshotCrop } from '../hooks/useScreenshotCrop.js';
import { inspectAreaPoints } from '../inspector/area-sampling.js';
import {
  lookupInspectedSource,
  ReactNativeInspector,
} from '../inspector/react-native-inspector.js';
import { resolveSourceAtPoint } from '../inspector/source-runtime.js';
import { ModalContext } from '../provider/ModalContext.js';
import { deviceName } from '../shared/device-name.js';
import { reportLatency } from '../shared/performance.js';
import { saveAnnotation } from '../state/annotations.js';
import { confirmCopyDelivery, pendingCopyDelivery } from '../state/copy-delivery.js';
import { editorState, selectionPreviewMs, transition } from '../state/session.js';
import {
  clearAfterConfirmedSend,
  defaultAnnotationSettings,
  normalizeAnnotationSettings,
} from '../state/settings.js';
import { deliverBatch, mergeConfirmation } from '../sync/delivery.js';
import { connectMcp, McpClient, newDeviceKey, probeMcp } from '../sync/mcp-client.js';
import { endpointFromMetroUrl } from '../sync/mcp-discovery.js';
import { darkSurfaces, floatingButtonColors } from '../theme/colors.js';
import { styles } from '../theme/styles.js';
import type { Annotation, ComponentInfo, Point } from '../types/core.js';
import type { McpConnection, RemoteAnnotation } from '../types/mcp.js';
import type { CopyStatus, Draft, MobmarkProviderProps, Snapshot } from '../types/provider.js';
import type { AnnotationSettings } from '../types/settings.js';

const releaseScreenshot = releaseCapture;
const sendingDevice = deviceName(Platform.OS, Platform.constants);
function metroScriptUrl(): unknown {
  const source = NativeModules.SourceCode as
    | {
        scriptURL?: unknown;
        getConstants?: () => {
          scriptURL?: unknown;
        };
      }
    | undefined;
  return source?.scriptURL ?? source?.getConstants?.()?.scriptURL;
}

/** Development-only UI. Import this module only from a guarded development entry. */
export function MobmarkProvider(props: MobmarkProviderProps): React.JSX.Element {
  const insets = React.useContext(SafeAreaInsetsContext);
  const content = (
    <GestureHandlerRootView style={styles.root}>
      <DevelopmentProvider {...props} />
    </GestureHandlerRootView>
  );
  return insets ? content : <SafeAreaProvider>{content}</SafeAreaProvider>;
}

function DevelopmentProvider({
  children,
  inspector: providedInspector,
  enabled = true,
  persistence,
}: MobmarkProviderProps): React.JSX.Element {
  const defaultInspector = useRef<ReactNativeInspector | null>(null);
  function getDefaultInspector() {
    defaultInspector.current ??= new ReactNativeInspector();
    return defaultInspector.current;
  }
  const inspector = providedInspector ?? getDefaultInspector();
  const content = useRef<React.ComponentRef<typeof View>>(null);
  const modalRoot = useRef<React.ComponentRef<typeof View> | null>(null);
  const modalCaptureRoot = useRef<React.ComponentRef<typeof View> | null>(null);
  const modalSnapshot = useRef<Snapshot | null>(null);
  const modalSelection = useRef(false);
  const { cropView, cropReady, cropRender, cropSnapshot } = useScreenshotCrop();
  const alive = useRef(true);
  const request = useRef(0);
  const selectionTiming = useRef<{
    id: number;
    kind: 'tap' | 'draw';
    startedAt: number;
  } | null>(null);
  const feedback = useRef<string | null>(null);
  const savingSince = useRef<number | null>(null);
  const [session, dispatch] = React.useReducer(transition, { mode: 'idle' });
  const mode = session.mode === 'editing' ? 'idle' : session.mode;
  const resumeSelection = useCallback(() => {
    dispatch({ type: 'CANCEL' });
    if (inspectionEnabled.current) {
      dispatch({ type: 'START_SELECTION' });
    }
  }, []);
  const [settings, setSettings] = useState<AnnotationSettings>(defaultAnnotationSettings);
  const [area, setArea] = useState<ComponentInfo['bounds'] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [markedId, setMarkedId] = useState<number | null>(null);
  const [previewedId, setPreviewedId] = useState<number | null>(null);
  const selectionId = session.mode === 'editing' && !session.annotationId ? request.current : null;
  const previewPending = selectionId !== null && selectionId !== previewedId;
  const editor = editorState(session, draft !== null, previewPending);
  const editorOpen = editor === 'open';
  const preview =
    session.mode === 'editing' && !editorOpen
      ? {
          bounds: session.component.bounds,
          color: settings.color,
          onLayout: () => {
            if (selectionId === request.current) {
              setMarkedId(selectionId);
            }
          },
        }
      : null;
  useEffect(() => {
    if (selectionId === null || markedId !== selectionId) {
      return;
    }
    const timing = selectionTiming.current;
    if (timing?.id === selectionId) {
      reportLatency(timing.kind, timing.startedAt);
    }
    const timer = setTimeout(() => {
      if (request.current === selectionId) {
        setPreviewedId(selectionId);
      }
    }, selectionPreviewMs);
    return () => clearTimeout(timer);
  }, [markedId, selectionId]);
  // Allow the toolbar to start moving before mounting the sheet's gesture tree.
  const [prepared, setPrepared] = useState(false);
  const activeEditor = editor !== 'unmounted';
  useEffect(() => {
    if (!activeEditor) {
      setPrepared(false);
      return;
    }
    const frame = requestAnimationFrame(() => setPrepared(true));
    return () => cancelAnimationFrame(frame);
  }, [activeEditor]);
  React.useLayoutEffect(() => {
    if (!editorOpen && savingSince.current !== null) {
      const start = savingSince.current;
      savingSince.current = null;
      reportLatency('save', start);
    }
  }, [editorOpen]);
  const [items, setItems] = useState<readonly Annotation[]>([]);
  const [connection, setConnection] = useState<McpConnection | null>(null);
  const [mcpReachable, setMcpReachable] = useState(false);
  const [editingConnection, setEditingConnection] = useState(false);
  const [endpointInput, setEndpointInput] = useState('');
  const endpointEdited = useRef(false);
  const [remote, setRemote] = useState<Readonly<Record<string, RemoteAnnotation>>>({});
  const [queuedIds, setQueuedIds] = useState<readonly string[]>([]);
  const [pendingDeletes, setPendingDeletes] = useState<readonly string[]>([]);
  const pendingDeletesRef = useRef<readonly string[]>([]);
  const syncProjectId = useRef<string | null>(null);
  const [revisions, setRevisions] = useState<Readonly<Record<string, number>>>({});
  const [mcpCursor, setMcpCursor] = useState(0);
  const [mcpMessage, setMcpMessage] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [autoConnect, setAutoConnect] = useState(true);
  const [deviceKeys, setDeviceKeys] = useState<Readonly<Record<string, string>>>({});
  const deviceKey = connection ? deviceKeys[connection.projectId] : undefined;
  const sessionId = useRef(`session_${Date.now()}_${Math.random().toString(36).slice(2)}`);
  const flushing = useRef(false);
  const mcpEpoch = useRef(0);
  const deferredCopyClears = useRef<{ id: string; revision: number }[]>([]);
  const deferredScreenshotRemovals = useRef<string[]>([]);
  const copyFeedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyDelivery = useRef<Readonly<Record<string, number>>>({});

  const revisionsRef = useRef<Readonly<Record<string, number>>>({});
  const itemsRef = useRef<readonly Annotation[]>([]);
  const submissionInFlight = useRef(false);
  const inspectionEnabled = useRef(false);
  const captureInFlight = useRef<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const [overlayPage, setOverlayPage] = useState<'list' | 'settings' | null>(null);
  const [showListImages, setShowListImages] = useState(false);
  const listOpen = overlayPage === 'list';
  const settingsOpen = overlayPage === 'settings';
  const settingsRef = useRef(settings);
  const [hostModalOpen, setHostModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ownedDraftUri = useRef<string | null>(null);

  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === 'dark';
  const buttonColors = floatingButtonColors(dark);
  const background = dark ? darkSurfaces.background : '#fff';
  const foreground = dark ? '#fff' : '#171717';
  let toolbarAccessibilityLabel = 'Annotation toolbar';
  if (mode === 'idle') {
    toolbarAccessibilityLabel = 'Start component inspection';
  } else if (area) {
    toolbarAccessibilityLabel = 'Confirm selected area';
  }
  if (items.length) {
    toolbarAccessibilityLabel += `, ${items.length} saved annotations`;
  }
  const menuMotion = useToolbarMotion(expanded, 48, dark);
  const overlayProgress = useSharedValue(0);
  const overlayStyle = useAnimatedStyle(() => ({
    opacity: overlayProgress.value,
    transform: [
      {
        translateY: interpolate(overlayProgress.value, [0, 1], [22, 0]),
      },
    ],
  }));
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(() => {
    revisionsRef.current = revisions;
  }, [revisions]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('mobmark:host-modal', (visible: boolean) =>
      setHostModalOpen(visible),
    );
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!draft) {
      submissionInFlight.current = false;
    }
  }, [draft]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current += 1;
      cropReady.current?.reject(new Error('Crop cancelled'));
      cropReady.current = null;
      if (modalSnapshot.current) {
        releaseCapture(modalSnapshot.current.uri);
      }
      if (ownedDraftUri.current) {
        releaseScreenshot(ownedDraftUri.current);
      }
      if (!persistence) {
        for (const item of itemsRef.current) {
          if (item.screenshot) {
            releaseScreenshot(item.screenshot.uri);
          }
        }
      }
    };
  }, [persistence, cropReady]);
  useEffect(
    () => () => {
      if (copyFeedbackTimer.current) {
        clearTimeout(copyFeedbackTimer.current);
      }
    },
    [],
  );
  const { ready: hydrated, write } = usePersistence(
    persistence,
    (saved) => {
      setDeviceKeys(saved.deviceKeys ?? {});
      sessionId.current = saved.sessionId;
      setItems(saved.items);
      setConnection(
        saved.connection
          ? {
              endpoint: saved.connection.endpoint,
              projectId: saved.connection.projectId,
            }
          : null,
      );
      setRemote(saved.remote);
      setQueuedIds(saved.queuedIds);
      setPendingDeletes(saved.pendingDeletes ?? []);
      pendingDeletesRef.current = saved.pendingDeletes ?? [];
      syncProjectId.current = saved.syncProjectId ?? saved.connection?.projectId ?? null;
      setRevisions(saved.revisions);
      setMcpCursor(saved.cursor);
      setEndpointInput(saved.connection?.endpoint ?? '');
      setSettings(normalizeAnnotationSettings(saved.settings));
      setAutoConnect(saved.autoConnect ?? true);
    },
    setMcpMessage,
  );
  // Without a persistence adapter, the connection alone is remembered so a reload reconnects.
  const connectionRestored = useSavedConnection(
    persistence === undefined,
    enabled,
    (saved) => {
      setDeviceKeys(saved.deviceKeys);
      sessionId.current = saved.sessionId;
      setConnection(saved.connection);
      syncProjectId.current = saved.syncProjectId;
      setEndpointInput(saved.connection?.endpoint ?? '');
      setAutoConnect(saved.autoConnect);
    },
    {
      autoConnect,
      connection,
      deviceKeys,
      sessionId: sessionId.current,
      syncProjectId: syncProjectId.current,
    },
  );
  const foregroundActive = useForeground();
  const canSync = foregroundActive && enabled && hydrated && connectionRestored && __DEV__;
  const syncController = useRef<AbortController | null>(null);
  useEffect(() => {
    syncController.current = canSync ? new AbortController() : null;
    if (!canSync) {
      setMcpReachable(false);
    }
    return () => {
      syncController.current?.abort();
      mcpEpoch.current += 1;
    };
  }, [canSync]);
  // Without a persistence adapter no local requests are kept, so following Metro to another
  // project loses nothing; with one, its saved requests belong to the project they came from.
  const canSwitchProject = !persistence;
  useMetroDiscovery({
    canSync,
    connected: connection !== null,
    autoConnect,
    canSwitchProject,
    candidate: endpointFromMetroUrl(metroScriptUrl()),
    endpointEdited,
    endpointInput,
    settingsOpen,
    syncProjectId,
    connect: (endpoint) => connectTo(endpoint, true),
    offer: (endpoint, message) => {
      setEndpointInput(endpoint);
      setMcpMessage(message);
    },
  });

  useEffect(() => {
    if (!write) {
      return;
    }
    const snapshot = {
      sessionId: sessionId.current,
      deviceKeys,
      items,
      connection,
      revisions,
      queuedIds,
      pendingDeletes,
      syncProjectId: syncProjectId.current,
      remote,
      cursor: mcpCursor,
      settings,
      autoConnect,
    };
    write(snapshot).catch(() => setMcpMessage('Could not save MobMark data locally.'));
  }, [
    write,
    deviceKeys,
    items,
    connection,
    revisions,
    queuedIds,
    pendingDeletes,
    remote,
    mcpCursor,
    settings,
    autoConnect,
  ]);
  useEffect(() => {
    if (!enabled) {
      feedback.current = null;
      selectionTiming.current = null;
      inspectionEnabled.current = false;
      request.current += 1;
      cropReady.current?.reject(new Error('Crop cancelled'));
      modalSelection.current = false;
      captureInFlight.current = null;
      setBusy(false);
      dispatch({ type: 'CANCEL' });
      setDraft(null);
      setExpanded(false);
      if (modalSnapshot.current) {
        releaseCapture(modalSnapshot.current.uri);
        modalSnapshot.current = null;
      }
      if (ownedDraftUri.current) {
        releaseScreenshot(ownedDraftUri.current);
        ownedDraftUri.current = null;
      }
    }
  }, [enabled, cropReady]);

  const { pan, animatedStyle, selectionGesture, selectionStyle, selectionWidth, selectionHeight } =
    useInspectionGestures({
      mode,
      area,
      expanded,
      selectArea,
      select,
      finishArea,
    });
  const clearModalSnapshot = useCallback(() => {
    if (modalSnapshot.current) {
      releaseCapture(modalSnapshot.current.uri);
      modalSnapshot.current = null;
    }
  }, []);
  const cancel = useCallback(() => {
    feedback.current = null;
    request.current += 1;
    if (__DEV__) {
      selectionTiming.current = null;
    }
    cropReady.current?.reject(new Error('Crop cancelled'));
    clearModalSnapshot();
    modalSelection.current = false;
    captureInFlight.current = null;
    setBusy(false);
    selectionWidth.value = 0;
    selectionHeight.value = 0;
    resumeSelection();
    setExpanded(inspectionEnabled.current);
    setArea(null);
    setDraft(null);
    setError('');
    if (ownedDraftUri.current) {
      releaseScreenshot(ownedDraftUri.current);
      ownedDraftUri.current = null;
    }
  }, [cropReady, clearModalSnapshot, selectionWidth, selectionHeight, resumeSelection]);
  useEffect(() => {
    if (!editorOpen && selectionId === null) {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      cancel();
      return true;
    });
    return () => subscription.remove();
  }, [editorOpen, selectionId, cancel]);

  function stopInspection(): void {
    inspectionEnabled.current = false;
    cancel();
  }
  function finishAreaSelection(id: number, resolved: ComponentInfo) {
    if (isCurrentSelection(id)) {
      setDraft((current) =>
        current && id === request.current
          ? { ...current, component: resolved, sourcePending: false }
          : current,
      );
    }
  }
  function finishArea(): void {
    if (!area) {
      return;
    }
    selectArea(area);
  }

  async function prepareModalSnapshot(id: number): Promise<void> {
    const root = modalCaptureRoot.current;
    if (!root) {
      return;
    }
    try {
      const snapshot = await takeSnapshot(root);
      if (!isCurrentSelection(id)) {
        releaseCapture(snapshot.uri);
        return;
      }
      clearModalSnapshot();
      modalSnapshot.current = snapshot;
    } catch {
      if (alive.current && id === request.current) {
        setError('Modal screenshot is unavailable. Your selection is preserved.');
      }
    }
  }

  function selectArea(bounds: ComponentInfo['bounds'], startedAt = Date.now()): void {
    if (bounds.width < 8 || bounds.height < 8) {
      return;
    }
    clearModalSnapshot();
    setError('');
    modalSelection.current = modalRoot.current !== null;
    setArea(null);
    const component: ComponentInfo = {
      name: 'Selected area',
      bounds,
      selectionMode: 'area',
    };
    const id = ++request.current;
    selectionTiming.current = { id, kind: 'draw', startedAt };
    dispatch({ type: 'START_INSPECTION', requestId: id });
    const insetX = Math.min(12, bounds.width / 4);
    const insetY = Math.min(12, bounds.height / 4);
    const points = [
      {
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
      },
      {
        x: bounds.x + insetX,
        y: bounds.y + insetY,
      },
      {
        x: bounds.x + bounds.width - insetX,
        y: bounds.y + insetY,
      },
      {
        x: bounds.x + insetX,
        y: bounds.y + bounds.height - insetY,
      },
      {
        x: bounds.x + bounds.width - insetX,
        y: bounds.y + bounds.height - insetY,
      },
    ];
    const root = modalCaptureRoot.current ?? modalRoot.current ?? content.current;
    const inspect = () => inspectAreaPoints((point) => inspector.inspectAtPoint(point), points);
    const snapshot = modalSelection.current ? prepareModalSnapshot(id) : null;
    const nativeInspection = snapshot ? inspect() : null;
    dispatch({ type: 'INSPECTED', requestId: id, component });
    (async () => {
      if (snapshot) {
        await snapshot;
      }
      if (!isCurrentSelection(id)) {
        return;
      }
      setDraft({
        component,
        feedback: '',
        sourcePending: true,
      });
      let resolved = component;
      try {
        if (!nativeInspection) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }
        if (!isCurrentSelection(id)) {
          return;
        }
        const results = await (nativeInspection ?? inspect());
        if (!isCurrentSelection(id)) {
          return;
        }

        resolved = withAreaSource(component, await areaSource(results, points, root));
      } catch {
        // The area remains usable without source metadata.
      }
      finishAreaSelection(id, resolved);
    })();
  }

  function startOrFinish(): void {
    if (mode === 'idle') {
      inspectionEnabled.current = true;
      setArea(null);
      selectionWidth.value = 0;
      selectionHeight.value = 0;
      resumeSelection();
      setExpanded(true);
      setError('');
    } else if (area) {
      finishArea();
    } else {
      stopInspection();
    }
  }

  function setModalRoot(root: React.ComponentRef<typeof View> | null): void {
    modalRoot.current = root;
    setHostModalOpen(root !== null);
    inspector.setHostRoot?.(root ? (modalCaptureRoot.current ?? root) : content.current);
  }

  function setModalCaptureRoot(root: React.ComponentRef<typeof View> | null): void {
    modalCaptureRoot.current = root;
    if (modalRoot.current) {
      inspector.setHostRoot?.(root ?? modalRoot.current);
    }
  }

  const setContentRoot = useCallback(
    (node: React.ComponentRef<typeof View> | null): void => {
      content.current = node;
      if (!modalRoot.current) {
        inspector.setHostRoot?.(node);
      }
    },
    [inspector],
  );
  const hostContent = useMemo(
    () => (
      <View collapsable={false} ref={setContentRoot} style={styles.root}>
        {children}
      </View>
    ),
    [children, setContentRoot],
  );

  function isCurrentSelection(id: number) {
    return alive.current && id === request.current;
  }
  async function select(point: Point, startedAt = Date.now()): Promise<void> {
    const id = ++request.current;
    selectionTiming.current = { id, kind: 'tap', startedAt };
    modalSelection.current = modalRoot.current !== null;
    dispatch({ type: 'START_INSPECTION', requestId: id });
    setError('');
    const root = modalCaptureRoot.current ?? modalRoot.current ?? content.current;
    try {
      // Inspect in parallel with the native capture so the mark appears as soon
      // as we know the bounds. The editor waits for both capture and preview.
      const snapshot = modalSelection.current ? prepareModalSnapshot(id) : null;
      if (!isCurrentSelection(id)) {
        return;
      }
      const result = await inspector.inspectAtPoint(point);
      if (!isCurrentSelection(id)) {
        return;
      }
      if (!result.ok) {
        failedSelection(id, `Selection ${result.reason}. Tap another component.`);
        return;
      }
      setArea(null);
      dispatch({
        type: 'INSPECTED',
        requestId: id,
        component: result.component,
      });
      if (snapshot) {
        await snapshot;
      }
      if (!isCurrentSelection(id)) {
        return;
      }
      setDraft({
        component: {
          ...result.component,
          selectionMode: result.component.selectedText ? 'text' : 'elements',
        },
        feedback: '',
        sourcePending: !result.component.source,
      });
      if (!result.component.source) {
        const sourceTask = lookupInspectedSource(result) ?? resolveSourceAtPoint(root, point);
        sourceTask
          .catch(() => null)
          .then((source) => {
            if (!isCurrentSelection(id)) {
              return;
            }
            setDraft((current) =>
              current && id === request.current
                ? {
                    ...current,
                    component: source
                      ? {
                          ...current.component,
                          source,
                        }
                      : current.component,
                    sourcePending: false,
                  }
                : current,
            );
          });
      }
    } catch {
      failedSelection(id, 'Inspection unavailable. Try again.');
    }
  }

  function failedSelection(id: number, message: string) {
    if (!isCurrentSelection(id)) {
      return;
    }
    request.current += 1;
    clearModalSnapshot();
    modalSelection.current = false;
    selectionTiming.current = null;
    setError(message);
    setDraft(null);
    resumeSelection();
  }

  async function captureSelection(bounds: ComponentInfo['bounds']) {
    const modal = modalSnapshot.current;
    if (modal) {
      return cropSnapshot(modal, bounds);
    }
    const root = content.current;
    if (!root) {
      throw new Error('Screenshot capture root is unavailable.');
    }
    const snapshot = await takeSnapshot(root);
    try {
      return await cropSnapshot(snapshot, bounds);
    } finally {
      releaseCapture(snapshot.uri);
    }
  }
  function finishCapture(id: number) {
    if (captureInFlight.current === id) {
      captureInFlight.current = null;
      if (alive.current) {
        setBusy(false);
      }
    }
  }
  async function capture(): Promise<void> {
    if (!draft || captureInFlight.current !== null) {
      return;
    }
    if (modalSelection.current && !modalSnapshot.current) {
      setError('Modal screenshot is unavailable. Reselect the area to try again.');
      return;
    }
    const id = request.current;
    captureInFlight.current = id;
    setBusy(true);
    setError('');
    try {
      const uri = await captureSelection(draft.component.bounds);
      if (!isCurrentSelection(id)) {
        releaseScreenshot(uri);
        return;
      }
      if (ownedDraftUri.current) {
        releaseScreenshot(ownedDraftUri.current);
      }
      ownedDraftUri.current = uri;
      setDraft((current) =>
        current
          ? {
              ...current,
              screenshot: {
                uri,
                mimeType: 'image/png',
              },
            }
          : null,
      );
    } catch {
      if (alive.current && id === request.current) {
        setError('Screenshot failed. Your feedback is preserved.');
      }
    } finally {
      finishCapture(id);
    }
  }

  function releaseReplacedScreenshot(
    existing: Annotation | undefined,
    screenshot: Draft['screenshot'],
  ) {
    if (existing?.screenshot?.uri && existing.screenshot.uri !== screenshot?.uri) {
      if (flushing.current) {
        deferredScreenshotRemovals.current.push(existing.screenshot.uri);
      } else {
        releaseSavedScreenshot(existing.screenshot.uri);
      }
    }
  }
  async function retainScreenshot(
    screenshot: Draft['screenshot'],
    existing: Annotation | undefined,
    annotationId: string,
  ) {
    if (!(screenshot && persistence) || screenshot.uri === existing?.screenshot?.uri) {
      return screenshot;
    }
    const durableUri = await persistence.retainScreenshot(screenshot.uri, annotationId);
    releaseScreenshot(screenshot.uri);
    return { ...screenshot, uri: durableUri };
  }
  async function save(): Promise<void> {
    if (submissionInFlight.current) {
      return;
    }
    const startedAt = Date.now();
    const text = (feedback.current ?? draft?.feedback ?? '').trim();
    if (text.length > 20_000) {
      setError('Shorten feedback to 20,000 characters.');
      return;
    }
    if (draft?.sourcePending) {
      setError('Finding the source file. Please wait.');
      return;
    }
    if (!draft || busy || !text) {
      setError('Enter feedback before saving.');
      return;
    }
    submissionInFlight.current = true;
    const existing = items.find((item) => item.id === draft.annotationId);
    const annotationId = existing?.id ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let screenshot = draft.screenshot;
    try {
      screenshot = await retainScreenshot(screenshot, existing, annotationId);
    } catch {
      submissionInFlight.current = false;
      setError('Could not save screenshot locally. Try again.');
      return;
    }
    const next: Annotation = {
      id: annotationId,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      component: draft.component,
      feedback: text,
      ...(screenshot ? { screenshot } : {}),
    };
    releaseReplacedScreenshot(existing, screenshot);
    if (!screenshot) {
      savingSince.current = startedAt;
    }
    feedback.current = null;
    selectionTiming.current = null;
    request.current += 1;
    setRevisions((current) => ({
      ...current,
      [next.id]: (current[next.id] ?? 0) + 1,
    }));
    setItems((current) => saveAnnotation(current, next));
    clearModalSnapshot();
    modalSelection.current = false;
    ownedDraftUri.current = null;
    selectionWidth.value = 0;
    selectionHeight.value = 0;
    setArea(null);
    setDraft(null);
    resumeSelection();
    setExpanded(inspectionEnabled.current);
    setError('');
  }

  function removeScreenshot(): void {
    if (!draft) {
      return;
    }
    if (ownedDraftUri.current) {
      releaseScreenshot(ownedDraftUri.current);
      ownedDraftUri.current = null;
    }
    const { screenshot: _removed, ...withoutScreenshot } = draft;
    setDraft(withoutScreenshot);
  }

  const showCopyResult = useCallback((status: 'copied' | 'sent'): void => {
    if (copyFeedbackTimer.current) {
      clearTimeout(copyFeedbackTimer.current);
    }
    setCopyStatus(status);
    copyFeedbackTimer.current = setTimeout(() => {
      setCopyStatus('idle');
      copyFeedbackTimer.current = null;
    }, 3000);
  }, []);

  function clearCopied(
    copiedRevisions: { id: string; revision: number }[],
    pending: Readonly<Record<string, number>>,
  ) {
    for (const { id, revision } of copiedRevisions) {
      if (pending[id] !== undefined) {
        continue;
      }
      if ((revisionsRef.current[id] ?? 1) !== revision) {
        continue;
      }
      if (flushing.current) {
        deferredCopyClears.current.push({
          id,
          revision,
        });
      } else {
        clearLocalCopy(id);
      }
    }
  }
  async function copy(annotations: readonly Annotation[]): Promise<void> {
    const copiedRevisions = annotations.map((item) => ({
      id: item.id,
      revision: revisionsRef.current[item.id] ?? 1,
    }));
    try {
      await Clipboard.setStringAsync(toMarkdown(annotations, settings.outputFormat));
      setError('');
      if (copyFeedbackTimer.current) {
        clearTimeout(copyFeedbackTimer.current);
      }
      copyFeedbackTimer.current = null;
      const pending = connection
        ? pendingCopyDelivery(annotations, revisionsRef.current, remote)
        : {};
      copyDelivery.current = pending;
      if (Object.keys(pending).length) {
        setCopyStatus('sending');
        setQueuedIds((current) => [...new Set([...current, ...Object.keys(pending)])]);
      } else {
        showCopyResult(connection ? 'sent' : 'copied');
      }
      if (settings.clearAfterCopyOrSend) {
        clearCopied(copiedRevisions, pending);
      }
    } catch {
      if (copyFeedbackTimer.current) {
        clearTimeout(copyFeedbackTimer.current);
      }
      copyFeedbackTimer.current = null;
      setCopyStatus('idle');
      setError('Clipboard write failed.');
    }
  }

  function removeItem(item: Annotation): void {
    if (copyDelivery.current[item.id] !== undefined) {
      const next = {
        ...copyDelivery.current,
      };
      delete next[item.id];
      copyDelivery.current = next;
      if (!Object.keys(next).length) {
        showCopyResult('copied');
      }
    }
    if (item.screenshot) {
      if (flushing.current) {
        deferredScreenshotRemovals.current.push(item.screenshot.uri);
      } else {
        releaseSavedScreenshot(item.screenshot.uri);
      }
    }
    setRevisions((current) => {
      const next = { ...current };
      delete next[item.id];
      return next;
    });
    // A send may be in flight even if it has not appeared in `remote` yet.
    // Keep a durable tombstone until DELETE succeeds.
    if (syncProjectId.current && !pendingDeletesRef.current.includes(item.id)) {
      pendingDeletesRef.current = [...pendingDeletesRef.current, item.id];
    }
    if (connection) {
      syncProjectId.current = connection.projectId;
    }
    setPendingDeletes(pendingDeletesRef.current);
    itemsRef.current = itemsRef.current.filter((entry) => entry.id !== item.id);
    setQueuedIds((current) => current.filter((id) => id !== item.id));
    setItems((current) => current.filter((entry) => entry.id !== item.id));
  }

  function removeSavedScreenshot(item: Annotation): void {
    const uri = item.screenshot?.uri;
    if (!uri) {
      return;
    }
    Alert.alert(
      'Remove screenshot?',
      'The note stays. A screenshot already sent to MCP stays there too.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            const current = itemsRef.current.find((entry) => entry.id === item.id);
            if (current?.screenshot?.uri !== uri) {
              return;
            }
            const { screenshot: _removed, ...withoutScreenshot } = current;
            itemsRef.current = itemsRef.current.map((entry) =>
              entry.id === item.id ? withoutScreenshot : entry,
            );
            setItems((entries) =>
              entries.map((entry) =>
                entry.id === item.id && entry.screenshot?.uri === uri ? withoutScreenshot : entry,
              ),
            );
            const revision = (revisionsRef.current[item.id] ?? 1) + 1;
            revisionsRef.current = {
              ...revisionsRef.current,
              [item.id]: revision,
            };
            setRevisions((values) => ({
              ...values,
              [item.id]: Math.max(values[item.id] ?? 1, revision),
            }));
            if (flushing.current) {
              deferredScreenshotRemovals.current.push(uri);
            } else {
              releaseSavedScreenshot(uri);
            }
          },
        },
      ],
    );
  }

  const releaseSavedScreenshot = useCallback(
    (uri: string): void => {
      if (persistence) {
        persistence
          .removeScreenshot(uri)
          .catch(() => setError('Could not remove screenshot file.'));
      } else {
        releaseScreenshot(uri);
      }
    },
    [persistence],
  );

  function remove(item: Annotation): void {
    Alert.alert('Delete annotation?', 'This removes its local screenshot too.', [
      {
        text: 'Cancel',
        style: 'cancel',
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => removeItem(item),
      },
    ]);
  }

  function deleteSaved(): void {
    if (!items.length) {
      return;
    }
    Alert.alert('Clear all?', 'Delete all annotations and local screenshots?', [
      {
        text: 'Cancel',
        style: 'cancel',
      },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => items.forEach(removeItem),
      },
    ]);
  }

  function copySaved(): void {
    if (items.length) {
      copy(items);
    }
  }

  function openSaved(): void {
    cancelAnimation(overlayProgress);
    overlayProgress.value = 0;
    setShowListImages(false);
    setOverlayPage('list');
  }

  function openSettings(): void {
    if (!overlayPage) {
      cancelAnimation(overlayProgress);
      overlayProgress.value = 0;
    }
    setOverlayPage('settings');
  }

  function openMcpSetupFromList(): void {
    openSettings();
  }

  function animateOverlayOpen(): void {
    overlayProgress.value = withTiming(
      1,
      {
        duration: 180,
        easing: Easing.out(Easing.cubic),
      },
      (finished) => {
        if (finished) {
          scheduleOnRN(setShowListImages, true);
        }
      },
    );
  }

  function closeOverlay(): void {
    Keyboard.dismiss();
    overlayProgress.value = withTiming(
      0,
      {
        duration: 140,
        easing: Easing.in(Easing.cubic),
      },
      (finished) => {
        if (finished) {
          scheduleOnRN(setOverlayPage, null);
        }
      },
    );
  }

  // Sync state belongs to one project; connecting to another starts it afresh.
  function switchSyncProject(projectId: string): void {
    if (syncProjectId.current && syncProjectId.current !== projectId) {
      setRemote({});
      setQueuedIds([]);
      setPendingDeletes([]);
      pendingDeletesRef.current = [];
      setMcpCursor(0);
    }
    syncProjectId.current = projectId;
  }

  // A background attempt stays silent and retries; Settings offers the server it finds.
  function reportConnectFailure(cause: unknown, quiet: boolean, signal: AbortSignal): void {
    if (signal.aborted) {
      setMcpMessage('');
    } else if (!quiet) {
      setMcpMessage(cause instanceof Error ? cause.message : 'Connection failed.');
    }
  }

  // Prefer the address Metro points to now, and fall back to the saved one.
  function reachConnection(
    connection: McpConnection,
    candidate: string | false | null,
    signal: AbortSignal,
  ): Promise<McpConnection> {
    const verifySaved = () => connectMcp(connection.endpoint, connection.projectId, 2500, signal);
    return candidate && candidate !== connection.endpoint
      ? connectMcp(candidate, connection.projectId, 2500, signal).catch(verifySaved)
      : verifySaved();
  }

  // A remembered connection may be for another checkout: follow Metro to the current one.
  // Returns false when Metro serves the same project, so the saved connection is checked instead.
  async function followMetroProject(
    candidate: string | false | null,
    projectId: string,
    signal: AbortSignal,
  ): Promise<boolean> {
    if (!(canSwitchProject && candidate)) {
      return false;
    }
    const found = await probeMcp(candidate, 2500, signal).catch(() => null);
    if (!found || found === projectId) {
      return false;
    }
    if (await connectTo(candidate, true)) {
      return true;
    }
    throw new Error('MobMark server not ready');
  }

  async function connectToMcp(): Promise<void> {
    await connectTo(endpointInput, false);
  }

  /** Connects and returns whether it did. A quiet attempt runs in the background without messages. */
  async function connectTo(endpoint: string, quiet: boolean): Promise<boolean> {
    const signal = syncController.current?.signal;
    if (connecting || !signal || signal.aborted) {
      return false;
    }
    setConnecting(true);
    if (!quiet) {
      setMcpMessage('Connecting…');
    }
    try {
      const next = await connectMcp(endpoint, undefined, 15_000, signal);
      const key = deviceKeys[next.projectId] ?? (await newDeviceKey(next, signal));
      await new McpClient(next, sessionId.current, key).verifySession(signal);
      // The person may have started typing another address while this ran in the background.
      if (signal.aborted || (quiet && endpointEdited.current)) {
        return false;
      }
      mcpEpoch.current += 1;
      setDeviceKeys((keys) => ({
        ...keys,
        [next.projectId]: key,
      }));
      switchSyncProject(next.projectId);
      setConnection(next);
      setEndpointInput(next.endpoint);
      setAutoConnect(true);
      setMcpReachable(true);
      setEditingConnection(false);
      setMcpMessage('');
      return true;
    } catch (cause) {
      reportConnectFailure(cause, quiet, signal);
      return false;
    } finally {
      setConnecting(false);
    }
  }

  function disconnectMcp(): void {
    mcpEpoch.current += 1;
    if (Object.keys(copyDelivery.current).length) {
      showCopyResult('copied');
    }
    copyDelivery.current = {};
    setConnection(null);
    setAutoConnect(false);
    setMcpReachable(false);
    setEditingConnection(false);
    setRemote({});
    setQueuedIds([]);
    setMcpCursor(0);
    setMcpMessage('');
  }

  const clearLocalCopy = useCallback(
    (annotationId: string): void => {
      const local = itemsRef.current.find((item) => item.id === annotationId);
      if (!local) {
        return;
      }
      itemsRef.current = itemsRef.current.filter((item) => item.id !== annotationId);
      setItems((current) => current.filter((item) => item.id !== annotationId));
      setQueuedIds((current) => current.filter((id) => id !== annotationId));
      setRevisions((current) => {
        const next = {
          ...current,
        };
        delete next[annotationId];
        return next;
      });
      setRemote((current) => {
        const next = {
          ...current,
        };
        delete next[annotationId];
        return next;
      });

      if (local.screenshot) {
        if (persistence) {
          persistence
            .removeScreenshot(local.screenshot.uri)
            .catch(() =>
              setMcpMessage('Request cleared, but its local screenshot could not be removed.'),
            );
        } else {
          releaseScreenshot(local.screenshot.uri);
        }
      }
    },
    [persistence],
  );

  const client = useMemo(
    () =>
      connection && deviceKey && canSync && mcpReachable
        ? new McpClient(connection, sessionId.current, deviceKey, sendingDevice)
        : null,
    [connection, deviceKey, canSync, mcpReachable],
  );
  useMcpEvents({
    client,
    cursor: mcpCursor,
    setCursor: setMcpCursor,
    setRemote,
    itemsRef,
    setReachable: setMcpReachable,
    onFailure: async (signal) => {
      if (!(connection && canSync)) {
        return;
      }
      const epoch = mcpEpoch.current;
      const candidate = !endpointEdited.current && endpointFromMetroUrl(metroScriptUrl());
      if (await followMetroProject(candidate, connection.projectId, signal)) {
        return;
      }
      const verified = await reachConnection(connection, candidate, signal);
      if (epoch !== mcpEpoch.current || !alive.current) {
        return;
      }
      const key = deviceKey ?? (await newDeviceKey(verified, signal));
      if (epoch !== mcpEpoch.current) {
        return;
      }
      await new McpClient(verified, sessionId.current, key).verifySession(signal);
      if (epoch !== mcpEpoch.current || !alive.current) {
        return;
      }
      if (!deviceKey) {
        setDeviceKeys((keys) => ({
          ...keys,
          [verified.projectId]: key,
        }));
      }
      setMcpReachable(true);
      if (verified.endpoint !== connection.endpoint) {
        setConnection(verified);
        setEndpointInput(verified.endpoint);
      }
    },
    needsVerification: !!connection && canSync && !client,
  });
  const syncMcp = useCallback(async (): Promise<boolean> => {
    const signal = syncController.current?.signal;
    if (!(client && signal) || signal.aborted || flushing.current) {
      return true;
    }
    flushing.current = true;
    const epoch = mcpEpoch.current;

    try {
      const rejected = (id: string, message: string) => {
        if (epoch !== mcpEpoch.current) {
          return;
        }
        setError(`MCP rejected an annotation. ${message}`);
        setMcpMessage(message);
        setCopyStatus('idle');
        setQueuedIds((ids) => ids.filter((value) => value !== id));
        pendingDeletesRef.current = pendingDeletesRef.current.filter((value) => value !== id);
        setPendingDeletes(pendingDeletesRef.current);
      };
      const retryDeletes = await deliverBatch(
        pendingDeletes,
        async (id) => {
          if (epoch !== mcpEpoch.current) {
            return;
          }
          await client.delete(id, signal);
          if (epoch !== mcpEpoch.current) {
            return;
          }
          pendingDeletesRef.current = pendingDeletesRef.current.filter((value) => value !== id);
          setPendingDeletes((current) => current.filter((value) => value !== id));
          setRemote((current) => {
            const next = {
              ...current,
            };
            delete next[id];
            return next;
          });
        },
        rejected,
      );
      function dropMissingUpload(id: string) {
        setQueuedIds((current) => current.filter((value) => value !== id));
        if (copyDelivery.current[id] !== undefined) {
          const next = {
            ...copyDelivery.current,
          };
          delete next[id];
          copyDelivery.current = next;
          if (!Object.keys(next).length) {
            showCopyResult('copied');
          }
        }
      }
      function confirmDelivery(id: string, revision: number) {
        const nextCopyDelivery = confirmCopyDelivery(copyDelivery.current, id, revision);
        if (nextCopyDelivery !== copyDelivery.current) {
          copyDelivery.current = nextCopyDelivery;
          if (!Object.keys(nextCopyDelivery).length) {
            showCopyResult('sent');
          }
        }
      }
      function skipUpload(id: string) {
        return epoch !== mcpEpoch.current || pendingDeletesRef.current.includes(id);
      }
      const retryUploads = await deliverBatch(
        queuedIds,
        async (id) => {
          if (skipUpload(id)) {
            return;
          }
          const item = itemsRef.current.find((value) => value.id === id);
          if (!item) {
            dropMissingUpload(id);
            return;
          }
          const sentRevision = revisionsRef.current[id] ?? 1;
          const result = await client.send(item, sentRevision, undefined, signal);
          if (skipUpload(id)) {
            return;
          }
          confirmDelivery(id, result.revision);
          const latestRevision = revisionsRef.current[id] ?? sentRevision;
          if (clearAfterConfirmedSend(settingsRef.current, sentRevision, latestRevision)) {
            clearLocalCopy(id);
          } else {
            setRemote((current) => mergeConfirmation(current, result));
            setQueuedIds((current) =>
              latestRevision === sentRevision ? current.filter((value) => value !== id) : current,
            );
          }
        },
        rejected,
      );
      if (retryUploads && epoch === mcpEpoch.current) {
        setCopyStatus('retrying');
      }
      return retryDeletes || retryUploads;
    } finally {
      flushing.current = false;
      const pending = deferredCopyClears.current;
      deferredCopyClears.current = [];
      for (const { id, revision } of pending) {
        if ((revisionsRef.current[id] ?? 1) === revision) {
          clearLocalCopy(id);
        }
      }
      const screenshots = deferredScreenshotRemovals.current;
      deferredScreenshotRemovals.current = [];
      for (const uri of screenshots) {
        releaseSavedScreenshot(uri);
      }
    }
  }, [client, pendingDeletes, queuedIds, clearLocalCopy, showCopyResult, releaseSavedScreenshot]);
  useDeliveryRetry(client !== null && !!(pendingDeletes.length || queuedIds.length), syncMcp);

  function renderCrop() {
    return (
      <>
        {cropRender && (
          <View
            collapsable={false}
            pointerEvents="none"
            ref={cropView}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: cropRender.selected.width,
              height: cropRender.selected.height,
              overflow: 'hidden',
            }}
          >
            <Image
              onError={() =>
                cropReady.current?.reject(new Error('Captured image could not be loaded'))
              }
              onLoad={() => cropReady.current?.resolve()}
              resizeMode="stretch"
              source={{
                uri: cropRender.uri,
              }}
              style={{
                position: 'absolute',
                left: cropRender.bounds.x - cropRender.selected.x,
                top: cropRender.bounds.y - cropRender.selected.y,
                width: cropRender.bounds.width,
                height: cropRender.bounds.height,
              }}
            />
          </View>
        )}
      </>
    );
  }
  function renderSelection() {
    return (
      <>
        {preview && !(modalSelection.current && modalRoot.current) && (
          <SelectionPreview {...preview} />
        )}
        {!preview && editorOpen && draft && (
          <SelectionPreview bounds={draft.component.bounds} color={settings.color} />
        )}
        {!(editorOpen || hostModalOpen) && (mode === 'selecting' || mode === 'inspecting') && (
          <GestureDetector gesture={selectionGesture}>
            <View
              accessibilityLabel="Tap a component, or hold and drag to select an area"
              collapsable={false}
              style={StyleSheet.absoluteFill}
            />
          </GestureDetector>
        )}
        {!hostModalOpen && mode === 'selecting' && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.selectionRect,
              {
                borderColor: settings.color,
                backgroundColor: `${settings.color}22`,
              },
              selectionStyle,
            ]}
          />
        )}
      </>
    );
  }
  function renderToolbar() {
    return (
      <>
        {!(hostModalOpen || editorOpen || preview) && mode !== 'inspecting' && (
          <GestureDetector gesture={pan}>
            <Animated.View style={[styles.toolbar, menuMotion.shellStyle, animatedStyle]}>
              <Animated.View
                accessibilityElementsHidden={!expanded}
                importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
                pointerEvents={expanded ? 'auto' : 'none'}
                style={[styles.menuOptionsLayer, menuMotion.optionsStyle]}
              >
                <View style={styles.menuRow}>
                  <ExpandedToolbarMenu
                    connected={connection !== null && mcpReachable}
                    copyStatus={copyStatus}
                    count={items.length}
                    onClose={() => menuMotion.press(stopInspection)}
                    onCopy={copySaved}
                    onDelete={deleteSaved}
                    onSettings={openSettings}
                    onViewAll={openSaved}
                  />
                </View>
              </Animated.View>
              <Animated.View
                accessibilityElementsHidden={expanded}
                importantForAccessibility={expanded ? 'no-hide-descendants' : 'auto'}
                pointerEvents={expanded ? 'none' : 'auto'}
                style={[
                  styles.menuIconLayer,
                  { borderColor: buttonColors.border },
                  menuMotion.iconStyle,
                ]}
              >
                <Pressable
                  accessibilityLabel={toolbarAccessibilityLabel}
                  accessibilityRole="button"
                  onPress={() => menuMotion.press(startOrFinish)}
                  style={styles.menuIconTouch}
                >
                  <View pointerEvents="none" style={styles.menuGlyph}>
                    <PenToolIcon color={buttonColors.icon} size={24} />
                  </View>
                  {items.length > 0 && (
                    <View
                      style={[
                        styles.countBadge,
                        {
                          backgroundColor: settings.color,
                        },
                      ]}
                    >
                      <Text style={styles.countBadgeText}>
                        {items.length > 99 ? '99+' : items.length}
                      </Text>
                    </View>
                  )}
                </Pressable>
              </Animated.View>
            </Animated.View>
          </GestureDetector>
        )}
      </>
    );
  }
  function renderEditor() {
    return (
      <>
        {!!error && !draft && <Text style={styles.message}>{error}</Text>}
        {(editorOpen || (activeEditor && prepared)) && (
          <AnnotationEditor
            background={background}
            busy={busy}
            cancel={cancel}
            capture={capture}
            dark={dark}
            draft={draft}
            error={error}
            feedback={feedback}
            foreground={foreground}
            onOpened={() => {
              const timing = selectionTiming.current;
              if (!timing || timing.id !== request.current) {
                return;
              }
              selectionTiming.current = null;
              reportLatency('editor', timing.startedAt);
            }}
            open={editorOpen}
            removeScreenshot={removeScreenshot}
            save={save}
          />
        )}
      </>
    );
  }
  function renderOverlay() {
    return (
      <Modal
        animationType="none"
        onRequestClose={closeOverlay}
        onShow={animateOverlayOpen}
        visible={overlayPage !== null}
      >
        <View
          style={[
            styles.overlayPage,
            {
              backgroundColor: dark ? darkSurfaces.background : '#f3f5f8',
            },
          ]}
        >
          <Animated.View style={[styles.overlayPage, overlayStyle]}>
            {listOpen && (
              <AnnotationList
                closeOverlay={closeOverlay}
                connection={connection}
                copy={copy}
                copyStatus={copyStatus}
                dark={dark}
                deleteSaved={deleteSaved}
                error={error}
                foreground={foreground}
                insets={insets}
                items={items}
                openMcpSetupFromList={openMcpSetupFromList}
                remote={remote}
                remove={remove}
                removeSavedScreenshot={removeSavedScreenshot}
                revisions={revisions}
                setDraft={(next) => {
                  feedback.current = null;
                  setDraft(next);
                }}
                setOverlayPage={setOverlayPage}
                showListImages={showListImages}
              />
            )}
            {settingsOpen && (
              <SettingsScreen
                closeOverlay={closeOverlay}
                connecting={connecting}
                connection={connection}
                connectToMcp={connectToMcp}
                dark={dark}
                disconnectMcp={disconnectMcp}
                editingConnection={editingConnection}
                endpointEdited={endpointEdited}
                endpointInput={endpointInput}
                foreground={foreground}
                insets={insets}
                mcpMessage={mcpMessage}
                mcpReachable={mcpReachable}
                setEditingConnection={setEditingConnection}
                setEndpointInput={setEndpointInput}
                setSettings={setSettings}
                settings={settings}
              />
            )}
          </Animated.View>
        </View>
      </Modal>
    );
  }
  return (
    <ModalContext.Provider
      value={{
        mode,
        count: items.length,
        area,
        error,
        editing: editorOpen,
        preview: modalSelection.current ? preview : null,
        expanded,
        copyStatus,
        connected: connection !== null && mcpReachable,
        color: settings.color,
        startOrFinish,
        cancelSelection: cancel,
        openSaved,
        openSettings,
        copySaved,
        deleteSaved,
        collapseMenu: stopInspection,
        select,
        selectArea,
        finishArea,
        setRoot: setModalRoot,
        setCaptureRoot: setModalCaptureRoot,
      }}
    >
      <View style={styles.root}>
        {renderCrop()}
        {hostContent}
        {enabled && hydrated && (
          <>
            {renderSelection()}
            {renderToolbar()}
            {renderEditor()}
            {renderOverlay()}
          </>
        )}
      </View>
    </ModalContext.Provider>
  );
}

async function areaSource(
  results: Awaited<ReturnType<typeof inspectAreaPoints>>,
  points: readonly Point[],
  root: unknown,
): Promise<ComponentInfo | null> {
  // Prefer the center, then the first corner with source information.
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value.ok && result.value.component.source) {
      return result.value.component;
    }
  }
  const index = results.findIndex((result) => result.status === 'fulfilled' && result.value.ok);
  const candidate = results[index];
  const point = points[index];
  if (candidate?.status !== 'fulfilled' || !candidate.value.ok || !point) {
    return null;
  }
  const source = await (lookupInspectedSource(candidate.value) ??
    resolveSourceAtPoint(root, point));
  return source ? { ...candidate.value.component, source } : null;
}

function withAreaSource(component: ComponentInfo, found: ComponentInfo | null): ComponentInfo {
  if (!found?.source) {
    return component;
  }
  return {
    ...component,
    source: found.source,
    ...(found.hierarchy ? { hierarchy: found.hierarchy } : {}),
  };
}
