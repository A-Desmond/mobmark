import { createHash } from 'node:crypto';
import { access, appendFile, cp, lstat, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { homedir, platform } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

export function defaultDataDirectory(root) {
  const project = resolve(root);
  const projectId = createHash('sha256').update(project).digest('hex').slice(0, 16);
  let base;
  if (platform() === 'darwin') {
    base = join(homedir(), 'Library', 'Application Support');
  } else if (platform() === 'win32') {
    base = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
  } else {
    base = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
  }
  return join(resolve(base), 'MobMark', `${basename(project)}-${projectId}`);
}

async function activeServer(directory) {
  try {
    const pid = Number((await readFile(join(directory, 'server.pid'), 'utf8')).trim());
    if (!Number.isSafeInteger(pid) || pid <= 0) {
      return false;
    }
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      if (error.code === 'EPERM') {
        return true;
      }
      if (error.code !== 'ESRCH') {
        throw error;
      }
      return false;
    }
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

/** Move existing project-local data outside the repository on first use. */
export async function prepareDataDirectory(root, override) {
  const destination = override ? resolve(override) : defaultDataDirectory(root);
  // A custom --data-dir may be the legacy folder itself; that is not a second copy.
  const legacy = [join(resolve(root), '.mobmark'), join(resolve(root), '.mobnotation')].filter(
    (source) => source !== destination,
  );
  if (await exists(destination)) {
    for (const source of legacy) {
      if (await exists(source)) {
        throw new Error(
          `MobMark data exists in both ${source} and ${destination}. Move or merge the older data before continuing.`,
        );
      }
    }
    return destination;
  }
  for (const source of legacy) {
    if (!(await exists(source))) {
      continue;
    }
    // Keep using data held by an older live receiver until it exits.
    if (await activeServer(source)) {
      return source;
    }
    await mkdir(dirname(destination), { recursive: true });
    try {
      await rename(source, destination);
    } catch (error) {
      if (error.code !== 'EXDEV') {
        throw error;
      }
      await cp(source, destination, { recursive: true, errorOnExist: true, force: false });
      await rm(source, { recursive: true });
    }
    return destination;
  }
  return destination;
}

/** Also protect projects that start the server without running the Expo installer. */
export async function protectDataDirectory(directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (!(await lstat(directory)).isDirectory()) {
    throw new Error('Expected a MobMark data directory, not a symlink.');
  }
  const path = join(directory, '.gitignore');
  let text = '';
  try {
    if (!(await lstat(path)).isFile()) {
      throw new Error('Expected a regular .gitignore file.');
    }
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }
  // --data-dir may point at a project root. Never blanket-ignore a custom folder.
  const rules = ['.mobmark'].includes(basename(directory))
    ? ['*']
    : [
        '/agent-token',
        '/server.pid',
        '/annotations.sqlite*',
        `/images/${'[a-f0-9]'.repeat(64)}.png`,
      ];
  const existing = new Set(text.split(/\r?\n/));
  const missing = rules.filter((rule) => !existing.has(rule));
  if (!missing.length) {
    return;
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const prefix = text && !text.endsWith('\n') ? eol : '';
  await appendFile(path, prefix + missing.join(eol) + eol);
}
