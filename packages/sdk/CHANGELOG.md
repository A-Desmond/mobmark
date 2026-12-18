# @mobmark/sdk

## 0.2.1

### Patch Changes

- Add a demo of MobMark with a coding agent to the README.

## 0.2.0

### Minor Changes

- Restyle the floating button: the pen icon is white on the dark button in light mode and black on the white button in dark mode, with a slightly thicker border in a matching shade of grey instead of blue.
- Reconnect to MCP after the app reloads. Without a persistence adapter, MobMark now remembers its MCP connection and session in the app's cache folder, and connects by itself to the server it finds through Metro, retrying until that server starts. Tapping Disconnect stops automatic connection until you connect again.

## 0.1.1

### Patch Changes

- Each package page now lists all three MobMark packages and links to the others. The SDK guide explains how to use MobMark without MCP by copying annotations as Markdown, the MCP guide states that it needs the SDK in your app, and the installer guide lists what to do after `init`.

## 0.1.0

### Minor Changes

- 656e56b: Initial release of MobMark, which turns feedback from a running Expo or React Native app into context a coding agent can use.

  - `@mobmark/sdk`: tap a component or draw over an area, describe the change and optionally attach a screenshot. Annotations include the component, its source location when available, hierarchy and bounds. Works in Expo Go and development builds for Expo SDK 54–58, including inside native modals and sheets, and is left out of release builds.
  - `@mobmark/mcp`: receives annotations from the phone and gives coding agents MCP tools to read requests, view screenshots, reply, and acknowledge, resolve or dismiss each one. Data is stored per project outside the repository.
  - `@mobmark/cli`: `npx @mobmark/cli init` installs the SDK and its native dependencies for your Expo SDK, and `--with-mcp` adds the MCP server as a development dependency.
