import { PenToolIcon } from '@solar-icons/react-native/bold/pen-tool';
import type React from 'react';
import { FlatList, Image, Pressable, Text, View } from 'react-native';
import type { useSafeAreaInsets } from 'react-native-safe-area-context';
import { screenshotImageUri } from '../hooks/useScreenshotCrop.js';
import { sourceLabel } from '../shared/source-label.js';
import { allDelivered } from '../state/copy-delivery.js';
import { darkSurfaces } from '../theme/colors.js';
import { styles } from '../theme/styles.js';
import type { Annotation } from '../types/core.js';
import type { McpConnection, RemoteAnnotation } from '../types/mcp.js';
import type { CopyStatus, Draft } from '../types/provider.js';

type Props = {
  dark: boolean;
  insets: ReturnType<typeof useSafeAreaInsets>;
  foreground: string;
  deleteSaved: () => void;
  closeOverlay: () => void;
  setDraft: React.Dispatch<React.SetStateAction<Draft | null>>;
  error: string;
  connection: McpConnection | null;
  openMcpSetupFromList: () => void;
  items: readonly Annotation[];
  remote: Readonly<Record<string, RemoteAnnotation>>;
  revisions: Readonly<Record<string, number>>;
  removeSavedScreenshot: (item: Annotation) => void;
  showListImages: boolean;
  setOverlayPage: React.Dispatch<React.SetStateAction<'list' | 'settings' | null>>;
  remove: (item: Annotation) => void;
  copy: (items: readonly Annotation[]) => Promise<void>;
  copyStatus: CopyStatus;
};

function selectionModeLabel(mode: string | undefined): string {
  if (mode === 'area') {
    return 'Area selection';
  }
  if (mode === 'text') {
    return 'Text selection';
  }
  return 'Component selection';
}
function sourcePathColor(source: unknown, foreground: string, dark: boolean): string {
  if (source) {
    return foreground;
  }
  return dark ? '#a6abb2' : '#737b88';
}

export function AnnotationList(props: Props) {
  const {
    dark,
    insets,
    foreground,
    deleteSaved,
    closeOverlay,
    error,
    connection,
    openMcpSetupFromList,
    items,
    copy,
    copyStatus,
    remote,
    revisions,
  } = props;
  const { statusColor, statusText } = copyPresentation(copyStatus, dark);
  const { copyDisabled, copyLabel } = copyButtonState(
    items.length,
    !!connection && allDelivered(items, revisions, remote),
    copyStatus,
  );
  return (
    <View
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
            Annotations
          </Text>
          <Text
            style={[
              styles.listSubtitle,
              {
                color: dark ? '#a6abb2' : '#6d7480',
              },
            ]}
          >
            Review and share your feedback
          </Text>
        </View>
        <View style={styles.listHeaderActions}>
          {!!items.length && (
            <Pressable
              accessibilityLabel="Clear all annotations"
              accessibilityRole="button"
              onPress={deleteSaved}
              style={styles.clearAllButton}
            >
              <Text
                style={[
                  styles.clearAllText,
                  {
                    color: dark ? '#ff9a9a' : '#bd3434',
                  },
                ]}
              >
                Clear all
              </Text>
            </Pressable>
          )}
          <Pressable
            accessibilityLabel="Close annotations"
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
      </View>

      <FlatList
        contentContainerStyle={styles.annotationList}
        data={items}
        initialNumToRender={5}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <View
            style={[
              styles.emptyState,
              {
                backgroundColor: dark ? darkSurfaces.card : '#fff',
              },
            ]}
          >
            <View
              style={[
                styles.emptyIcon,
                {
                  backgroundColor: dark ? darkSurfaces.control : '#edf3ff',
                },
              ]}
            >
              <PenToolIcon color={dark ? '#d9e3f6' : '#2859ad'} size={26} />
            </View>
            <Text
              style={[
                styles.emptyTitle,
                {
                  color: foreground,
                },
              ]}
            >
              No annotations yet
            </Text>
            <Text
              style={[
                styles.emptyCopy,
                {
                  color: dark ? '#a6abb2' : '#6d7480',
                },
              ]}
            >
              Select something on the screen and add a note. Your feedback will appear here.
            </Text>
          </View>
        }
        maxToRenderPerBatch={6}
        renderItem={({ item, index }) => <AnnotationCard {...props} index={index} item={item} />}
        showsVerticalScrollIndicator={false}
        style={styles.annotationScroll}
        windowSize={5}
      />

      {!!error && (
        <Text
          style={[
            styles.listMessage,
            {
              color: dark ? '#9fc1ff' : '#2458a6',
            },
          ]}
        >
          {error}
        </Text>
      )}
      <View style={styles.listFooter}>
        <View style={styles.listFooterActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: copyDisabled }}
            disabled={copyDisabled}
            onPress={() => copy(items)}
            style={[
              styles.bulkActionButton,
              styles.copyAllButton,
              copyDisabled && styles.disabledButton,
            ]}
          >
            <Text
              style={[
                styles.bulkActionText,
                {
                  color: '#fff',
                },
              ]}
            >
              {copyLabel}
            </Text>
          </Pressable>
          {!connection && (
            <Pressable
              accessibilityLabel="Connect to agent"
              accessibilityRole="button"
              onPress={openMcpSetupFromList}
              style={[
                styles.bulkActionButton,
                {
                  backgroundColor: dark ? darkSurfaces.control : '#e7eaf0',
                },
              ]}
            >
              <Text
                style={[
                  styles.bulkActionText,
                  {
                    color: foreground,
                  },
                ]}
              >
                Connect to agent
              </Text>
            </Pressable>
          )}
        </View>
        {connection &&
          (copyStatus === 'sending' || copyStatus === 'retrying' || copyStatus === 'sent') && (
            <Text
              accessibilityLiveRegion="polite"
              style={[
                styles.listMessage,
                {
                  color: statusColor,
                },
              ]}
            >
              {statusText}
            </Text>
          )}
      </View>
    </View>
  );
}

