import type { BottomSheetBackdropProps } from '@gorhom/bottom-sheet';
import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetScrollView,
  BottomSheetTextInput,
} from '@gorhom/bottom-sheet';
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Easing } from 'react-native-reanimated';
import { screenshotImageUri } from '../hooks/useScreenshotCrop.js';
import { sourceLabel } from '../shared/source-label.js';
import { darkSurfaces } from '../theme/colors.js';
import { styles } from '../theme/styles.js';
import type { Draft } from '../types/provider.js';

type Props = {
  cancel: () => void;
  foreground: string;
  dark: boolean;
  open: boolean;
  feedback: React.RefObject<string | null>;
  onOpened: () => void;
  capture: () => void;
  removeScreenshot: () => void;
  error: string;
  save: () => void;
  background: string;
  draft: Draft | null;
  busy: boolean;
};

const snapPoints = ['78%'];
const animationConfigs = { duration: 300, easing: Easing.bezier(0.25, 0.1, 0.25, 1) };

function EditorBackdrop(props: BottomSheetBackdropProps) {
  return <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} />;
}

// Measure the closed sheet once when selection starts. Mount input and image
// controls only while editing so a hidden field cannot take focus.
export function AnnotationEditor(props: Props) {
  const { open, cancel, background, onOpened } = props;
  const sheet = React.useRef<BottomSheet>(null);
  const wasOpen = React.useRef(open);
  React.useLayoutEffect(() => {
    // Gorhom v5 needs an explicit close when Save or Cancel hides the sheet.
    if (wasOpen.current && !open) {
      sheet.current?.close({ duration: 0 });
    }
    wasOpen.current = open;
  }, [open]);
  return (
    <View
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      pointerEvents={open ? 'box-none' : 'none'}
      style={[
        StyleSheet.absoluteFill,
        !open && {
          opacity: 0,
        },
      ]}
    >
      <BottomSheet
        animationConfigs={animationConfigs}
        backdropComponent={EditorBackdrop}
        backgroundStyle={{
          backgroundColor: background,
        }}
        enableDynamicSizing={false}
        enablePanDownToClose
        index={open ? 0 : -1}
        keyboardBehavior="interactive"
        onChange={(index) => {
          if (open && index === 0) {
            onOpened();
          }
        }}
        onClose={() => {
          if (open && wasOpen.current) {
            cancel();
          }
        }}
        ref={sheet}
        snapPoints={snapPoints}
      >
        {open ? <EditorForm {...props} /> : <View />}
      </BottomSheet>
    </View>
  );
}

