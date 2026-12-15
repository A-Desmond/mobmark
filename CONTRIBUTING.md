# Working on MobMark

Use Node 24 and the workspace version of pnpm. From the repository root, run the following checks.

```sh
pnpm install --frozen-lockfile
pnpm peers check
pnpm typecheck
pnpm check
pnpm test:ci
pnpm --filter example check
```

The SDK tests compile the TypeScript package before loading it. The final integration test runs the built SDK client against the HTTP handler, SQLite and MCP tools. It substitutes Expo file access and network transport. The separate network tests need permission to listen on localhost.

## Formatting and linting

Use the root Biome configuration with Ultracite presets. The pinned tool versions are Ultracite 7.3.2 and Biome 2.4.8. Run `pnpm fix` to format, organize imports and apply safe lint fixes. Run `pnpm check` for the same checks without writing files. CI runs this check along with type checking and tests. The recommended VS Code extension formats supported files on save.

Formatting uses two spaces, single quotes, trailing commas and a 100-character line width. Checks cover the packages, example and scripts. Native build directories, generated output, dependencies and local MCP data are excluded. Markdown and YAML documentation are outside this formatter's coverage.

The root configuration preserves existing route filenames, public type declarations, namespace imports, explicit async `void` calls and package export files. Hook dependency checks use error severity throughout the workspace. Depend on stable shared-value objects rather than reading their animated values in dependency arrays. Review fixes before committing, especially where React component function names or development-only imports affect runtime behavior.

`pnpm typecheck` builds SDK declarations, checks the SDK and example with TypeScript, and checks MCP and CLI JavaScript using `checkJs`. The JavaScript configuration allows implicit types while explicit JSDoc coverage grows. SDK strictness, unchecked index checks and exact optional property types stay enabled.

## Compatibility

Run `node scripts/check-expo.mjs 54` to test a single Expo release. Use SDK numbers 54 through 58. Each job downloads the selected Expo release and uses its native module manifest to install npm tarballs of all three packages in a temporary app outside the workspace. The job checks each installed package’s path, license and metadata, runs the two command-line tools, checks the consumer types, validates dependencies and builds Android and iOS bundles in both modes. It checks for the annotation editor and device registration route in development and rejects them in production.

For an offline check of the example’s Expo version, use `node scripts/check-expo.mjs 58 --offline`. This uses the local Expo manifest and installed native versions, then installs the tarballs and dependencies in a fresh app from the pnpm cache. The cache must contain all required packages.

## Device checks

Use the example's Today, Done and Lab tabs on both platforms. Record the Expo, React Native, OS and device versions with the result.

| Exercise | Expected result |
| --- | --- |
| Tap a nested label, then draw on a card | The editor opens and shows a matching source when available. Save twice without reopening the toolbar. |
| Open Lab's modal and sheet | Select an element inside each surface and verify the screenshot crop. |
| Save, reload and edit on another screen | The original screenshot remains. A missing screenshot cannot be captured from the wrong screen. |
| Connect, stop the receiver, copy twice, restart | Pending uploads recover. The same revision appears once. |
| Edit on mobile before an agent resolves | A stale revision is rejected. The new request stays pending. |
| Move the app to the background | The change subscription closes and resumes on return. |
| Launch a release build | The app has no annotation controls. |

## Performance checks

Run the example on a physical device in development. Filter the console for `[MobMark]`. Each line reports the latest duration and the 95th percentile (p95) of up to 100 samples per operation. Reload between runs. Collect at least 30 samples per operation on the same device and build. Include the first selection and slow interactions. Check regular screens and native surfaces in separate runs.

| Operation | Measured interval | Target p95 |
| --- | --- | --- |
| Tap or draw | Gesture release to layout of the selection highlight | Under 150 ms |
| Editor | Gesture release to the sheet reaching its open position, including the 300 ms highlight preview | Report separately |
| Toolbar | Button press handler to the end of the menu animation | Under 100 ms |
| Save without screenshot | Save handler to React committing the closed editor and updated list in memory | Under 50 ms |
| MCP status | Server event timestamp to receipt during a live subscription, with synchronized phone and computer clocks | Under 500 ms |

These are performance goals. Tap and draw timings exclude the time spent holding a gesture. Source lookup may finish after the editor opens. Native modals and sheets also require a snapshot before dismissal. Save timings exclude asynchronous storage and uploads. MCP latency is an estimate and excludes historical events received on reconnect.

Background the app during an upload and check that the receiver stops getting new requests. Foreground the app and verify that pending work resumes. Also compare memory after repeated captures and removals.

## Releases

Run `pnpm changeset` to describe user-visible changes. Run `pnpm version-packages` in a release branch to apply changesets and generate changelogs, then review version numbers, package contents and the lockfile.

The manual **Publish a MobMark package** workflow runs checks before publishing the selected package from main. Configure the npm trusted publisher for each package with `publish.yml` and the `npm` environment before using it. For a first release, verify npm ownership and package access. Release the SDK and MCP together, then the installer. They use the same device session protocol, so the changesets configuration gives them the same version number.
