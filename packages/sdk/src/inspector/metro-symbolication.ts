import type { MetroStackFrame, StackFrame } from '../types/inspector.js';

export type { MetroStackFrame } from '../types/inspector.js';

/** Parse the Hermes and JavaScript stack locations needed by Metro's symbolicator. */
export function parseMetroStack(stack: string): MetroStackFrame[] {
  const frames: MetroStackFrame[] = [];
  for (const line of stack.split('\n')) {
    const withMethod = line.match(/^\s*at\s+(.+?)\s+\((address at )?(.+):(\d+):(\d+)\)\s*$/);
    const withoutMethod = withMethod
      ? null
      : line.match(/^\s*at\s+(address at )?(.+):(\d+):(\d+)\s*$/);
    const javascript =
      withMethod || withoutMethod ? null : line.match(/^(.+?)@(.+):(\d+):(\d+)\s*$/);
    const file = withMethod?.[3] ?? withoutMethod?.[2] ?? javascript?.[2];
    const lineNumber = Number(withMethod?.[4] ?? withoutMethod?.[3] ?? javascript?.[3]);
    const rawColumn = Number(withMethod?.[5] ?? withoutMethod?.[4] ?? javascript?.[4]);
    if (
      !(file && Number.isSafeInteger(lineNumber)) ||
      lineNumber < 1 ||
      !Number.isSafeInteger(rawColumn) ||
      rawColumn < 0
    ) {
      continue;
    }
    const bytecode = withMethod?.[2] === 'address at ' || withoutMethod?.[1] === 'address at ';
    frames.push({
      file,
      lineNumber,
      column: bytecode ? rawColumn : Math.max(0, rawColumn - 1),
      methodName: withMethod?.[1] ?? javascript?.[1] ?? '<unknown>',
    });
  }
  return frames;
}

function metroOrigin(frames: readonly StackFrame[]): string | null {
  for (const frame of frames) {
    const match = frame.file?.match(/^(https?:\/\/[^/]+)\//);
    if (match) {
      return match[1] ?? null;
    }
  }
  try {
    const native = require('react-native') as {
      NativeModules?: {
        SourceCode?: {
          scriptURL?: string;
          getConstants?: () => {
            scriptURL?: string;
          };
        };
      };
    };
    const sourceCode = native.NativeModules?.SourceCode;
    const scriptURL = sourceCode?.scriptURL ?? sourceCode?.getConstants?.().scriptURL;
    return typeof scriptURL === 'string'
      ? (scriptURL.match(/^(https?:\/\/[^/]+)\//)?.[1] ?? null)
      : null;
  } catch {
    return null;
  }
}

/** Use Metro's development endpoint without importing React Native internals. */
export async function symbolicateMetroFrames(
  frames: readonly StackFrame[],
): Promise<{ stack: StackFrame[] }> {
  const origin = metroOrigin(frames);
  if (!origin) {
    throw new Error('Metro bundle URL unavailable.');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(`${origin}/symbolicate`, {
      signal: controller.signal,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ stack: frames }),
    });
    if (!response.ok) {
      throw new Error(`Metro symbolication failed (${response.status}).`);
    }
    const result: unknown = await response.json();
    if (
      !result ||
      typeof result !== 'object' ||
      !('stack' in result) ||
      !Array.isArray(result.stack)
    ) {
      throw new Error('Invalid Metro symbolication response.');
    }
    return { stack: result.stack as StackFrame[] };
  } finally {
    clearTimeout(timeout);
  }
}
