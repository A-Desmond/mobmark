import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
const sdk = JSON.parse(readFileSync(new URL('../../sdk/package.json', import.meta.url)));
for (const [major, pm] of [
  [53, 'npm'],
  [54, 'npm'],
  [55, 'bun'],
  [56, 'yarn'],
  [57, 'pnpm'],
  [58, 'pnpm'],
]) {
  test(`Expo ${major} with ${pm}`, (t) => {
    const root = mkdtempSync(join(tmpdir(), 'mobmark-init-'));
    t.after(() =>
      rmSync(root, {
        recursive: true,
        force: true,
      }),
    );
    const dir = join(root, 'node_modules/expo');
    mkdirSync(dir, { recursive: true });
    const manifest = {
      packageManager: `${pm}@1`,
      dependencies: {
        expo: String(major),
      },
      // Packages already listed as dev dependencies are not installed again.
      devDependencies: {
        'react-native-svg': '15',
      },
    };
    writeFileSync(join(root, 'package.json'), JSON.stringify(manifest));
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        version: `${major}.0.0`,
        bin: {
          expo: 'cli.cjs',
        },
      }),
    );
    const log = join(root, 'commands');
    writeFileSync(
      join(dir, 'cli.cjs'),
      "require('node:fs').appendFileSync('commands',JSON.stringify(process.argv.slice(2))+'\\n')",
    );
    const run = (...args) =>
      spawnSync(process.execPath, [cli, 'init', ...args], {
        cwd: root,
        encoding: 'utf8',
      });
    const ignore = join(root, '.gitignore');
    const rulesBySdk = {
      54: 'dist/\r\n.env',
      55: '.mobmark/\n',
    };
    const rules = rulesBySdk[major] ?? '';
    if (rules) {
      writeFileSync(ignore, rules);
    }
    const preview = run('--dry-run');
    assert.equal(existsSync(ignore), Boolean(rules));
    if (rules) {
      assert.equal(readFileSync(ignore, 'utf8'), rules);
    }
    assert.equal(existsSync(log), false);
    if (major < 54) {
      assert.equal(preview.status, 1);
      return;
    }
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    const [install, check] = readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    const native = Object.keys(sdk.peerDependencies).filter(
      (name) =>
        !(
          ['expo', 'react', 'react-native'].includes(name) ||
          Object.hasOwn(manifest.dependencies, name) ||
          Object.hasOwn(manifest.devDependencies, name)
        ),
    );
    assert.deepEqual(install, ['install', '@mobmark/sdk', ...native, `--${pm}`]);
    assert.deepEqual(check, ['install', '--check']);
    // Simulate the manifest updates that the recording Expo CLI doesn't perform.
    for (const name of install.slice(1, -1)) {
      manifest.dependencies[name] = '1.0.0';
    }
    writeFileSync(join(root, 'package.json'), JSON.stringify(manifest));
    writeFileSync(log, '');
    const expected = major === 54 ? `${rules}\r\n/.mobmark/\r\n` : rules || '/.mobmark/\n';
    assert.equal(readFileSync(ignore, 'utf8'), expected);
    assert.equal(run().status, 0);
    assert.deepEqual(JSON.parse(readFileSync(log, 'utf8')), ['install', '--check']);
    writeFileSync(log, '');
    assert.equal(readFileSync(ignore, 'utf8'), expected);
    const withMcp = run('--with-mcp');
    assert.equal(withMcp.status, 0, withMcp.stderr);
    const [mcpInstall, mcpCheck] = readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    const devFlag = ['yarn', 'bun'].includes(pm) ? '--dev' : '--save-dev';
    assert.deepEqual(mcpInstall, ['install', '@mobmark/mcp', `--${pm}`, '--', devFlag]);
    assert.deepEqual(mcpCheck, ['install', '--check']);
    manifest.devDependencies['@mobmark/mcp'] = '1.0.0';
    writeFileSync(join(root, 'package.json'), JSON.stringify(manifest));
    writeFileSync(log, '');
    assert.equal(run('--with-mcp').status, 0);
    assert.deepEqual(JSON.parse(readFileSync(log, 'utf8')), ['install', '--check']);
  });
}
