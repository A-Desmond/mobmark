# @mobmark/mcp

## 0.2.1

## 0.2.0

## 0.1.1

### Patch Changes

- Each package page now lists all three MobMark packages and links to the others. The SDK guide explains how to use MobMark without MCP by copying annotations as Markdown, the MCP guide states that it needs the SDK in your app, and the installer guide lists what to do after `init`.

## 0.1.0

### Minor Changes

- 656e56b: Initial release of MobMark, which turns feedback from a running Expo or React Native app into context a coding agent can use.

  - `@mobmark/sdk`: tap a component or draw over an area, describe the change and optionally attach a screenshot. Annotations include the component, its source location when available, hierarchy and bounds. Works in Expo Go and development builds for Expo SDK 54–58, including inside native modals and sheets, and is left out of release builds.
  - `@mobmark/mcp`: receives annotations from the phone and gives coding agents MCP tools to read requests, view screenshots, reply, and acknowledge, resolve or dismiss each one. Data is stored per project outside the repository.
  - `@mobmark/cli`: `npx @mobmark/cli init` installs the SDK and its native dependencies for your Expo SDK, and `--with-mcp` adds the MCP server as a development dependency.
