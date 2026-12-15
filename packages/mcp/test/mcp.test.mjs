import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

async function availablePort() {
  const server = createServer();
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    return server.address().port;
  } finally {
    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  }
}

test('MCP startup serves the phone endpoint and advertises feedback tools', async (t) => {
  let port;
  try {
    port = await availablePort();
  } catch (error) {
    if (error.code === 'EPERM' || error.code === 'EACCES') {
      t.skip('Loopback listeners are blocked in this environment');
      return;
    }
    throw error;
  }
  const project = await mkdtemp(join(tmpdir(), 'mobmark-mcp-'));
  const child = spawn(
    process.execPath,
    [
      'src/cli.mjs',
      'server',
      '--project',
      project,
      '--data-dir',
      join(project, '.mobmark'),
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
    ],
    {
      cwd: new URL('..', import.meta.url),
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  let second;
  const responses = [];
  let output = '';
  let errors = '';
  child.stderr.on('data', (chunk) => {
    errors += chunk.toString();
  });
  child.stdout.on('data', (chunk) => {
    output += chunk.toString();
    let end = output.indexOf('\n');
    while (end >= 0) {
      responses.push(JSON.parse(output.slice(0, end)));
      output = output.slice(end + 1);
      end = output.indexOf('\n');
    }
  });
  try {
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } } })}\n`,
    );
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`,
    );
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        clearInterval(check);
        reject(new Error(`MCP did not answer: ${errors}`));
      }, 3000);
      const check = setInterval(() => {
        if (responses.length >= 2) {
          clearTimeout(timer);
          clearInterval(check);
          resolve();
        }
      }, 10);
      child.once('error', reject);
      child.once('exit', (code) => reject(new Error(`MCP exited early (${code}): ${errors}`)));
    });
    assert.equal(
      responses.find((response) => response.id === 1)?.result.serverInfo.name,
      'mobmark',
    );
    const names = responses
      .find((response) => response.id === 2)
      ?.result.tools.map((tool) => tool.name);
    assert.ok(names.includes('mobmark_get_screenshot'));
    assert.ok(names.includes('mobmark_reply'));
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).host, '127.0.0.1');
    second = spawn(
      process.execPath,
      ['src/cli.mjs', 'mcp', '--project', project, '--host', '127.0.0.1', '--port', String(port)],
      {
        cwd: new URL('..', import.meta.url),
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );
    let secondOutput = '';
    second.stdout.on('data', (chunk) => {
      secondOutput += chunk.toString();
    });
    second.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'second', version: '1' } } })}\n`,
    );
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        clearInterval(check);
        reject(new Error('Second MCP client did not connect'));
      }, 3000);
      const check = setInterval(() => {
        if (secondOutput.includes('"id":3')) {
          clearTimeout(timer);
          clearInterval(check);
          resolve();
        }
      }, 10);
      second.once('error', reject);
    });
    child.stdin.end();
    if (child.exitCode === null) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('First MCP client did not exit')), 3000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status, 200);
    second.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/list', params: {} })}\n`,
    );
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        clearInterval(check);
        reject(new Error('Second MCP client stopped after first exited'));
      }, 3000);
      const check = setInterval(() => {
        if (secondOutput.includes('"id":4')) {
          clearTimeout(timer);
          clearInterval(check);
          resolve();
        }
      }, 10);
    });
  } finally {
    if (child.exitCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.stdin.end();
      await Promise.race([
        exited,
        new Promise((resolve) =>
          setTimeout(() => {
            child.kill();
            resolve();
          }, 3000),
        ),
      ]);
    }
    if (second?.exitCode === null) {
      second.stdin.end();
      await Promise.race([
        new Promise((resolve) => second.once('exit', resolve)),
        new Promise((resolve) =>
          setTimeout(() => {
            second.kill();
            resolve();
          }, 3000),
        ),
      ]);
    }
    try {
      process.kill(
        Number(await readFile(join(project, '.mobmark', 'server.pid'), 'utf8')),
        'SIGTERM',
      );
    } catch {
      /* Server may have exited. */
    }
    await rm(project, { recursive: true, force: true });
  }
});

test('http command keeps the phone endpoint running without an MCP client', async (t) => {
  let port;
  try {
    port = await availablePort();
  } catch (error) {
    if (error.code === 'EPERM' || error.code === 'EACCES') {
      t.skip('Loopback listeners are blocked in this environment');
      return;
    }
    throw error;
  }
  const project = await mkdtemp(join(tmpdir(), 'mobmark-http-'));
  const child = spawn(
    process.execPath,
    ['src/cli.mjs', 'http', '--project', project, '--port', String(port)],
    {
      cwd: new URL('..', import.meta.url),
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  try {
    let ready = false;
    for (let attempt = 0; attempt < 40 && !ready; attempt += 1) {
      const response = await fetch(`http://127.0.0.1:${port}/health`).catch(() => null);
      ready = response?.ok === true;
      if (!ready) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    assert.equal(ready, true);
    child.stdin.end();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(child.exitCode, null);
    assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status, 200);
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise((resolve) => child.once('exit', resolve));
    }
    await rm(project, { recursive: true, force: true });
  }
});
