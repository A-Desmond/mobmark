import readline from 'node:readline';
import manifest from '../package.json' with { type: 'json' };

const tool = (name, description, properties = {}, required = []) => ({
  name: `mobmark_${name}`,
  description,
  inputSchema: {
    type: 'object',
    properties,
    required,
    additionalProperties: false,
  },
});
const string = (description) => ({ type: 'string', description });
const revision = {
  type: 'integer',
  minimum: 1,
  description: 'Revision read before starting this work',
};
const TOOLS = [
  tool('list_sessions', 'List mobile annotation sessions'),
  tool('get_session', 'Get a session and its annotations', { sessionId: string('Session ID') }, [
    'sessionId',
  ]),
  tool('get_pending', 'List pending and acknowledged mobile feedback', {
    sessionId: string('Optional session ID'),
  }),
  tool(
    'get_annotation',
    'Get one annotation including replies and status',
    { annotationId: string('Annotation ID') },
    ['annotationId'],
  ),
  tool(
    'get_screenshot',
    'View the screenshot attached to an annotation',
    { annotationId: string('Annotation ID') },
    ['annotationId'],
  ),
  tool(
    'acknowledge',
    'Mark feedback as seen',
    { revision, annotationId: string('Annotation ID') },
    ['annotationId', 'revision'],
  ),
  tool(
    'resolve',
    'Mark verified work as resolved',
    {
      revision,
      annotationId: string('Annotation ID'),
      summary: string('Summary of the completed fix'),
    },
    ['annotationId', 'revision'],
  ),
  tool(
    'dismiss',
    'Dismiss feedback with a reason',
    {
      revision,
      annotationId: string('Annotation ID'),
      reason: string('Reason for dismissal'),
    },
    ['annotationId', 'revision', 'reason'],
  ),
  tool(
    'reply',
    'Reply to mobile feedback',
    {
      annotationId: string('Annotation ID'),
      message: string('Reply'),
    },
    ['annotationId', 'message'],
  ),
  tool('watch_annotations', 'Wait for newly sent mobile feedback', {
    sessionId: string('Optional session ID'),
  }),
];

// The server uses only tools with text and image results, which every version below supports.
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

/** Answer with the client's version when supported, otherwise the latest this server knows. */
export function negotiateProtocol(requested) {
  return PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0];
}

export function createToolHandler({ baseUrl, token, fetchImpl = fetch }) {
  async function request(path, method = 'GET', body) {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body
          ? {
              'content-type': 'application/json',
            }
          : {}),
      },
      ...(body
        ? {
            body: JSON.stringify(body),
          }
        : {}),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      throw new Error(
        `${response.status}: ${(await response.json()).error ?? 'MCP request failed'}`,
      );
    }
    return response;
  }
  const data = async (path, method, body) => (await request(path, method, body)).json();
  const result = (value) => ({
    content: [{ type: 'text', text: JSON.stringify(value) }],
  });
  const id = (value) => {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(value)) {
      throw new Error('Invalid ID');
    }
    return value;
  };
  async function getScreenshot(args) {
    const annotation = await data(`/v1/annotations/${id(args.annotationId)}`);
    if (!annotation.screenshotId) {
      throw new Error('Annotation has no screenshot');
    }
    const bytes = Buffer.from(
      await (await request(`/v1/images/${annotation.screenshotId}`)).arrayBuffer(),
    );
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            annotationId: annotation.id,
            width: annotation.screenshot?.width,
            height: annotation.screenshot?.height,
          }),
        },
        {
          type: 'image',
          data: bytes.toString('base64'),
          mimeType: 'image/png',
        },
      ],
    };
  }
  return async (name, args = {}) => {
    try {
      switch (name) {
        case 'mobmark_list_sessions':
          return result(await data('/v1/sessions'));
        case 'mobmark_get_session':
          return result(await data(`/v1/sessions/${id(args.sessionId)}`));
        case 'mobmark_get_pending':
          return result(
            await data(
              `/v1/pending${args.sessionId ? `?sessionId=${encodeURIComponent(id(args.sessionId))}` : ''}`,
            ),
          );
        case 'mobmark_get_annotation':
          return result(await data(`/v1/annotations/${id(args.annotationId)}`));
        case 'mobmark_get_screenshot':
          return await getScreenshot(args);
        case 'mobmark_acknowledge':
          return result(
            await data(`/v1/annotations/${id(args.annotationId)}/status`, 'POST', {
              revision: args.revision,
              status: 'acknowledged',
            }),
          );
        case 'mobmark_resolve':
          return result(
            await data(`/v1/annotations/${id(args.annotationId)}/status`, 'POST', {
              revision: args.revision,
              status: 'resolved',
              summary: args.summary,
            }),
          );
        case 'mobmark_dismiss': {
          validateDismissal(args);
          return result(
            await data(`/v1/annotations/${id(args.annotationId)}/status`, 'POST', {
              revision: args.revision,
              status: 'dismissed',
              summary: args.reason.trim(),
            }),
          );
        }
        case 'mobmark_reply': {
          if (typeof args.message !== 'string' || !args.message.trim()) {
            throw new Error('Message is required');
          }
          return result(
            await data(`/v1/annotations/${id(args.annotationId)}/reply`, 'POST', {
              message: args.message.trim(),
            }),
          );
        }
        case 'mobmark_watch_annotations': {
          const cursor = (await data('/v1/cursor')).cursor;
          const suffix = args.sessionId
            ? `&sessionId=${encodeURIComponent(id(args.sessionId))}`
            : '';
          return result(await data(`/v1/changes?after=${cursor}&wait=1${suffix}`));
        }
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: error instanceof Error ? error.message : 'Unknown error',
          },
        ],
      };
    }
  };
}

export async function startMcp(options) {
  const handleTool = createToolHandler(options);
  const input = readline.createInterface({
    input: process.stdin,
    crlfDelay: Number.POSITIVE_INFINITY,
  });
  const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
  const handle = async (message) => {
    if (typeof message !== 'object' || message === null || !('method' in message)) {
      return;
    }
    const { id, method, params } = message;
    if (id === undefined || id === null) {
      return;
    }
    let result;
    try {
      switch (method) {
        case 'initialize':
          result = {
            protocolVersion: negotiateProtocol(params?.protocolVersion),
            capabilities: {
              tools: {},
            },
            serverInfo: {
              name: 'mobmark',
              version: manifest.version,
            },
          };
          break;
        case 'ping':
          result = {};
          break;
        case 'tools/list':
          result = {
            tools: TOOLS,
          };
          break;
        case 'tools/call':
          result = await handleTool(params?.name, params?.arguments);
          break;
        default:
          send({
            jsonrpc: '2.0',
            id,
            error: {
              code: -32_601,
              message: 'Method not found',
            },
          });
          return;
      }
      send({ jsonrpc: '2.0', id, result });
    } catch (error) {
      send({
        jsonrpc: '2.0',
        id,
        error: {
          code: -32_603,
          message: error instanceof Error ? error.message : 'Internal error',
        },
      });
    }
  };
  for await (const line of input) {
    try {
      handle(JSON.parse(line)).catch((error) => {
        process.stderr.write(
          `MCP request failed: ${error instanceof Error ? error.message : String(error)}\n`,
        );
      });
    } catch {
      process.stderr.write('Ignored invalid MCP JSON\n');
    }
  }
}

function validateDismissal(args) {
  if (typeof args.reason !== 'string' || !args.reason.trim()) {
    throw new Error('Reason is required');
  }
}
