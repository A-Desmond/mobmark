# MobMark

MobMark turns feedback from a running Expo or React Native app into context a coding agent can use. Select a component or draw over an area, describe the change on your device, and send the request to an agent through MCP.

https://github.com/user-attachments/assets/7807f9fa-19d0-4533-b329-82411513da21

```text
┌───────────────────────┐              ┌───────────────────────┐
│ Mobile app            │              │ Coding agent          │
│ MobMark SDK           │              │ MCP client            │
└───────────┬───────────┘              └───────────┬───────────┘
            │ HTTP                                 │ stdio
            ▼                                      ▼
┌───────────────────────┐              ┌───────────────────────┐
│ Local HTTP receiver   │◄─────────────┤ MobMark MCP tools     │
└───────────┬───────────┘              └───────────────────────┘
            ▼
┌───────────────────────┐
│ SQLite and screenshots│
└───────────────────────┘
```

| Guide | What it covers |
| --- | --- |
| [Installer](packages/cli/README.md) | One-command Expo setup and optional MCP installation |
| [SDK guide](packages/sdk/README.md) | Installation, annotation UI, native modals and sheets, persistence, and API |
| [MCP guide](packages/mcp/README.md) | Agent setup, connection checks, MCP tools, and request status |
| [Example guide](apps/example/README.md) | Running the Expo todo app and testing selection on different screens |

## How it works

1. Tap the floating MobMark control while the app runs in development, in Expo Go or a development build.
2. Tap a component or hold and drag to mark an area. MobMark captures its component details and source location when available.
3. Write your request, optionally include a screenshot, and save the annotation.
4. Open **View all** and tap **Copy all**. MobMark copies formatted Markdown and, when connected, sends the annotations to MCP.
5. Ask your coding agent to check pending feedback. The agent can inspect the request, read an attached screenshot, and post a reply or resolution that appears in the app.

For example, an annotation can identify `apps/example/screens/settings/SettingsScreen.tsx:42:11` alongside the selected component, its bounds and hierarchy, and the requested change. Source locations depend on React Native inspection and Metro.

## SDK architecture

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

The inspector first checks the selected component for a source location. If that fails, it asks Metro to translate stack frames. Local storage and MCP delivery are optional.

## Add MobMark to an app

The SDK supports Expo SDK **54–58**. From your app directory, install the SDK and its Expo-compatible native dependencies with one command:

```bash
npx @mobmark/cli init
```

To include the optional MCP server package as a development dependency in the same installation, use:

```bash
npx @mobmark/cli init --with-mcp
```

The installer detects your Expo SDK and package manager, selects compatible native dependency versions, and checks the resulting installation. Preview its actions with `--dry-run`. See the [installer guide](packages/cli/README.md) and [SDK compatibility guide](packages/sdk/README.md#compatibility) for details.

MobMark runs whenever the app is in development mode (`__DEV__`): in Expo Go or in a development build. Every native module it uses, including `react-native-view-shot` for screenshots, is included in Expo Go. Expo Go must support your project's Expo SDK version; if it does not, or your app already needs custom native code, use a development build and rebuild it after installing MobMark. Release builds never include the annotation UI.

Mount the provider above your navigator. Keep any providers your app uses in production.

```tsx
import { MobmarkProvider } from '@mobmark/sdk/auto';

<MobmarkProvider>
  <NavigationRoot />
</MobmarkProvider>
```

`MobmarkProvider` enables the annotation UI in development and renders the app content in production. It supplies its own React Native inspector. For content inside a React Native `Modal` or native bottom sheet, mount `AnnotationModalLayer` or `AnnotationSheetLayer` from the same entry point inside that surface. See [native modals and sheets](packages/sdk/README.md#native-modals-and-sheets) for examples.

Annotations live in memory by default. An optional persistence adapter can retain them across reloads. The [SDK guide](packages/sdk/README.md#optional-persistence) covers the adapter and screenshot storage.

## Connect a coding agent

The separate `@mobmark/mcp` package runs on the development computer and requires **Node.js 22.13 or newer**. Configure your MCP client to launch it for the app project:

```json
{
  "mcpServers": {
    "mobmark": {
      "command": "npx",
      "args": ["-y", "@mobmark/mcp", "server", "--project", "/absolute/path/to/your/app"]
    }
  }
}
```

Restart the agent or reload its MCP servers. From the app's project root, check the connection and get the URL for your device:

```bash
npx -y @mobmark/mcp doctor
```

In an Expo development session, MobMark finds the server through Metro and connects by itself, and it reconnects after a reload. Otherwise, open **MobMark → Settings → MCP**, enter the address from `doctor`, and tap **Connect**. The phone and computer must be on the same trusted network. `doctor` checks the running server; it does not start one.

After **Copy all** sends feedback, ask your agent: “Check pending MobMark annotations and work on them.” Connecting MCP alone does not start a coding task. The [MCP guide](packages/mcp/README.md#agent-workflow) describes how agents read, acknowledge, reply to, and resolve requests.

### What the agent receives

- The request, component name, selection type, and any available source path, hierarchy, bounds, or nearby text.
- Screenshot metadata with the annotation; image bytes are loaded only when the agent calls `mobmark_get_screenshot`.
- A reply thread and status. The agent uses `mobmark_get_pending` for queued requests, then can acknowledge, resolve, or dismiss each one.

Copied Markdown includes text and source context but excludes phone-local screenshot paths and image bytes. MobMark stores sent annotations and screenshots in a per-project folder in your user data directory, outside the app repository. See the [MCP guide](packages/mcp/README.md#where-data-is-stored) for storage locations and custom `--data-dir` settings. MobMark creates a device key automatically and binds it to the session. Anyone who can reach the receiver can start a new session. Use a trusted network because HTTP carries the key and feedback in clear text.

## Run the example

The [Expo todo example](apps/example/README.md) has **Today**, **Done**, and **Lab** tabs. Lab includes separate screens for component, modal, and native sheet inspection.

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm --filter example start --clear
```

Scan the QR code with Expo Go for SDK 58, or build the example with `npx expo run:ios` or `npx expo run:android`. The example uses the packages from this checkout, so connect your agent to the checkout's MCP server as described in the [example guide](apps/example/README.md).

## Repository layout

| Path | Purpose |
| --- | --- |
| [`packages/cli`](packages/cli/README.md) | Detect the app SDK and install missing dependencies |
| [`packages/sdk`](packages/sdk/README.md) | Mobile annotation UI, component inspection, screenshots, Markdown, and MCP sync |
| [`packages/mcp`](packages/mcp/README.md) | HTTP receiver, project data store, and MCP tools for coding agents |
| [`apps/example`](apps/example/README.md) | Expo app for trying the SDK on regular screens and native surfaces |

See [contributing](CONTRIBUTING.md) for checks, device testing and releases.

The annotation control uses a Solar Icons pen icon by [480 Design](https://www.figma.com/community/file/1166831539721848736), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## License

[MIT](LICENSE)
