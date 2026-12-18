# MobMark SDK

Give a coding agent feedback from the screen you are looking at. MobMark adds a floating annotation control to your Expo or React Native app while it runs in development. Select a component or draw an area, describe the change, and send the annotation to an agent by copying it as Markdown or through the optional MobMark MCP server.

<p align="center">
  <img src="https://raw.githubusercontent.com/A-Desmond/mobmark/main/.github/assets/mobmark-demo.gif" alt="MobMark demo: in an Expo app, the Today title is selected and the note &quot;Make this title purple&quot; is sent. A coding agent watching MobMark picks it up, edits the code, and replies on the phone, and the title turns purple." width="900">
</p>
<p align="center"><a href="https://github.com/A-Desmond/mobmark/raw/main/.github/assets/mobmark-demo.mp4">Watch the full-quality video</a></p>

## MobMark packages

| Package | What it does | Do you need it? |
| --- | --- | --- |
| **@mobmark/sdk** (this package) | Annotation UI inside your Expo or React Native app | Yes |
| [@mobmark/mcp](https://www.npmjs.com/package/@mobmark/mcp) | Delivers annotations from the app to your coding agent | Optional |
| [@mobmark/cli](https://www.npmjs.com/package/@mobmark/cli) | One-command installer for the SDK and its dependencies | Optional |

## How it works

1. **Open MobMark.** Tap the floating control in your running app.
2. **Point to the UI.** Tap a component to select it, or hold and drag to mark an area.
3. **Describe the change.** Review the selected source and area in the editor, write your request, optionally attach a screenshot, and save it.
4. **Send feedback.** Open **View all** and tap **Copy all**. MobMark copies formatted Markdown; when connected to MCP, it also sends the annotations to the local server.
5. **Ask your agent to work on it.** The agent reads pending annotations through MCP, opens the referenced source file, and can request screenshot bytes when needed. Its replies and status changes appear in **View all**.

### SDK architecture

```text
                     ┌────────────────────┐
                     │ Host application   │
                     └─────────┬──────────┘
                               ▼
                     ┌────────────────────┐
                     │ MobmarkProvider    │
                     └─────────┬──────────┘
                ┌──────────────┴──────────────┐
                ▼                             ▼
    ┌───────────────────────┐     ┌───────────────────────┐
    │ UI components         │     │ Feature hooks         │
    ├───────────────────────┤     ├───────────────────────┤
    │ Toolbar               │     │ Inspection gestures   ├──┐
    │ Annotation editor     │     │ Screenshot cropping   │  │
    │ Annotation list       │     │ Persistence           ├──┼──┐
    │ Settings              │     │ MCP synchronization   ├──┼──┼──┐
    │ Native surfaces       │     └───────────────────────┘  │  │  │
    └───────────────────────┘                                │  │  │
                                                             │  │  │
    ┌───────────────────────┐     ┌───────────────────────┐  │  │  │
    │ Metro symbolication   │◄────┤ React Native inspector│◄─┘  │  │
    └───────────────────────┘     └───────────────────────┘     │  │
                                  ┌───────────────────────┐     │  │
                                  │ Storage adapter       │◄────┘  │
                                  └───────────────────────┘        │
                                  ┌───────────────────────┐        │
                                  │ MobMark MCP           │◄───────┘
                                  └───────────────────────┘
```

Annotations can include a component name, selection type, source file and line, hierarchy, bounds, nearby text, and your request. Source details depend on what the React Native inspector and Metro can identify. For example, a copied annotation can look like this:

```md
# UI feedback

## Annotation 1

- Component: Switch
- Selection: elements
- Source: apps/example/screens/settings/SettingsScreen.tsx:42:11
- Hierarchy: SettingsScreen > ScrollView > View > Switch
- Bounds: 290, 420; 48 × 32

### Requested fix

Change the switch color to blue.
```

You can paste copied Markdown into any coding agent. MCP adds direct retrieval, screenshots on request, and replies on the device. The agent acts when you ask it to check pending feedback; connecting the server alone does not start a coding task.

## Compatibility

MobMark accepts Expo SDK **54–58**. Its installer selects React Native modules compatible with the Expo SDK in your app.

| Expo SDK | React Native | React | Native module versions |
| --- | --- | --- | --- |
| 54 | 0.81 | 19.1 | Selected by `expo install` for SDK 54 |
| 55 | 0.83 | 19.2 | Selected by `expo install` for SDK 55 |
| 56 | 0.85 | 19.2 | Selected by `expo install` for SDK 56 |
| 57 | 0.86 | 19.2 | Selected by `expo install` for SDK 57 |
| 58 | 0.88 | 19.3 | Selected by `expo install` for SDK 58 |

MobMark is tested on devices with SDK 58. SDK 54–57 pass the same install and build checks but have had less device testing. Component selection relies on a private React Native development interface that can change between releases. SDK 54 requires the New Architecture for Reanimated 4.

For library controls, MobMark checks the selected element first and then looks for an app-owned parent. **Parent component** identifies a surrounding component. **Tab configuration** identifies a matching screen declaration, such as `Tabs.Screen` in an Expo Router layout. The match uses the tapped button’s route name, even when a different tab is active. Native system tabs may expose no individual React element to inspect.

MobMark needs a running Metro development server to resolve source paths. If React Native's inspector and Metro cannot identify a project file, the annotation still works but its source field is unavailable.

## Install

From your Expo app directory, install MobMark and the native dependencies selected for your Expo SDK:

```bash
npx @mobmark/cli init
```

To install the optional MCP server package as a development dependency at the same time:

```bash
npx @mobmark/cli init --with-mcp
```

The installer supports Expo SDK 54–58 and uses the project’s package manager. Use `--dry-run` to preview the installation. Expo checks dependency compatibility after installation. MobMark runs whenever the app is in development mode (`__DEV__`): in Expo Go or in a development build. Every native module it uses, including `react-native-view-shot` for screenshots, is included in Expo Go. Expo Go must support your project's Expo SDK version; if it does not, or your app already needs custom native code, use a development build and rebuild it after installing MobMark. Release builds never include the annotation UI.

## Add the development provider

Import `MobmarkProvider` from `@mobmark/sdk/auto` and mount it above your navigator. The package creates its inspector and enables the annotation UI in development. In production, the provider renders your app content.

For an Expo Router app:

```tsx
// app/_layout.tsx
import { Stack } from 'expo-router';
import { MobmarkProvider } from '@mobmark/sdk/auto';

export default function RootLayout() {
  return (
    <MobmarkProvider>
      <Stack />
    </MobmarkProvider>
  );
}
```

For other navigators, wrap your navigation root in the same way. The development provider includes a gesture root and supplies safe-area context when missing. Keep any wrappers your app needs in production.

Start the app with its usual development command. Tap the floating MobMark control to select a component, or hold and drag to mark an area. Enter feedback in the sheet, optionally include a screenshot, and save. **View all** shows saved annotations across screens.

### Optional persistence

If restoration fails, MobMark pauses local writes until reload to preserve existing data. Treat the saved session as private because it contains the device key.

Without a persistence adapter, annotations and settings live in memory and reset when the app reloads. MobMark still remembers its MCP connection in the app's cache folder, so it reconnects after a reload. Pass `persistence` to also retain annotations, settings, and screenshot files. If your adapter is only needed for MobMark, load it in a development-only expression so it is excluded from the production bundle:

```tsx
import { MobmarkProvider } from '@mobmark/sdk/auto';
import type { AnnotationPersistence } from '@mobmark/sdk';

declare function require(id: string): { annotationStorage: AnnotationPersistence };
const persistence = __DEV__ ? require('./annotation-storage').annotationStorage : undefined;

<MobmarkProvider persistence={persistence}>{children}</MobmarkProvider>
```

`AnnotationPersistence` is exported from `@mobmark/sdk`. An adapter implements `load`, `save`, `retainScreenshot`, and `removeScreenshot`. `retainScreenshot` must copy a temporary capture to durable app storage and return its URI. The repository's Expo example contains a file-system adapter that can be adapted for your app.

### Native modals and sheets

React Native `Modal` and some native sheets render outside the app's normal view root. Place `AnnotationModalLayer` or `AnnotationSheetLayer` **inside each native surface** so MobMark can select its components. Both layers are available from `@mobmark/sdk/auto` and activate inspection in development.

```tsx
import { Modal } from 'react-native';
import { AnnotationModalLayer } from '@mobmark/sdk/auto';

<Modal visible={visible} onRequestClose={close}>
  <AnnotationModalLayer onRequestClose={close}>
    {modalContent}
  </AnnotationModalLayer>
</Modal>
```

For a native bottom sheet, wrap the sheet's React Native content in the same way:

```tsx
import { AnnotationSheetLayer } from '@mobmark/sdk/auto';

// Inside your native sheet:
<AnnotationSheetLayer onRequestClose={closeSheet}>
  {sheetContent}
</AnnotationSheetLayer>
```

In production, both layers render their children in a full-size container. Pass `onRequestClose` when the surface has a close action so MobMark can close it during inspection. Mount these layers only inside native modals and sheets; standard app screens are handled by `MobmarkProvider`.

### Custom inspector

`MobmarkProvider` uses its built-in React Native inspector by default. Pass an `inspector` prop only if your app needs a different hit-testing implementation. A custom `InspectorAdapter` must implement `inspectAtPoint(point)` and may implement `setHostRoot(root)`. Types are exported from `@mobmark/sdk`.

| `MobmarkProvider` prop | Purpose |
| --- | --- |
| `children` | Your app's navigation root; required |
| `enabled` | Enables the annotation UI; defaults to `true` |
| `inspector` | Optional custom component inspector |
| `persistence` | Optional adapter for saved feedback and screenshots |

## Send feedback to your agent

**Without MCP.** Open **View all**, tap **Copy all**, and paste the Markdown into any coding agent. Nothing else to install. Copied Markdown includes the request and source details, but never a phone-local screenshot path or image bytes.

**With MCP (optional).** Your agent reads annotations directly, opens screenshots when it needs them, and replies on your phone.

1. Add the MobMark server to your agent. See [@mobmark/mcp setup](https://www.npmjs.com/package/@mobmark/mcp).
2. Open the app from Metro. MobMark finds the server on the computer running Metro and connects by itself. If it can't, open **MobMark → Settings → MCP**, enter the URL that `npx -y @mobmark/mcp doctor` prints, and tap **Connect**. The phone and computer must be on the same trusted network.
3. Ask your agent: "Check pending MobMark annotations."

## API summary

| Entry point | Export | Purpose |
| --- | --- | --- |
| `@mobmark/sdk/auto` | `MobmarkProvider` | Mounts annotations in development and renders only your app in production |
| `@mobmark/sdk/auto` | `AnnotationModalLayer`, `AnnotationSheetLayer` | Enables inspection inside native surfaces in development |
| `@mobmark/sdk` | `Annotation`, `InspectorAdapter`, `AnnotationPersistence`, `MobmarkProviderProps`, `toMarkdown`, source and geometry helpers | Integration types and helpers |

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Floating control is missing | Confirm the app runs a development bundle (`__DEV__` is true), not a release build, and that `MobmarkProvider` is mounted above the navigator. |
| A tap reports “Selection unavailable” | The private React Native inspector may not be available in this runtime. Check your Expo and React Native versions, or supply a custom `inspector`. |
| Source says “Source unavailable” | Keep Metro running and use a development bundle with source maps. Some components do not yield a project call site. |
| Modal or native sheet cannot be selected | Mount the matching annotation layer inside that surface. |
| MCP does not connect | Run `npx -y @mobmark/mcp doctor` and enter the URL it prints. Check that the phone can reach the computer's network address and that the agent loaded the server for the same project. See [@mobmark/mcp](https://www.npmjs.com/package/@mobmark/mcp). |

## License

[MIT](LICENSE)
