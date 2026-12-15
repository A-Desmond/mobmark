import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';

const major = Number(process.argv[2]);
assert([54, 55, 56, 57, 58].includes(major));
const offline = process.argv.includes('--offline');
if (offline) {
  process.env.EXPO_OFFLINE = '1';
}
const app = mkdtempSync(join(tmpdir(), 'mobmark-compat-'));
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const run = (file, args, cwd = app) => execFileSync(file, args, { cwd, stdio: 'inherit' });
function expoRelease() {
  if (offline) {
    const dir = resolve('apps/example/node_modules/expo');
    const { version } = json(join(dir, 'package.json'));
    assert.equal(
      Number(version.split('.')[0]),
      major,
      'Offline checks require the example Expo version',
    );
    return {
      version,
      bundled: json(join(dir, 'bundledNativeModules.json')),
    };
  }
  const [expo] = JSON.parse(
    execFileSync('npm', ['pack', `expo@~${major}.0.0`, '--json'], {
      cwd: app,
      encoding: 'utf8',
    }),
  );
  const bundled = JSON.parse(
    execFileSync('tar', ['-xOzf', expo.filename, 'package/bundledNativeModules.json'], {
      cwd: app,
      encoding: 'utf8',
    }),
  );
  return { version: expo.version, bundled };
}

try {
  const { version, bundled } = expoRelease();
  const pkg = json(resolve('packages/sdk/package.json'));
  const deps = { expo: version, 'react-dom': bundled['react-dom'] };
  const packages = ['sdk', 'cli', 'mcp'];
  for (const name of packages) {
    const dir = resolve('packages', name);
    run('npm', ['pack', '--silent', '--pack-destination', app], dir);
    const archive = readdirSync(app).find(
      (file) => file.startsWith(`mobmark-${name}-`) && file.endsWith('.tgz'),
    );
    assert(archive);
    deps[`@mobmark/${name}`] = `file:./${archive}`;
  }
  for (const name of Object.keys(pkg.peerDependencies)) {
    if (name === 'expo') {
      continue;
    }
    assert(bundled[name], `${name} missing in Expo ${major}`);
    deps[name] = offline
      ? json(resolve('apps/example/node_modules', name, 'package.json')).version
      : bundled[name];
  }
  writeFileSync(
    join(app, 'package.json'),
    JSON.stringify({
      name: 'mobmark-check',
      private: true,
      version: '1.0.0',
      main: 'index.tsx',
      dependencies: deps,
      devDependencies: {
        '@types/react': '^19.1.0',
        typescript: '~5.9.3',
        '@babel/core': '^7.26.0',
      },
    }),
  );
  writeFileSync(
    join(app, 'app.json'),
    JSON.stringify({
      expo: {
        name: 'MobMark',
        slug: 'mobmark-check',
        newArchEnabled: true,
      },
    }),
  );
  writeFileSync(
    join(app, 'tsconfig.json'),
    JSON.stringify({
      extends: 'expo/tsconfig.base',
      compilerOptions: { strict: true },
    }),
  );
  writeFileSync(
    join(app, 'index.tsx'),
    [
      "import React from 'react';",
      "import {registerRootComponent} from 'expo';",
      "import {Text} from 'react-native';",
      "import {MobmarkProvider} from '@mobmark/sdk/auto';",
      'registerRootComponent(function App(){return <MobmarkProvider><Text>Test fixture</Text></MobmarkProvider>});',
    ].join('\n'),
  );
  if (offline) {
    run('pnpm', ['install', '--offline', '--strict-peer-dependencies']);
  } else {
    run('npm', ['install', '--no-audit', '--no-fund', '--strict-peer-deps']);
  }
  for (const name of packages) {
    const dir = realpathSync(join(app, 'node_modules/@mobmark', name));
    assert(dir.startsWith(realpathSync(app) + sep), `Workspace dependency leaked into ${name}`);
    const manifest = json(join(dir, 'package.json'));
    assert.equal(manifest.name, `@mobmark/${name}`);
    assert.equal(manifest.license, 'MIT');
    assert.equal(
      readFileSync(join(dir, 'LICENSE'), 'utf8'),
      readFileSync(resolve('LICENSE'), 'utf8'),
    );
    assert.equal(manifest.repository.directory, `packages/${name}`);
    assert(manifest.author && manifest.homepage && manifest.bugs.url && manifest.repository.url);
  }
  run('node_modules/.bin/mobmark', ['help']);
  run('node_modules/.bin/mobmark-init', ['init', '--dry-run']);

  run('node_modules/.bin/tsc', ['--noEmit']);
  // The installed CLI uses this app's Expo binary for its dependency check.
  run('node_modules/.bin/mobmark-init', ['init']);
  assert.match(readFileSync(join(app, '.gitignore'), 'utf8'), /^\/\.mobmark\/$/m);
  for (const dev of [true, false]) {
    const dir = dev ? 'development' : 'production';
    run('node_modules/.bin/expo', [
      'export',
      '--platform',
      'ios',
      '--platform',
      'android',
      '--no-bytecode',
      '--output-dir',
      dir,
      ...(dev ? ['--dev'] : []),
    ]);
    for (const platform of ['ios', 'android']) {
      const output = join(app, dir, '_expo/static/js', platform);
      const bundles = readdirSync(output).filter((file) => file.endsWith('.js'));
      assert(bundles.length);
      const body = bundles.map((file) => readFileSync(join(output, file), 'utf8')).join('\n');
      for (const marker of ['What should change?', '/v1/device-key', '/v1/device/ready']) {
        assert.equal(body.includes(marker), dev, `${platform} ${dir} ${marker}`);
      }
    }
  }
} finally {
  rmSync(app, { recursive: true, force: true });
}
