import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  defaultDataDirectory,
  prepareDataDirectory,
  protectDataDirectory,
} from '../src/data-directory.mjs';

test('moves project data outside the repository and preserves the agent credential', async () => {
  const project = await mkdtemp(join(tmpdir(), 'mobmark-migration-'));
  const legacy = join(project, '.mobnotation');
  const previousDataHome = process.env.XDG_DATA_HOME;
  process.env.XDG_DATA_HOME = join(project, 'user-data');
  const destination = defaultDataDirectory(project);
  try {
    await mkdir(legacy);
    await writeFile(join(legacy, 'agent-token'), 'existing-token');
    assert.equal(await prepareDataDirectory(project), destination);
    assert.equal(await readFile(join(destination, 'agent-token'), 'utf8'), 'existing-token');
  } finally {
    if (previousDataHome === undefined) {
      delete process.env.XDG_DATA_HOME;
    } else {
      process.env.XDG_DATA_HOME = previousDataHome;
    }
    await rm(destination, { recursive: true, force: true });
    await rm(project, { recursive: true, force: true });
  }
});

test('an active legacy server keeps its data directory until it exits', async () => {
  const project = await mkdtemp(join(tmpdir(), 'mobmark-active-'));
  const legacy = join(project, '.mobnotation');
  try {
    await mkdir(legacy);
    await writeFile(join(legacy, 'server.pid'), String(process.pid));
    assert.equal(await prepareDataDirectory(project), legacy);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
});

test('a custom data directory may be the project-local .mobmark folder', async () => {
  const project = await mkdtemp(join(tmpdir(), 'mobmark-local-'));
  const local = join(project, '.mobmark');
  try {
    await mkdir(local);
    await writeFile(join(local, 'agent-token'), 'existing-token');
    assert.equal(await prepareDataDirectory(project, local), local);
    await mkdir(join(project, '.mobnotation'));
    await assert.rejects(prepareDataDirectory(project, local), /exists in both/);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
});

test('Git ignores credentials, SQLite files and screenshots even without CLI setup', async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'mobmark-git-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync('git', ['-c', 'core.excludesFile=/dev/null', ...args], {
      cwd: project,
      encoding: 'utf8',
    });
  git('init', '-q');
  for (const name of ['.mobmark', '.mobnotation', 'custom']) {
    const dir = join(project, name);
    await mkdir(dir);
    const ignore = join(dir, '.gitignore');
    if (name === 'custom') {
      await writeFile(ignore, 'existing-rule');
    }
    await protectDataDirectory(dir);
    const rules = await readFile(ignore, 'utf8');
    await protectDataDirectory(dir);
    assert.equal(await readFile(ignore, 'utf8'), rules);
    const paths = [
      'agent-token',
      'server.pid',
      'annotations.sqlite',
      'annotations.sqlite-wal',
      'annotations.sqlite-shm',
      `images/${'b'.repeat(64)}.png`,
    ].map((file) => `${name}/${file}`);
    assert.deepEqual(
      git('check-ignore', '--', ...paths)
        .trim()
        .split('\n'),
      paths,
    );
  }
  assert.equal(
    git(
      'check-ignore',
      '--',
      'custom/existing-rule',
      'custom/App.tsx',
      'custom/images/logo.png',
      'App.tsx',
    ),
    'custom/existing-rule\n',
  );
});
