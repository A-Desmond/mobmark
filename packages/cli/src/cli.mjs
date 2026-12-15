#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, lstatSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const sdkModules = [
  'expo-clipboard',
  'expo-file-system',
  'react-native-gesture-handler',
  'react-native-reanimated',
  'react-native-safe-area-context',
  'react-native-svg',
  'react-native-view-shot',
  'react-native-worklets',
];
const managers = {
  pnpm: ['pnpm-lock.yaml'],
  yarn: ['yarn.lock'],
  bun: ['bun.lock', 'bun.lockb'],
  npm: ['package-lock.json', 'npm-shrinkwrap.json'],
};
// Expo forwards arguments after `--` to the package manager on every supported SDK.
const devFlags = {
  pnpm: '--save-dev',
  yarn: '--dev',
  bun: '--dev',
  npm: '--save-dev',
};
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
function manager(directory) {
  let dir = directory;
  while (true) {
    const manifest = join(dir, 'package.json');
    const name = existsSync(manifest) && read(manifest).packageManager?.split('@')[0];
    if (name && Object.hasOwn(managers, name)) {
      return name;
    }
    const matches = Object.entries(managers).filter(([, files]) =>
      files.some((file) => existsSync(join(dir, file))),
    );
    if (matches.length > 1) {
      throw new Error('Multiple lockfiles. Set packageManager in package.json.');
    }
    if (matches.length) {
      return matches[0][0];
    }
    if (dirname(dir) === dir) {
      return 'npm';
    }
    dir = dirname(dir);
  }
}
function ignoreLocalData(dryRun) {
  const path = resolve('.gitignore');
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) {
    throw new Error('Expected .gitignore to be a regular file.');
  }
  const text = stat ? readFileSync(path, 'utf8') : '';
  if (/^\/?\.mobmark\/?$/m.test(text)) {
    return;
  }
  console.log('Add /.mobmark/ to .gitignore');
  if (dryRun) {
    return;
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const prefix = text && !text.endsWith('\n') ? eol : '';
  appendFileSync(path, `${prefix}/.mobmark/${eol}`);
}

function init() {
  const args = process.argv.slice(2);
  if (
    args[0] !== 'init' ||
    args.slice(1).some((arg) => !['--dry-run', '--with-mcp'].includes(arg))
  ) {
    console.log('Usage: npx @mobmark/cli init [--with-mcp] [--dry-run]');
    if (args.length && !args.includes('--help')) {
      process.exitCode = 1;
    }
    return;
  }
  const manifest = resolve('package.json');
  if (!existsSync(manifest)) {
    throw new Error('Run init in the Expo app directory.');
  }
  const app = read(manifest);
  const deps = { ...app.devDependencies, ...app.dependencies };
  if (!deps.expo) {
    throw new Error('Expected expo in the app dependencies.');
  }
  const require = createRequire(manifest);
  const file = require.resolve('expo/package.json');
  const expo = read(file);
  const major = Number(expo.version.split('.')[0]);
  if (!Number.isInteger(major) || major < 54 || major > 58) {
    throw new Error(`Expected Expo SDK 54 through 58. Found ${expo.version}`);
  }
  const cli = resolve(dirname(file), typeof expo.bin === 'string' ? expo.bin : expo.bin.expo);
  const pm = manager(process.cwd());
  const withMcp = args.includes('--with-mcp');
  const missing = ['@mobmark/sdk', ...sdkModules].filter((name) => !deps[name]);
  // The MCP server runs on the development computer, never in the app bundle.
  const missingDev = withMcp && !deps['@mobmark/mcp'] ? ['@mobmark/mcp'] : [];
  const dryRun = args.includes('--dry-run');
  console.log(`Expo SDK ${major} · ${pm}`);
  function run(args) {
    console.log(`expo ${args.join(' ')}`);
    if (dryRun) {
      return;
    }
    const result = spawnSync(process.execPath, [cli, ...args], {
      stdio: 'inherit',
    });
    if (result.error) {
      throw result.error;
    }
    if (result.status !== 0) {
      throw new Error('Expo reported an error. Check its output above.');
    }
  }
  if (missing.length) {
    run(['install', ...missing, `--${pm}`]);
  }
  if (missingDev.length) {
    run(['install', ...missingDev, `--${pm}`, '--', devFlags[pm]]);
  }
  run(['install', '--check']);
  ignoreLocalData(dryRun);
  if (!dryRun) {
    console.log('Wrap your navigation root with MobmarkProvider from @mobmark/sdk/auto.');
  }
}
try {
  init();
} catch (error) {
  console.error(`MobMark: ${error.message}`);
  process.exitCode = 1;
}
