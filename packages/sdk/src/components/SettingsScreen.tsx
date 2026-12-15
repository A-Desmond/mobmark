import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ScrollViewInstance } from 'react-native';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import type { useSafeAreaInsets } from 'react-native-safe-area-context';
import { outputFormats, toMarkdown } from '../export/markdown.js';
import { annotationColors } from '../state/settings.js';
import { darkSurfaces } from '../theme/colors.js';
import { styles } from '../theme/styles.js';
import type { Annotation } from '../types/core.js';
import type { McpConnection } from '../types/mcp.js';
import type { AnnotationSettings } from '../types/settings.js';

const outputExample: Annotation = {
  id: 'example-request',
  createdAt: '2026-01-01T12:00:00.000Z',
  component: {
    name: 'Button',
    selectionMode: 'elements',
    source: {
      file: 'screens/ProfileScreen.tsx',
      line: 42,
      column: 7,
      kind: 'call-site',
    },
    context: 'Save changes',
    hierarchy: ['App', 'ProfileScreen', 'Form', 'View', 'Button'],
    bounds: { x: 24, y: 180, width: 312, height: 48 },
    selectedText: 'Save changes',
    styles: { backgroundColor: '#1677ff' },
  },
  feedback: 'Make this button easier to see.',
};
type Props = {
  dark: boolean;
  insets: ReturnType<typeof useSafeAreaInsets>;
  foreground: string;
  closeOverlay: () => void;
  connection: McpConnection | null;
  disconnectMcp: () => void;
  connectToMcp: () => void;
  settings: AnnotationSettings;
  setSettings: React.Dispatch<React.SetStateAction<AnnotationSettings>>;
  mcpReachable: boolean;
  editingConnection: boolean;
  setEditingConnection: (value: boolean) => void;
  endpointInput: string;
  endpointEdited: React.RefObject<boolean>;
  setEndpointInput: (value: string) => void;
  connecting: boolean;
  mcpMessage: string;
};

