#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareDataDirectory, protectDataDirectory } from './data-directory.mjs';
import { createMcpServer } from './http.mjs';
import { startMcp } from './mcp.mjs';
import { Store } from './store.mjs';

const argv = process.argv.slice(2);
const command = argv[0] === 'status' ? 'doctor' : (argv[0] ?? 'help');
const combined = command === 'server' || command === 'mcp';
const option = (name, fallback) => {
  const i = argv.indexOf(name);
  return i < 0 ? fallback : argv[i + 1];
};
const root = resolve(option('--project', process.cwd()));
const directory = ['server', 'mcp', 'http', 'doctor', 'cleanup', 'reset', 'stop'].includes(command)
  ? await prepareDataDirectory(root, option('--data-dir', null))
  : resolve(option('--data-dir', join(root, '.mobmark')));
const port = Number(option('--port', '4748'));
const host = option('--host', combined ? '0.0.0.0' : '127.0.0.1');
const projectId = createHash('sha256').update(root).digest('hex').slice(0, 16);

function phoneAddresses(bindHost) {
  return bindHost === '0.0.0.0'
    ? [
        ...new Set(
          Object.values(networkInterfaces())
            .flat()
            .filter((item) => item?.family === 'IPv4' && !item.internal)
            .map((item) => item.address),
        ),
      ]
    : [bindHost];
}

function printPhoneConnection(bindHost) {
  for (const address of phoneAddresses(bindHost)) {
    console.error(`Phone endpoint: http://${address}:${port}`);
  }
}

async function token(name) {
  const path = join(directory, name);
  try {
    return (await readFile(path, 'utf8')).trim();
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
    const value = randomBytes(24).toString('base64url');
    try {
      await writeFile(path, value, {
        flag: 'wx',
        mode: 0o600,
      });
      return value;
    } catch (writeError) {
      if (writeError.code !== 'EEXIST') {
        throw writeError;
      }
      return (await readFile(path, 'utf8')).trim();
    }
  }
}

async function runningServer(agentToken) {
  const response = await fetch(`http://127.0.0.1:${port}/health`, {
    signal: AbortSignal.timeout(1500),
  }).catch(() => null);
  if (!response) {
    return null;
  }
  const health = await response.json().catch(() => null);
  if (!response.ok || health?.projectId !== projectId) {
    throw new Error(`Port ${port} is already serving another project or process`);
  }
  const authorized = await fetch(`http://127.0.0.1:${port}/v1/agent/ready`, {
    headers: { authorization: `Bearer ${agentToken}` },
    signal: AbortSignal.timeout(1500),
  }).catch(() => null);
  if (!authorized?.ok) {
    throw new Error(`Port ${port} has an MCP server with different credentials`);
  }
  if (health.phoneAuth !== 'session') {
    throw new Error(
      `Port ${port} is running an older MobMark server. Stop it and restart your agent`,
    );
  }
  return health;
}

