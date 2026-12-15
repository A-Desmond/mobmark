---
"@mobmark/sdk": minor
"@mobmark/mcp": minor
"@mobmark/cli": minor
---

Initial release of MobMark, which turns feedback from a running Expo or React Native app into context a coding agent can use.

- `@mobmark/sdk`: tap a component or draw over an area, describe the change and optionally attach a screenshot. Annotations include the component, its source location when available, hierarchy and bounds. Works in Expo Go and development builds for Expo SDK 54–58, including inside native modals and sheets, and is left out of release builds.
- `@mobmark/mcp`: receives annotations from the phone and gives coding agents MCP tools to read requests, view screenshots, reply, and acknowledge, resolve or dismiss each one. Data is stored per project outside the repository.
- `@mobmark/cli`: `npx @mobmark/cli init` installs the SDK and its native dependencies for your Expo SDK, and `--with-mcp` adds the MCP server as a development dependency.
