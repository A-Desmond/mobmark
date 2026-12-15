import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';

const MAX_BODY = 12 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const imageLocks = new Map();

async function withImageLock(key, task) {
  const previous = imageLocks.get(key) ?? Promise.resolve();
  /** @type {(() => void) | undefined} */
  let release;
  const current = new Promise((resolve) => {
    release = () => resolve(undefined);
  });
  imageLocks.set(key, current);
  await previous;
  try {
    return await task();
  } finally {
    release?.();
    if (imageLocks.get(key) === current) {
      imageLocks.delete(key);
    }
  }
}

/** Age protection keeps a concurrent upload from losing its newly written file. */
export async function pruneImages(store, minAgeMs = 60 * 60 * 1000) {
  const directory = join(store.directory, 'images');
  const referenced = store.referencedScreenshotIds();
  let files;
  try {
    files = await readdir(directory);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return 0;
    }
    throw error;
  }
  let removed = 0;
  for (const file of files) {
    if (!/^[a-f0-9]{64}\.png$/.test(file) || referenced.has(file.slice(0, -4))) {
      continue;
    }
    const path = join(directory, file);
    const deleted = await withImageLock(path, async () => {
      try {
        if (Date.now() - (await stat(path)).mtimeMs < minAgeMs) {
          return false;
        }
        if (store.hasScreenshotReference(file.slice(0, -4))) {
          return false;
        }
        await unlink(path);
        return true;
      } catch (error) {
        if (error.code === 'ENOENT') {
          return false;
        }
        throw error;
      }
    });
    if (deleted) {
      removed += 1;
    }
  }
  return removed;
}

function json(res, status, data) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store',
  });
  res.end(body);
}

/** @returns {never} */
function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function authorized(header, token) {
  if (!token) {
    return false;
  }
  const value = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = Buffer.from(value);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function bodyBuffer(req) {
  const length = Number(req.headers['content-length']);
  if (Number.isFinite(length) && length > MAX_BODY) {
    fail(413, 'Upload exceeds 12 MB');
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY) {
      fail(413, 'Upload exceeds 12 MB');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

export function multipart(buffer, contentType) {
  const match = /^multipart\/form-data;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = match?.[1] ?? match?.[2];
  if (!boundary || boundary.length > 100) {
    fail(415, 'Invalid multipart boundary');
  }
  const marker = Buffer.from(`--${boundary}`);
  const nextMarker = Buffer.from(`\r\n--${boundary}`);
  if (buffer.indexOf(marker) !== 0) {
    fail(400, 'Invalid multipart body');
  }
  const parts = new Map();
  let offset = marker.length;
  while (offset < buffer.length) {
    if (buffer.subarray(offset, offset + 2).toString() === '--') {
      break;
    }
    if (buffer.subarray(offset, offset + 2).toString() !== '\r\n') {
      fail(400, 'Malformed multipart section');
    }
    offset += 2;
    const headersEnd = buffer.indexOf('\r\n\r\n', offset);
    if (headersEnd < 0 || headersEnd - offset > 2048) {
      fail(400, 'Malformed multipart headers');
    }
    const headers = buffer.subarray(offset, headersEnd).toString('utf8');
    const name = /content-disposition:\s*form-data;\s*name="([^"]+)"/i.exec(headers)?.[1];
    if (!(name && ['annotation', 'screenshot'].includes(name)) || parts.has(name)) {
      fail(400, 'Unexpected multipart field');
    }
    const dataStart = headersEnd + 4;
    const dataEnd = buffer.indexOf(nextMarker, dataStart);
    if (dataEnd < 0) {
      fail(400, 'Missing multipart terminator');
    }
    parts.set(name, buffer.subarray(dataStart, dataEnd));
    offset = dataEnd + 2 + marker.length;
  }
  if (!parts.has('annotation')) {
    fail(400, 'Missing annotation field');
  }
  return parts;
}

function validateAnnotation(value, projectId) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(400, 'Invalid annotation');
  }
  if (
    typeof value.id !== 'string' ||
    typeof value.sessionId !== 'string' ||
    !ID.test(value.id) ||
    !ID.test(value.sessionId)
  ) {
    fail(400, 'Invalid annotation or session ID');
  }
  if (value.projectId !== projectId) {
    fail(403, 'Project mismatch');
  }
  if (!Number.isSafeInteger(value.revision) || value.revision < 1) {
    fail(400, 'Invalid revision');
  }
  if (
    typeof value.feedback !== 'string' ||
    !value.feedback.trim() ||
    value.feedback.length > 20_000
  ) {
    fail(400, 'Invalid feedback');
  }
  if (
    typeof value.deviceName !== 'undefined' &&
    (typeof value.deviceName !== 'string' || value.deviceName.length > 100)
  ) {
    fail(400, 'Invalid device name');
  }
  if (
    typeof value.screen !== 'undefined' &&
    (typeof value.screen !== 'string' || value.screen.length > 300)
  ) {
    fail(400, 'Invalid screen');
  }
  validateComponent(value);
  return value;
}

