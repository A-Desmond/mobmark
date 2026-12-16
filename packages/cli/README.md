# MobMark CLI

Install MobMark from the directory containing your Expo app’s `package.json`. The app must already have Expo installed.

## MobMark packages

| Package | What it does | Do you need it? |
| --- | --- | --- |
| [@mobmark/sdk](https://www.npmjs.com/package/@mobmark/sdk) | Annotation UI inside your Expo or React Native app | Yes |
| [@mobmark/mcp](https://www.npmjs.com/package/@mobmark/mcp) | Delivers annotations from the app to your coding agent | Optional |
| **@mobmark/cli** (this package) | One-command installer for the SDK and its dependencies | Optional |

```bash
npx @mobmark/cli init
npx @mobmark/cli init --with-mcp
npx @mobmark/cli init --dry-run
```

```text
┌─────────────────┐    ┌────────────────────┐    ┌─────────────────┐
│ Detect Expo SDK ├───►│ Install missing    ├───►│ Check versions  │
│ and lockfile    │    │ SDK and native deps│    │ with Expo CLI   │
└─────────────────┘    └────────────────────┘    └─────────────────┘
```

Add `--with-mcp` to include the optional MCP server package in the same install. It is added to `devDependencies` because it runs on the development computer, not in the app. Packages already listed in `dependencies` or `devDependencies` are not installed again. The installer accepts Expo 54–58. It uses your local Expo CLI with npm, pnpm, Yarn or Bun. It checks the nearest package manager declaration or lockfile, including workspace parents. If several lockfiles share a directory, specify `packageManager` in the app manifest.

After Expo verifies the installation, the installer adds `/.mobmark/` to the app’s `.gitignore`, so MobMark data is never committed if you keep it inside the project with `--data-dir`. By default, the MCP server stores feedback and credentials in a per-project user data folder outside the repository. Use `--dry-run` to preview installer changes without writing files.

Existing dependency ranges stay in place. If Expo reports a mismatch, review the reported package versions and rerun `npx expo install --check` after adjusting them. Rebuild custom development clients when adding native packages.

## What's next

The installer leaves your application source and coding agent configuration to you.

1. **Add the provider** above your navigator. See [@mobmark/sdk](https://www.npmjs.com/package/@mobmark/sdk#add-the-development-provider) for Expo Router and other setups.

   ```tsx
   import { MobmarkProvider } from '@mobmark/sdk/auto';

   <MobmarkProvider>
     <NavigationRoot />
   </MobmarkProvider>
   ```

2. **Use it on its own:** annotate, tap **Copy all**, and paste into any agent.
3. **Or connect an agent:** set up [@mobmark/mcp](https://www.npmjs.com/package/@mobmark/mcp) to send annotations directly.

## License

[MIT](LICENSE)