if (command === 'http') {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('Invalid port');
  }
  await protectDataDirectory(directory);
  const store = new Store(directory);
  const agentToken = await token('agent-token');
  let onStop;
  const stopped = new Promise((resolve) => {
    onStop = resolve;
  });
  const imageRetentionMs = Number(option('--orphan-hours', '1')) * 3_600_000;
  if (!Number.isFinite(imageRetentionMs) || imageRetentionMs < 0) {
    throw new Error('Invalid orphan retention');
  }
  const mcp = createMcpServer({
    store,
    host,
    port,
    projectId,
    agentToken,
    onStop,
    imageRetentionMs,
  });
  let listening = false;
  try {
    await mcp.listen();
    listening = true;
    await writeFile(join(directory, 'server.pid'), String(process.pid), { mode: 0o600 });
    console.error(`MobMark MCP server for ${basename(root)} (${projectId})`);
    console.error(`MobMark data directory: ${directory}`);
    printPhoneConnection(host);
    process.once('SIGINT', onStop);
    process.once('SIGTERM', onStop);
    await stopped;
  } finally {
    if (listening) {
      await mcp.close();
    }
    store.close();
    if (listening) {
      await unlink(join(directory, 'server.pid')).catch(() => {
        /* Best-effort background cleanup or discovery. */
      });
    }
  }
} else if (combined) {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('Invalid port');
  }
  await protectDataDirectory(directory);
  const agentToken = await token('agent-token');
  let health = await runningServer(agentToken);
  if (!health) {
    const child = spawn(
      process.execPath,
      [
        fileURLToPath(import.meta.url),
        'http',
        '--project',
        root,
        '--data-dir',
        directory,
        '--port',
        String(port),
        '--host',
        host,
        '--orphan-hours',
        option('--orphan-hours', '1'),
      ],
      {
        detached: true,
        stdio: 'ignore',
      },
    );
    let spawnError;
    child.once('error', (error) => {
      spawnError = error;
    });
    child.unref();
    for (let attempt = 0; attempt < 40 && !health; attempt += 1) {
      if (spawnError) {
        throw spawnError;
      }
      await new Promise((resolve) => setTimeout(resolve, 125));
      health = await runningServer(agentToken);
    }
    if (!health) {
      throw new Error('MobMark MCP server did not start');
    }
  }
  printPhoneConnection(health.host ?? host);
  await startMcp({ baseUrl: `http://127.0.0.1:${port}`, token: agentToken });
} else if (command === 'reset') {
  try {
    const pidPath = join(directory, 'server.pid');
    try {
      const pid = Number((await readFile(pidPath, 'utf8')).trim());
      if (Number.isSafeInteger(pid) && pid > 0) {
        try {
          process.kill(pid, 0);
          throw new Error(
            `MobMark receiver is still running (PID ${pid}). Run "mobmark stop" first.`,
          );
        } catch (error) {
          if (error.code === 'EPERM') {
            throw new Error(
              `MobMark receiver is still running (PID ${pid}). Run "mobmark stop" first.`,
            );
          }
          if (error.code !== 'ESRCH') {
            throw error;
          }
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
    for (const name of [
      'annotations.sqlite',
      'annotations.sqlite-wal',
      'annotations.sqlite-shm',
      'agent-token',
      'server.pid',
      'images',
    ]) {
      await rm(join(directory, name), { recursive: true, force: true });
    }
    console.log(`Cleared MobMark data for project ${projectId}`);
  } catch (error) {
    console.error(`MobMark reset: ${error.message}`);
    process.exitCode = 1;
  }
} else if (['doctor', 'cleanup', 'stop'].includes(command)) {
  try {
    const key = (await readFile(join(directory, 'agent-token'), 'utf8')).trim();
    const health = await runningServer(key);
    if (!health) {
      throw new Error('Start your coding agent with MobMark MCP configured.');
    }
    if (command === 'doctor') {
      console.log(`MCP is ready for project ${projectId}`);
      console.log(`MobMark data directory: ${directory}`);
      printPhoneConnection(health.host ?? '127.0.0.1');
    } else {
      const response = await fetch(`http://127.0.0.1:${port}/v1/agent/${command}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new Error(`Server refused ${command}`);
      }
      const result = await response.json();
      console.log(
        command === 'stop'
          ? 'Stopping MobMark HTTP receiver'
          : `Removed orphaned screenshots: ${result.removed}`,
      );
    }
  } catch (error) {
    console.error(
      'MobMark ' +
        command +
        ': ' +
        (error.code === 'ENOENT'
          ? 'No agent credentials found for this project. Start your agent with MobMark MCP configured.'
          : error.message),
    );
    process.exitCode = 1;
  }
} else {
  console.log(
    'Usage: mobmark server|http|doctor|status|stop|cleanup|reset [--orphan-hours 1] [--project path] [--data-dir path] [--port 4748] [--host address] (mcp is an alias for server)',
  );
}