export function SettingsScreen(props: Props) {
  const { dark, insets, foreground, closeOverlay, settings, setSettings, mcpMessage } = props;
  const { height } = useWindowDimensions();
  const settingsScroll = useRef<ScrollViewInstance>(null);
  const mcpPanelY = useRef(0);
  const mcpFieldFocused = useRef(false);
  const [settingsKeyboardHeight, setSettingsKeyboardHeight] = useState(0);
  const scrollMcpToTop = useCallback((): void => {
    settingsScroll.current?.scrollTo({
      y: Math.max(0, mcpPanelY.current - 8),
      animated: false,
    });
  }, []);
  function focusMcpField(): void {
    mcpFieldFocused.current = true;
    setSettingsKeyboardHeight((current) => Math.max(current, Math.min(height * 0.45, 420)));
    scrollMcpToTop();
  }
  useEffect(() => {
    const showing = Keyboard.addListener('keyboardWillShow', (event) => {
      setSettingsKeyboardHeight((current) => Math.max(current, event.endCoordinates.height));
      if (mcpFieldFocused.current) {
        scrollMcpToTop();
      }
    });
    const shown = Keyboard.addListener('keyboardDidShow', (event) => {
      setSettingsKeyboardHeight((current) => Math.max(current, event.endCoordinates.height));
      if (mcpFieldFocused.current) {
        scrollMcpToTop();
      }
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => setSettingsKeyboardHeight(0));
    return () => {
      mcpFieldFocused.current = false;
      setSettingsKeyboardHeight(0);
      showing.remove();
      shown.remove();
      hidden.remove();
    };
  }, [scrollMcpToTop]);
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[
        styles.list,
        {
          backgroundColor: dark ? darkSurfaces.background : '#f3f5f8',
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom + 12,
        },
      ]}
    >
      <View style={styles.listHeader}>
        <View style={styles.listHeading}>
          <Text
            style={[
              styles.listTitle,
              {
                color: foreground,
              },
            ]}
          >
            Settings
          </Text>
        </View>
        <Pressable
          accessibilityLabel="Close settings"
          accessibilityRole="button"
          onPress={closeOverlay}
          style={[
            styles.closeButton,
            {
              backgroundColor: dark ? darkSurfaces.control : '#e7eaf0',
            },
          ]}
        >
          <Text
            style={[
              styles.closeButtonText,
              {
                color: foreground,
              },
            ]}
          >
            ×
          </Text>
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={[
          styles.settingsContent,
          {
            paddingBottom: settingsKeyboardHeight + 20,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          if (mcpFieldFocused.current) {
            scrollMcpToTop();
          }
        }}
        ref={settingsScroll}
        showsVerticalScrollIndicator={false}
        style={styles.annotationScroll}
      >
        <View
          style={[
            styles.settingsPanel,
            {
              backgroundColor: dark ? darkSurfaces.card : '#fff',
            },
          ]}
        >
          <Text
            style={[
              styles.settingsRowTitle,
              {
                color: foreground,
              },
            ]}
          >
            Marker color
          </Text>
          <View style={styles.colorSwatches}>
            {annotationColors.map((color, index) => {
              const selected = settings.color === color;
              return (
                <Pressable
                  accessibilityLabel={`${['Blue', 'Red', 'Green', 'Amber', 'Purple', 'Pink'][index]} marker color`}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected,
                  }}
                  key={color}
                  onPress={() =>
                    setSettings((current) => ({
                      ...current,
                      color,
                    }))
                  }
                  style={styles.colorSwatch}
                >
                  <View
                    style={[
                      styles.colorSwatchRing,
                      {
                        borderColor: selected ? color : 'transparent',
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.colorSwatchFill,
                        {
                          backgroundColor: color,
                        },
                      ]}
                    />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View
          style={[
            styles.settingsPanel,
            {
              backgroundColor: dark ? darkSurfaces.card : '#fff',
            },
          ]}
        >
          <View style={styles.switchRow}>
            <View style={styles.switchCopy}>
              <Text
                style={[
                  styles.settingsRowTitle,
                  {
                    color: foreground,
                  },
                ]}
              >
                Clear after copy/send
              </Text>
              <Text
                style={[
                  styles.settingsHelp,
                  {
                    color: dark ? '#a6abb2' : '#6d7480',
                  },
                ]}
              >
                Remove the phone copy after copying when disconnected, or after MCP delivery when
                connected.
              </Text>
            </View>
            <Switch
              accessibilityLabel="Clear after copy or send"
              onValueChange={(value) =>
                setSettings((current) => ({
                  ...current,
                  clearAfterCopyOrSend: value,
                }))
              }
              trackColor={{
                true: '#1677ff',
              }}
              value={settings.clearAfterCopyOrSend}
            />
          </View>
        </View>

        <OutputDetails {...props} />
        <View
          onLayout={(event) => {
            mcpPanelY.current = event.nativeEvent.layout.y;
          }}
          style={[
            styles.settingsPanel,
            {
              backgroundColor: dark ? darkSurfaces.card : '#fff',
            },
          ]}
        >
          <McpHeader {...props} />
          <ConnectionControls
            {...props}
            focusMcpField={focusMcpField}
            mcpFieldFocused={mcpFieldFocused}
          />
          {!!mcpMessage && (
            <Text
              style={[
                styles.mcpMessage,
                {
                  color: foreground,
                },
              ]}
            >
              {mcpMessage}
            </Text>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function OutputDetails({ dark, foreground, settings, setSettings }: Props) {
  const [showOutputExample, setShowOutputExample] = useState(false);
  const outputExampleText = useMemo(
    () => toMarkdown([outputExample], settings.outputFormat).trimEnd(),
    [settings.outputFormat],
  );
  return (
    <View
      style={[
        styles.settingsPanel,
        {
          backgroundColor: dark ? darkSurfaces.card : '#fff',
        },
      ]}
    >
      <Text
        style={[
          styles.settingsRowTitle,
          {
            color: foreground,
          },
        ]}
      >
        Output details
      </Text>
      <Text
        style={[
          styles.settingsHelp,
          {
            color: dark ? '#a6abb2' : '#6d7480',
          },
        ]}
      >
        Choose how much detail to include when copying feedback.
      </Text>
      <View style={styles.formatOptions}>
        {outputFormats.map((format) => {
          const selected = settings.outputFormat === format;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{
                selected,
              }}
              key={format}
              onPress={() =>
                setSettings((current) => ({
                  ...current,
                  outputFormat: format,
                }))
              }
              style={[
                styles.formatChip,
                selected && styles.formatChipSelected,
                !selected && {
                  backgroundColor: dark ? darkSurfaces.control : '#f1f3f6',
                  borderColor: dark ? darkSurfaces.border : '#e1e5eb',
                },
              ]}
            >
              <Text
                style={[
                  styles.formatChipText,
                  {
                    color: selected ? '#fff' : foreground,
                  },
                ]}
              >
                {format[0]?.toUpperCase()}
                {format.slice(1)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{
          expanded: showOutputExample,
        }}
        onPress={() => setShowOutputExample((value) => !value)}
        style={styles.outputExampleToggle}
      >
        <Text style={styles.outputExampleToggleText}>
          {showOutputExample ? 'Hide example' : 'See example'}
        </Text>
      </Pressable>
      {showOutputExample && (
        <View
          style={[
            styles.outputExample,
            {
              backgroundColor: dark ? darkSurfaces.inset : '#f3f5f8',
            },
          ]}
        >
          <Text
            style={[
              styles.outputExampleTitle,
              {
                color: dark ? '#a6abb2' : '#6d7480',
              },
            ]}
          >
            Example output
          </Text>
          <Text
            selectable
            style={[
              styles.outputExampleText,
              {
                color: foreground,
              },
            ]}
          >
            {outputExampleText}
          </Text>
        </View>
      )}
    </View>
  );
}
function McpHeader({ dark, foreground, connection, mcpReachable }: Props) {
  let mcpBackground = dark ? darkSurfaces.control : '#eef0f3';
  let mcpForeground = dark ? '#b5bac1' : '#66707d';
  let mcpStatusLabel = connection ? 'Waiting for MCP' : 'Not connected';
  if (mcpReachable) {
    mcpBackground = dark ? '#173a2a' : '#e5f6ec';
    mcpForeground = dark ? '#7dd7a0' : '#18733b';
    mcpStatusLabel = 'Connected';
  }
  return (
    <View style={styles.mcpHeader}>
      <Text
        style={[
          styles.settingsRowTitle,
          {
            color: foreground,
          },
        ]}
      >
        MCP integration
      </Text>
      <View
        style={[
          styles.mcpStatus,
          {
            backgroundColor: mcpBackground,
          },
        ]}
      >
        <View
          style={[
            styles.mcpStatusDot,
            {
              backgroundColor: mcpReachable ? '#2e9d50' : '#9098a3',
            },
          ]}
        />
        <Text
          style={[
            styles.mcpStatusText,
            {
              color: mcpForeground,
            },
          ]}
        >
          {mcpStatusLabel}
        </Text>
      </View>
    </View>
  );
}
function ConnectionControls({
  dark,
  foreground,
  focusMcpField,
  mcpFieldFocused,
  connection,
  disconnectMcp,
  connectToMcp,
  editingConnection,
  setEditingConnection,
  endpointInput,
  endpointEdited,
  setEndpointInput,
  connecting,
}: Props & { focusMcpField: () => void; mcpFieldFocused: { current: boolean } }) {
  if (connection && !editingConnection) {
    return (
      <>
        <Text
          style={[
            styles.settingsHelp,
            {
              color: dark ? '#a6abb2' : '#6d7480',
            },
          ]}
        >
          Requests sent from View all are available to your connected agent.
        </Text>
        <View
          style={[
            styles.mcpConnectionDetails,
            {
              backgroundColor: dark ? darkSurfaces.inset : '#f3f5f8',
            },
          ]}
        >
          <Text
            style={[
              styles.mcpDetailLabel,
              {
                color: dark ? '#a6abb2' : '#6d7480',
              },
            ]}
          >
            MCP URL
          </Text>
          <Text
            selectable
            style={[
              styles.mcpDetailValue,
              {
                color: foreground,
              },
            ]}
          >
            {connection.endpoint}
          </Text>
          <Text
            style={[
              styles.mcpDetailLabel,
              {
                color: dark ? '#a6abb2' : '#6d7480',
              },
            ]}
          >
            Project
          </Text>
          <Text
            selectable
            style={[
              styles.mcpDetailValue,
              {
                color: foreground,
              },
            ]}
          >
            {connection.projectId}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setEditingConnection(true)}
          style={styles.mcpEditButton}
        >
          <Text style={styles.mcpEditText}>Edit connection manually</Text>
        </Pressable>
        <Pressable
          accessibilityLabel="Disconnect MCP"
          accessibilityRole="button"
          onPress={disconnectMcp}
          style={[
            styles.mcpButton,
            styles.mcpDisconnect,
            {
              borderColor: dark ? darkSurfaces.border : '#d4d9e0',
            },
          ]}
        >
          <Text
            style={[
              styles.mcpButtonText,
              {
                color: foreground,
              },
            ]}
          >
            Disconnect
          </Text>
        </Pressable>
      </>
    );
  }
  return (
    <>
      <Text
        style={[
          styles.settingsHelp,
          {
            color: dark ? '#a6abb2' : '#6d7480',
          },
        ]}
      >
        MobMark looks for the server on your development network. Enter the URL manually if needed.
        MobMark doctor shows the address to use.
      </Text>
      <Text
        style={[
          styles.mcpDetailLabel,
          {
            color: dark ? '#a6abb2' : '#6d7480',
          },
        ]}
      >
        MCP URL
      </Text>
      <TextInput
        accessibilityLabel="MCP URL"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        onBlur={() => {
          mcpFieldFocused.current = false;
        }}
        onChangeText={(value) => {
          endpointEdited.current = true;
          setEndpointInput(value);
        }}
        onFocus={focusMcpField}
        placeholder="http://192.168.1.10:4748"
        placeholderTextColor="#838b96"
        style={[
          styles.mcpInput,
          {
            color: foreground,
            borderColor: dark ? darkSurfaces.border : '#e1e5eb',
          },
        ]}
        value={endpointInput}
      />
      <Pressable
        accessibilityRole="button"
        disabled={connecting}
        onPress={() => connectToMcp()}
        style={[styles.mcpButton, connecting && styles.disabledButton]}
      >
        <Text style={styles.mcpButtonText}>{connecting ? 'Connecting…' : 'Connect'}</Text>
      </Pressable>
      {connection && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setEndpointInput(connection.endpoint);
            endpointEdited.current = false;
            setEditingConnection(false);
          }}
          style={styles.mcpEditButton}
        >
          <Text style={styles.mcpEditText}>Cancel</Text>
        </Pressable>
      )}
    </>
  );
}