function validateComponent(value) {
  const component = value.component;
  if (
    !component ||
    typeof component !== 'object' ||
    typeof component.name !== 'string' ||
    component.name.length > 200
  ) {
    fail(400, 'Invalid component');
  }
  const b = component.bounds;
  if (
    !(b && [b.x, b.y, b.width, b.height].every((v) => typeof v === 'number' && Number.isFinite(v)))
  ) {
    fail(400, 'Invalid bounds');
  }
  if (
    b.width <= 0 ||
    b.height <= 0 ||
    !component.name.trim() ||
    (value.removeScreenshot !== undefined && typeof value.removeScreenshot !== 'boolean') ||
    value.screenshot !== undefined ||
    JSON.stringify(component).length > 32_000
  ) {
    fail(400, 'Invalid annotation metadata');
  }
  validateComponentFields(component);
}

function validateComponentFields(component) {
  const { source, hierarchy, context, selectedText, styles, selectionMode } = component;
  if (
    source !== undefined &&
    (!source ||
      typeof source.file !== 'string' ||
      source.file.length > 300 ||
      !source.file ||
      source.file.startsWith('/') ||
      source.file.includes('..') ||
      !Number.isSafeInteger(source.line) ||
      source.line < 1 ||
      (source.column !== undefined &&
        (!Number.isSafeInteger(source.column) || source.column < 1)) ||
      (source.via !== undefined && !['navigation', 'parent'].includes(source.via)) ||
      !['definition', 'call-site'].includes(source.kind))
  ) {
    fail(400, 'Invalid source');
  }
  if (
    (hierarchy !== undefined &&
      (!Array.isArray(hierarchy) ||
        hierarchy.length > 64 ||
        hierarchy.some((name) => typeof name !== 'string' || name.length > 200))) ||
    (context !== undefined && (typeof context !== 'string' || context.length > 600)) ||
    (selectedText !== undefined &&
      (typeof selectedText !== 'string' || selectedText.length > 300)) ||
    (styles !== undefined && (!styles || typeof styles !== 'object' || Array.isArray(styles))) ||
    (selectionMode !== undefined &&
      !['elements', 'multi', 'area', 'text', 'animation'].includes(selectionMode))
  ) {
    fail(400, 'Invalid component metadata');
  }
}

function pngInfo(buffer) {
  if (
    buffer.length < 24 ||
    !buffer.subarray(0, 8).equals(PNG_SIGNATURE) ||
    buffer.toString('ascii', 12, 16) !== 'IHDR'
  ) {
    fail(415, 'Only PNG screenshots are supported');
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (!(width && height) || width > 10_000 || height > 10_000) {
    fail(415, 'Invalid PNG dimensions');
  }
  let data = false;
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const size = buffer.readUInt32BE(offset);
    const end = offset + 8 + size;
    if (
      end + 4 > buffer.length ||
      crc32(buffer.subarray(offset + 4, end)) !== buffer.readUInt32BE(end)
    ) {
      fail(415, 'Damaged PNG screenshot');
    }
    const kind = buffer.toString('ascii', offset + 4, offset + 8);
    if (offset === 8 && size !== 13) {
      fail(415, 'Invalid PNG header');
    }
    if (kind === 'IDAT' && size > 0) {
      data = true;
    }
    offset = end + 4;
    if (kind === 'IEND' && size === 0 && data && offset === buffer.length) {
      return { width, height };
    }
  }
  fail(415, 'Incomplete PNG screenshot');
}

