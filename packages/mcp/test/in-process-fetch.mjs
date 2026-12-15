import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
// Exercise the real HTTP request handler without a TCP listener, which is unavailable in CI sandboxes.
export function inProcessFetch(mcp) {
  return async (url, init = {}) => {
    const outgoing = new Request(url, init);
    const body = Buffer.from(await outgoing.arrayBuffer());
    const req = Readable.from(body.length ? [body] : []);
    req.method = outgoing.method;
    req.url = `${new URL(url).pathname}${new URL(url).search}`;
    req.headers = Object.fromEntries(outgoing.headers);
    req.headers.host = new URL(url).host;
    const res = new EventEmitter();
    res.headersSent = false;
    res.destroyed = false;
    return new Promise((resolve, reject) => {
      res.writeHead = (status, headers) => {
        res.status = status;
        res.headers = headers;
        res.headersSent = true;
      };
      const cancel = () => {
        res.destroyed = true;
        res.emit('close');
        reject(outgoing.signal.reason);
      };
      if (outgoing.signal.aborted) {
        return cancel();
      }
      outgoing.signal.addEventListener('abort', cancel, { once: true });
      res.end = (bytes) => {
        outgoing.signal.removeEventListener('abort', cancel);
        resolve(
          new Response(bytes ?? null, {
            status: res.status,
            headers: res.headers,
          }),
        );
      };
      mcp.server.emit('request', req, res);
      req.once('error', reject);
    });
  };
}