// Once the agent has every note there is nothing left to send, so the button rests until something changes.
function copyButtonState(count: number, delivered: boolean, copyStatus: CopyStatus) {
  const sending = copyStatus === 'sending' || copyStatus === 'retrying';
  let copyLabel = 'Copy all';
  if (delivered || copyStatus === 'sent') {
    copyLabel = 'Sent to MCP';
  } else if (sending) {
    copyLabel = 'Sending…';
  }
  return { copyDisabled: count === 0 || delivered || sending, copyLabel };
}
function copyPresentation(copyStatus: CopyStatus, dark: boolean) {
  let statusColor = dark ? '#a6abb2' : '#6d7480';
  if (copyStatus === 'sent') {
    statusColor = dark ? '#7dd7a0' : '#18733b';
  }
  let statusText = 'Copied · Sending to MCP…';
  if (copyStatus === 'sent') {
    statusText = 'Sent to MCP';
  } else if (copyStatus === 'retrying') {
    statusText = 'Copied · MCP delivery failed. Retrying…';
  }
  return { statusColor, statusText };
}
function AnnotationCard({
  item,
  index,
  dark,
  foreground,
  remote,
  revisions,
  removeSavedScreenshot,
  showListImages,
  setOverlayPage,
  setDraft,
  remove,
}: Props & { item: Annotation; index: number }) {
  return (
    <View
      style={[
        styles.annotationCard,
        {
          backgroundColor: dark ? darkSurfaces.card : '#fff',
          borderColor: dark ? darkSurfaces.control : '#e7eaf0',
        },
      ]}
    >
      <View style={styles.annotationTop}>
        <View style={styles.annotationIdentity}>
          <View
            style={[
              styles.annotationIndex,
              {
                backgroundColor: dark ? '#293d5c' : '#e8f0ff',
              },
            ]}
          >
            <Text style={styles.annotationIndexText}>{index + 1}</Text>
          </View>
          <View style={styles.annotationHeading}>
            <Text
              numberOfLines={1}
              style={[
                styles.annotationName,
                {
                  color: foreground,
                },
              ]}
            >
              {item.component.name}
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.annotationMeta,
                {
                  color: dark ? '#a6abb2' : '#737b88',
                },
              ]}
            >
              {selectionModeLabel(item.component.selectionMode)}
            </Text>
          </View>
        </View>
        {!!item.component.selectionMode && (
          <View
            style={[
              styles.selectionTag,
              {
                backgroundColor: dark ? darkSurfaces.control : '#f1f3f6',
              },
            ]}
          >
            <Text
              style={[
                styles.selectionTagText,
                {
                  color: dark ? '#c1c6ce' : '#5f6672',
                },
              ]}
            >
              {item.component.selectionMode}
            </Text>
          </View>
        )}
      </View>
      <View style={styles.sourcePreview}>
        <Text
          style={[
            styles.previewLabel,
            {
              color: dark ? '#a6abb2' : '#737b88',
            },
          ]}
        >
          {sourceLabel(item.component.source)}
        </Text>
        <Text
          numberOfLines={2}
          selectable
          style={[
            styles.sourcePath,
            {
              color: sourcePathColor(item.component.source, foreground, dark),
            },
          ]}
        >
          {item.component.source
            ? `${item.component.source.file}:${item.component.source.line}${item.component.source.column ? `:${item.component.source.column}` : ''}`
            : 'Source unavailable'}
        </Text>
      </View>
      <View style={styles.messagePreview}>
        <Text
          style={[
            styles.previewLabel,
            {
              color: dark ? '#a6abb2' : '#737b88',
            },
          ]}
        >
          MESSAGE PREVIEW
        </Text>
        <Text
          numberOfLines={3}
          style={[
            styles.annotationFeedback,
            {
              color: foreground,
            },
          ]}
        >
          {item.feedback}
        </Text>
      </View>
      <AgentStatus
        dark={dark}
        foreground={foreground}
        remoteItem={remote[item.id]}
        revision={revisions[item.id] ?? 1}
      />
      {item.screenshot && (
        <View style={styles.screenshotPreview}>
          <View style={styles.savedScreenshotHeader}>
            <Text
              style={[
                styles.previewLabel,
                {
                  color: dark ? '#a6abb2' : '#737b88',
                },
              ]}
            >
              Screenshot
            </Text>
            <Pressable
              accessibilityLabel={`Remove screenshot for ${item.component.name}`}
              accessibilityRole="button"
              onPress={() => removeSavedScreenshot(item)}
              style={styles.savedScreenshotRemove}
            >
              <Text
                style={[
                  styles.savedScreenshotRemoveText,
                  {
                    color: dark ? '#ff9a9a' : '#bd3434',
                  },
                ]}
              >
                Remove screenshot
              </Text>
            </Pressable>
          </View>
          {showListImages ? (
            <Image
              accessibilityLabel={`Screenshot for ${item.component.name}`}
              resizeMode="contain"
              source={{
                uri: screenshotImageUri(item.screenshot.uri),
              }}
              style={styles.savedPreview}
            />
          ) : (
            <View style={styles.savedPreview} />
          )}
        </View>
      )}
      <View style={styles.annotationActions}>
        <Pressable
          onPress={() => {
            setOverlayPage(null);
            setDraft({
              component: item.component,
              feedback: item.feedback,
              annotationId: item.id,
              ...(item.screenshot
                ? {
                    screenshot: item.screenshot,
                  }
                : {}),
            });
          }}
          style={[
            styles.actionButton,
            {
              backgroundColor: dark ? darkSurfaces.control : '#f1f3f6',
            },
          ]}
        >
          <Text
            style={[
              styles.actionText,
              {
                color: foreground,
              },
            ]}
          >
            Edit
          </Text>
        </Pressable>
        <Pressable onPress={() => remove(item)} style={[styles.actionButton, styles.deleteAction]}>
          <Text
            style={[
              styles.actionText,
              {
                color: dark ? '#ff9a9a' : '#bd3434',
              },
            ]}
          >
            Delete
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function AgentStatus({
  remoteItem,
  revision,
  dark,
  foreground,
}: {
  remoteItem: RemoteAnnotation | undefined;
  revision: number;
  dark: boolean;
  foreground: string;
}) {
  if (!remoteItem) {
    return null;
  }
  return (
    <View style={styles.remoteStatus}>
      <Text
        style={[
          styles.previewLabel,
          {
            color: dark ? '#a6abb2' : '#737b88',
          },
        ]}
      >
        {remoteItem.revision === revision
          ? `AGENT · ${remoteItem.status.toUpperCase()}`
          : 'Updated locally · awaiting sync'}
      </Text>
      {remoteItem.thread.map((reply, replyIndex) => (
        <Text
          // biome-ignore lint/suspicious/noArrayIndexKey: Replies are append-only and have no server ID.
          key={`${reply.createdAt}-${replyIndex}`}
          style={[
            styles.mcpMessage,
            {
              color: foreground,
            },
          ]}
        >
          {reply.author}: {reply.message}
        </Text>
      ))}
    </View>
  );
}