export function createMcpServer({
  store,
  host = '127.0.0.1',
  port = 4748,
  projectId,
  agentToken,
  onStop,
  imageRetentionMs = 3_600_000,
}) {
  const waiters = new Set();
  const requests = new Map();
  function limitWrites(address) {
    const now = Date.now();
    const entry = requests.get(address);
    if (!entry || entry.until <= now) {
      if (requests.size >= 1024) {
        requests.delete(requests.keys().next().value);
      }
      requests.set(address, {
        until: now + 60_000,
        count: 1,
      });
    } else if (++entry.count > 120) {
      fail(429, 'Slow down and retry shortly');
    }
  }
  const imagePruner = setInterval(
    () => {
      pruneImages(store, imageRetentionMs).catch(() => {
        /* Best-effort background cleanup or discovery. */
      });
    },
    60 * 60 * 1000,
  );
  imagePruner.unref();
  pruneImages(store, imageRetentionMs).catch(() => {
    /* Best-effort background cleanup or discovery. */
  });
  const notify = () => {
    for (const wake of waiters) {
      wake();
    }
  };
  function checkDevice(req, role, sessionId, claim = false) {
    if (role === 'agent') {
      return;
    }
    const key = req.headers['x-mobmark-device'];
    if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) {
      fail(401, 'Device key required');
    }
    if (!store.authorizeSession(sessionId, createHash('sha256').update(key).digest('hex'), claim)) {
      fail(403, 'Wrong device for session');
    }
  }
  async function manageServer(req, res, url, role) {
    if (role !== 'agent' || req.socket?.remoteAddress !== '127.0.0.1') {
      fail(403, 'Local agent required');
    }
    if (url.pathname.endsWith('/cleanup')) {
      return json(res, 200, {
        removed: await pruneImages(store, imageRetentionMs),
      });
    }
    if (!onStop) {
      fail(400, 'Stop unavailable');
    }
    res.once('finish', onStop);
    return json(res, 200, {
      stopping: true,
    });
  }
  function readSessionData(res, url, role, checkSession) {
    if (url.pathname === '/v1/device/ready' || url.pathname === '/v1/snapshot') {
      const sessionId = url.searchParams.get('sessionId');
      if (!(sessionId && ID.test(sessionId))) {
        fail(400, 'Invalid session');
      }
      checkSession(sessionId);
      return json(
        res,
        200,
        url.pathname === '/v1/snapshot' ? store.snapshot(sessionId) : { projectId },
      );
    }
    if (url.pathname === '/v1/cursor') {
      return json(res, 200, {
        cursor: store.cursor(),
      });
    }
    return readAgentData(res, url, role);
  }
  function readAgentData(res, url, role) {
    if (role !== 'agent') {
      fail(403, 'Agent token required');
    }
    if (url.pathname === '/v1/agent/ready') {
      return json(res, 200, { projectId });
    }
    if (url.pathname === '/v1/sessions') {
      return json(res, 200, { sessions: store.listSessions() });
    }
    if (url.pathname === '/v1/pending') {
      return json(res, 200, { annotations: store.pending(url.searchParams.get('sessionId')) });
    }
    const sessionMatch = /^\/v1\/sessions\/([A-Za-z0-9_-]+)$/.exec(url.pathname);
    const session = store.getSession(sessionMatch[1]);
    if (!session) {
      fail(404, 'Session not found');
    }
    return json(res, 200, session);
  }
  async function readChanges(res, url, role, checkSession) {
    const after = Number(url.searchParams.get('after') ?? 0);
    const sessionId = url.searchParams.get('sessionId');
    if (
      !Number.isSafeInteger(after) ||
      after < 0 ||
      (role === 'device' && !(sessionId && ID.test(sessionId)))
    ) {
      fail(400, 'Invalid cursor or session');
    }
    checkSession(sessionId);
    let changes = store.changes(after, sessionId);
    if (changes.reset || changes.events.length || url.searchParams.get('wait') !== '1') {
      return json(res, 200, changes);
    }
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        waiters.delete(wake);
        resolve();
      }, 25_000);
      const wake = () => {
        clearTimeout(timer);
        waiters.delete(wake);
        resolve();
      };
      waiters.add(wake);
      res.once('close', wake);
    });
    checkSession(sessionId);
    changes = store.changes(after, sessionId);
    if (!res.destroyed) {
      return json(res, 200, changes);
    }
    return;
  }
  async function saveWithScreenshot(input, screenshot) {
    const dimensions = pngInfo(screenshot);
    const screenshotId = createHash('sha256').update(screenshot).digest('hex');
    input.screenshot = {
      width: dimensions.width,
      height: dimensions.height,
      mimeType: 'image/png',
    };
    const imagePath = join(store.directory, 'images', `${screenshotId}.png`);
    return withImageLock(imagePath, async () => {
      await mkdir(join(store.directory, 'images'), {
        recursive: true,
        mode: 0o700,
      });
      try {
        await writeFile(imagePath, screenshot, {
          flag: 'wx',
          mode: 0o600,
        });
      } catch (error) {
        if (error.code !== 'EEXIST') {
          throw error;
        }
      }
      const current = store.get(input.id);
      if (current && current.sessionId !== input.sessionId) {
        fail(409, 'Session mismatch');
      }
      return store.upsert(input, screenshotId);
    });
  }
  async function uploadAnnotation(req, res, role, checkSession, annotationMatch) {
    if (role !== 'device') {
      fail(403, 'Phone request required');
    }
    const bytes = await bodyBuffer(req);
    const type = req.headers['content-type'] ?? '';
    const parts = type.startsWith('multipart/form-data') ? multipart(bytes, type) : null;
    let input;
    try {
      input = JSON.parse(parts ? parts.get('annotation').toString('utf8') : bytes.toString('utf8'));
    } catch {
      fail(400, 'Invalid annotation JSON');
    }
    validateAnnotation(input, projectId);
    if (input.id !== annotationMatch[1]) {
      fail(400, 'Annotation ID mismatch');
    }
    const prior = store.get(input.id);
    if (prior && prior.sessionId !== input.sessionId) {
      fail(409, 'Annotation belongs to another session');
    }
    checkSession(input.sessionId, true);
    if (parts?.has('screenshot') && input.removeScreenshot) {
      fail(400, 'Contradictory screenshot request');
    }
    const item = parts?.has('screenshot')
      ? await saveWithScreenshot(input, parts.get('screenshot'))
      : store.upsert(input, null);
    notify();
    return json(res, 200, item);
  }
  function handleAnnotation(req, res, url, role, checkSession, annotationMatch) {
    if (annotationMatch && !ID.test(annotationMatch[1])) {
      fail(400, 'Invalid annotation ID');
    }
    if (req.method === 'GET' && annotationMatch) {
      const item = store.get(annotationMatch[1]);
      if (!item) {
        fail(404, 'Annotation not found');
      }
      if (role === 'device' && item.sessionId !== url.searchParams.get('sessionId')) {
        fail(403, 'Session mismatch');
      }
      checkSession(item.sessionId);
      return json(res, 200, item);
    }
    if (req.method === 'PUT') {
      return uploadAnnotation(req, res, role, checkSession, annotationMatch);
    }
    if (req.method === 'DELETE' && annotationMatch) {
      return deleteAnnotation(res, url, role, checkSession, annotationMatch);
    }
    fail(404, 'Route not found');
  }
  async function updateStatus(req, res, role, statusMatch) {
    if (role !== 'agent') {
      fail(403, 'Agent token required');
    }
    let data;
    try {
      data = JSON.parse((await bodyBuffer(req)).toString('utf8'));
    } catch {
      fail(400, 'Invalid status JSON');
    }
    if (
      !Number.isSafeInteger(data?.revision) ||
      data.revision < 1 ||
      !['acknowledged', 'resolved', 'dismissed'].includes(data.status) ||
      (data.summary !== undefined &&
        (typeof data.summary !== 'string' || data.summary.length > 5000))
    ) {
      fail(400, 'Invalid status update');
    }
    const before = store.cursor();
    const item = store.updateStatus(statusMatch[1], data.status, data.revision, data.summary);
    if (!item) {
      fail(404, 'Annotation not found');
    }
    if (store.cursor() !== before) {
      notify();
    }
    return json(res, 200, item);
  }
  async function postReply(req, res, role, replyMatch) {
    if (role !== 'agent') {
      fail(403, 'Agent token required');
    }
    let data;
    try {
      data = JSON.parse((await bodyBuffer(req)).toString('utf8'));
    } catch {
      fail(400, 'Invalid reply JSON');
    }
    if (typeof data.message !== 'string' || !data.message.trim() || data.message.length > 5000) {
      fail(400, 'Invalid reply');
    }
    const item = store.reply(replyMatch[1], data.message.trim());
    if (!item) {
      fail(404, 'Annotation not found');
    }
    notify();
    return json(res, 200, item);
  }
  async function readImage(res, role, imageMatch) {
    if (role !== 'agent') {
      fail(403, 'Agent token required');
    }
    const image = await readFile(join(store.directory, 'images', `${imageMatch[1]}.png`));
    res.writeHead(200, {
      'content-type': 'image/png',
      'content-length': image.length,
      'cache-control': 'private, max-age=60',
    });
    return res.end(image);
  }
  function routeResource(req, res, url, role, checkSession) {
    const annotationMatch = /^\/v1\/annotations\/([A-Za-z0-9_-]+)$/.exec(url.pathname);
    if (annotationMatch) {
      return handleAnnotation(req, res, url, role, checkSession, annotationMatch);
    }
    const statusMatch = /^\/v1\/annotations\/([A-Za-z0-9_-]+)\/status$/.exec(url.pathname);
    if (req.method === 'POST' && statusMatch) {
      return updateStatus(req, res, role, statusMatch);
    }
    const replyMatch = /^\/v1\/annotations\/([A-Za-z0-9_-]+)\/reply$/.exec(url.pathname);
    if (req.method === 'POST' && replyMatch) {
      return postReply(req, res, role, replyMatch);
    }
    const imageMatch = /^\/v1\/images\/([a-f0-9]{64})$/.exec(url.pathname);
    if (req.method === 'GET' && imageMatch) {
      return readImage(res, role, imageMatch);
    }
    fail(404, 'Route not found');
  }
  function deleteAnnotation(res, url, role, checkSession, annotationMatch) {
    if (role !== 'device') {
      fail(403, 'Phone request required');
    }
    const item = store.get(annotationMatch[1]);
    if (!item) {
      return json(res, 200, {
        deleted: false,
      });
    }
    if (item.sessionId !== url.searchParams.get('sessionId')) {
      fail(403, 'Session mismatch');
    }
    checkSession(item.sessionId);
    const deleted = store.delete(item.id);
    notify();
    return json(res, 200, {
      deleted,
    });
  }
  function dispatch(req, res, url, role) {
    if (req.method === 'POST' && url.pathname === '/v1/device-key') {
      return json(res, 200, {
        key: randomBytes(32).toString('hex'),
      });
    }
    if (req.method === 'POST' && ['/v1/agent/stop', '/v1/agent/cleanup'].includes(url.pathname)) {
      return manageServer(req, res, url, role);
    }
    const checkSession = (id, claim = false) => checkDevice(req, role, id, claim);
    if (req.method === 'GET') {
      if (url.pathname === '/v1/changes') {
        return readChanges(res, url, role, checkSession);
      }
      if (
        [
          '/v1/device/ready',
          '/v1/agent/ready',
          '/v1/sessions',
          '/v1/pending',
          '/v1/cursor',
          '/v1/snapshot',
        ].includes(url.pathname) ||
        /^\/v1\/sessions\/[A-Za-z0-9_-]+$/.test(url.pathname)
      ) {
        return readSessionData(res, url, role, checkSession);
      }
    }
    return routeResource(req, res, url, role, checkSession);
  }
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      if (req.headers.origin) {
        fail(403, 'Browser origins are not accepted');
      }
      if (req.method === 'GET' && url.pathname === '/health') {
        return json(res, 200, {
          ok: true,
          service: 'mobmark',
          phoneAuth: 'session',
          projectId,
          host,
        });
      }
      const role = authorized(req.headers.authorization, agentToken) ? 'agent' : 'device';

      if (role === 'device' && req.method !== 'GET') {
        limitWrites(req.socket?.remoteAddress);
      }
      return await dispatch(req, res, url, role);
    } catch (error) {
      respondWithError(res, error);
    }
  });
  return {
    server,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          resolve(server.address());
        });
      }),
    close: () =>
      new Promise((resolve) => {
        clearInterval(imagePruner);
        server.close(resolve);
        notify();
      }),
  };
}

function respondWithError(res, error) {
  if (res.headersSent || res.destroyed) {
    return;
  }
  json(res, error.status ?? (error.code === 'ENOENT' ? 404 : 500), {
    error: error.status ? error.message : 'Internal server error',
  });
}
