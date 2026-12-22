# MobMark example

This Expo SDK 58 app is a small daily planner for trying `@mobmark/sdk`. Expo Router provides real **Today**, **Done**, and **Lab** tabs, plus stack routes for the Lab screens. Today lets you add and complete tasks; Done lets you restore or delete them. Todo items are kept in memory and reset when the app reloads; MobMark annotations use the separate persistent `annotation-storage.ts` adapter.

From the repository root:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm --filter example start --clear
```

Scan the QR code with Expo Go for SDK 58. Everything MobMark uses, including screenshots, works in Expo Go. To use a development build instead, run `npx expo run:ios` or `npx expo run:android` from `apps/example`. The phone and computer must be on the same network, because the phone sends feedback to the MCP receiver on your computer. If Metro's local discovery fails, `--tunnel` can still load the app, but MobMark can no longer find the receiver automatically; enter the URL from `mcp:doctor` under **Settings → MCP**.

The example uses the packages in this checkout, so connect your agent to the checkout's MCP server. Configure the agent to launch:

```bash
node /absolute/path/to/checkout/packages/mcp/src/cli.mjs server --project /absolute/path/to/checkout/apps/example
```

The agent starts this command when it loads its MCP servers. Run `pnpm --filter example mcp:doctor` to see the computer's phone-facing URL. In the app, open MobMark **Settings** and tap **Connect**, or enter that URL manually. The optional `pnpm --filter example mcp:http` command starts just the phone-facing server.

To test annotations, open the floating MobMark control, then tap a task card, the **Today** title, the **Morning focus** image or another component. Hold briefly and drag to select an area. Use the **Lab** tab to test a native modal or bottom sheet. Each Lab page is in its own source file under `screens/`; for example, selecting a row on Settings should report `apps/example/screens/settings/SettingsScreen.tsx`. The source path for a drawn area comes from a component sampled inside its bounds.

Saved annotations can be copied from **View all**. When connected, copying sends them to MCP. Screenshots stay local to the phone until sent to MCP; copied Markdown omits the phone's file path. The example uses `MobmarkProvider`, `AnnotationModalLayer`, and `AnnotationSheetLayer` from `@mobmark/sdk/auto`. Each native layer is mounted inside its corresponding modal or sheet. The package enables inspection in development and supplies its own inspector.

The **Morning focus** photo is "Sunrise Bettmerhorn snowy mountains" by Sam Ferrara, released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/) and published on [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Sunrise_Bettmerhorn_snowy_mountains_(Unsplash).jpg).