function EditorForm({
  cancel,
  foreground,
  dark,
  feedback,
  capture,
  removeScreenshot,
  error,
  save,
  draft,
  busy,
}: Props) {
  const waiting = !draft || draft.sourcePending;
  const initialText = React.useRef(feedback.current ?? draft?.feedback ?? '');
  const [hasFeedback, setHasFeedback] = React.useState(() => initialText.current.trim().length > 0);
  const saveDisabled = busy || waiting || !hasFeedback;
  let sourceText = 'Source unavailable';
  if (waiting) {
    sourceText = 'Finding source…';
  } else if (draft?.component.source) {
    sourceText = `${draft.component.source.file}:${draft.component.source.line}`;
  }
  let saveText = 'Inspecting…';
  if (draft) {
    saveText = draft.sourcePending ? 'Finding source…' : 'Save';
  }
  return (
    <BottomSheetScrollView contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled">
      <View style={styles.editorHeader}>
        {draft?.annotationId && <Text style={styles.editorEyebrow}>Edit annotation</Text>}
        <Text
          style={[
            styles.editorTitle,
            {
              color: foreground,
            },
          ]}
        >
          {draft?.component.name ?? 'Finding component…'}
        </Text>
      </View>
      <View
        style={[
          styles.editorSource,
          {
            backgroundColor: dark ? darkSurfaces.control : '#f2f5f9',
          },
        ]}
      >
        <Text style={styles.editorEyebrow}>{sourceLabel(draft?.component.source)}</Text>
        <Text
          selectable
          style={[
            styles.editorPath,
            {
              color: foreground,
            },
          ]}
        >
          {sourceText}
        </Text>
      </View>
      <Text
        style={[
          styles.editorLabel,
          {
            color: foreground,
          },
        ]}
      >
        What should change?
      </Text>
      <BottomSheetTextInput
        accessibilityLabel="Feedback"
        defaultValue={initialText.current}
        multiline
        onChangeText={(text: string) => {
          feedback.current = text;
          setHasFeedback(text.trim().length > 0);
        }}
        placeholder="Describe the change"
        placeholderTextColor={dark ? '#949aa4' : '#777f8b'}
        style={[
          styles.editorInput,
          {
            color: foreground,
            borderColor: dark ? darkSurfaces.border : '#d6dce5',
            backgroundColor: dark ? darkSurfaces.control : '#fff',
          },
        ]}
      />
      <ScreenshotControls
        busy={busy}
        capture={capture}
        dark={dark}
        draft={draft}
        foreground={foreground}
        removeScreenshot={removeScreenshot}
      />
      {!!error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.editorActions}>
        <View style={styles.editorActionRow}>
          <Pressable
            accessibilityRole="button"
            onPress={cancel}
            style={[
              styles.editorSecondary,
              {
                backgroundColor: dark ? darkSurfaces.control : '#f2f5f9',
              },
            ]}
          >
            <Text
              style={[
                styles.editorSecondaryText,
                {
                  color: foreground,
                },
              ]}
            >
              Cancel
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={saveDisabled}
            onPress={save}
            style={[styles.editorSave, saveDisabled && styles.disabledButton]}
          >
            <Text style={styles.editorSaveText}>{saveText}</Text>
          </Pressable>
        </View>
      </View>
    </BottomSheetScrollView>
  );
}

function ScreenshotControls({
  draft,
  foreground,
  dark,
  busy,
  capture,
  removeScreenshot,
}: Pick<Props, 'draft' | 'foreground' | 'dark' | 'busy' | 'capture' | 'removeScreenshot'>) {
  return (
    <>
      {draft?.screenshot ? (
        <View
          style={[
            styles.screenshotCard,
            {
              backgroundColor: dark ? darkSurfaces.control : '#f2f5f9',
            },
          ]}
        >
          <View style={styles.screenshotHeader}>
            <Text
              style={[
                styles.screenshotTitle,
                {
                  color: foreground,
                },
              ]}
            >
              Screenshot
            </Text>
            <View style={styles.screenshotActions}>
              {!draft?.annotationId && (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy || !draft}
                  onPress={() => capture()}
                  style={styles.screenshotAction}
                >
                  <Text style={styles.screenshotActionText}>Retake</Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                disabled={busy || !draft}
                onPress={removeScreenshot}
                style={styles.screenshotAction}
              >
                <Text
                  style={[
                    styles.screenshotActionText,
                    {
                      color: dark ? '#ff9a9a' : '#bd3434',
                    },
                  ]}
                >
                  Remove
                </Text>
              </Pressable>
            </View>
          </View>
          <Image
            accessibilityLabel="Selected screenshot preview"
            resizeMode="contain"
            source={{
              uri: screenshotImageUri(draft.screenshot.uri),
            }}
            style={[
              styles.preview,
              {
                backgroundColor: dark ? darkSurfaces.inset : '#fff',
              },
            ]}
          />
        </View>
      ) : (
        !draft?.annotationId && (
          <Pressable
            accessibilityRole="button"
            disabled={busy || !draft}
            onPress={() => capture()}
            style={[
              styles.editorAttachment,
              {
                borderColor: dark ? darkSurfaces.border : '#d6dce5',
                backgroundColor: dark ? darkSurfaces.control : '#f2f5f9',
              },
              (busy || !draft) && styles.disabledButton,
            ]}
          >
            <Text
              style={[
                styles.editorAttachmentText,
                {
                  color: foreground,
                },
              ]}
            >
              {busy ? 'Capturing…' : 'Include screenshot'}
            </Text>
          </Pressable>
        )
      )}
    </>
  );
}
