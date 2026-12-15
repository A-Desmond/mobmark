import type { Point, SourceLocation } from '../types/core.js';
import type {
  CandidateStack,
  DevToolsHook,
  Measurable,
  StackFrame,
  SymbolicationTools,
} from '../types/inspector.js';
import { parseMetroStack, symbolicateMetroFrames } from './metro-symbolication.js';
import { directLocation, projectLocation } from './normalize.js';
import { record, sourceCandidates } from './source-candidates.js';

// Give each distinct stack a turn before taking deeper frames. React often
// repeats the same JSX runtime and renderer frames throughout the tree.
function metroBatch(stacks: CandidateStack[]) {
  const batch: { frame: StackFrame; rank: number }[] = [];
  const seen = new Set<string>();
  const add = (rank: number, depth: number) => {
    const frame = stacks[rank]?.frames[depth];
    if (!frame || batch.length >= 48) {
      return;
    }
    const key = JSON.stringify([frame.file, frame.lineNumber, frame.column]);
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    batch.push({ frame, rank });
  };
  // JSX runtime frames can precede the actual declaration. Reserve several
  // positions for a matched tab, the tapped node and the final component stack.
  const tab = stacks.findIndex((stack) => stack.via === 'navigation');
  for (const rank of [0, tab, stacks.length - 1]) {
    if (rank >= 0) {
      for (let depth = 0; depth < 3; depth++) {
        add(rank, depth);
      }
    }
  }
  for (let depth = 0; depth < 12 && batch.length < 48; depth++) {
    for (let rank = 0; rank < stacks.length; rank++) {
      add(rank, depth);
    }
  }
  return batch.sort((a, b) => a.rank - b.rank);
}

/** Resolve one selection in one bounded Metro request. A readable parent is
 * still useful if Metro cannot map the selected component's bundle position. */
export async function symbolicateInspectorSource(
  data: unknown,
  parseStack: (stack: string) => StackFrame[] = parseMetroStack,
  symbolicate: (frames: StackFrame[]) => Promise<{ stack: StackFrame[] }> = symbolicateMetroFrames,
): Promise<SourceLocation | null> {
  const { stacks, fallback } = collectStacks(data, parseStack);
  if (!stacks.length) {
    return fallback;
  }
  const batch = metroBatch(stacks);
  try {
    const result = await symbolicate(batch.map((entry) => entry.frame));
    for (const [index, frame] of result.stack.entries()) {
      if (typeof frame.file !== 'string' || !/\.[jt]sx?(?:[?#].*)?$/.test(frame.file)) {
        continue;
      }
      const source = projectLocation({
        file: frame.file,
        line: frame.lineNumber,
        column: typeof frame.column === 'number' ? frame.column + 1 : undefined,
      });
      const via = stacks[batch[index]?.rank ?? 0]?.via;
      if (source) {
        return via
          ? {
              ...source,
              via,
            }
          : source;
      }
    }
  } catch {
    // Selection can succeed even if Metro is unreachable.
  }
  return fallback;
}

/** SDK-owned fallback for host inspector adapters that return component bounds but no source. */
export function resolveSourceAtPoint(
  root: unknown,
  point: Point,
  tools?: SymbolicationTools,
): Promise<SourceLocation | null> {
  if (
    !root ||
    typeof root !== 'object' ||
    !('measureInWindow' in root) ||
    typeof root.measureInWindow !== 'function'
  ) {
    return Promise.resolve(null);
  }
  const hook = (
    globalThis as typeof globalThis & {
      __REACT_DEVTOOLS_GLOBAL_HOOK__?: DevToolsHook;
    }
  ).__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (!hook?.renderers?.size) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let finished = false;
    const timeout = setTimeout(() => finish(null), 4000);
    const finish = (source: SourceLocation | null): void => {
      if (finished) {
        return;
      }
      finished = true;
      clearTimeout(timeout);
      resolve(source);
    };
    try {
      (root as Measurable).measureInWindow((rootX, rootY) => {
        try {
          let dispatched = false;
          for (const renderer of hook.renderers?.values() ?? []) {
            const inspect = renderer.rendererConfig?.getInspectorDataForViewAtPoint;
            if (!inspect) {
              continue;
            }
            dispatched = true;
            let found = false;
            inspect(root, point.x - rootX, point.y - rootY, (data) => {
              const hierarchy = record(data)?.hierarchy;
              if (finished || !Array.isArray(hierarchy) || !hierarchy.length || found) {
                return false;
              }
              found = true;
              symbolicateInspectorSource(data, tools?.parseStack, tools?.symbolicate).then(
                finish,
                () => finish(null),
              );
              return true;
            });
            if (found) {
              return;
            }
          }
          if (!dispatched) {
            finish(null);
          }
        } catch {
          finish(null);
        }
      });
    } catch {
      finish(null);
    }
  });
}

function collectStacks(data: unknown, parseStack: (stack: string) => StackFrame[]) {
  const stacks: CandidateStack[] = [];
  const seen = new Set<string>();
  let fallback: SourceLocation | null = null;
  for (const candidate of sourceCandidates(data)) {
    const direct = directLocation(candidate);
    if (direct) {
      fallback = candidate.via
        ? {
            ...direct,
            via: candidate.via,
          }
        : direct;
      break;
    }
    const { stack, via } = candidate;
    if (!stack || seen.has(stack)) {
      continue;
    }
    seen.add(stack);
    try {
      const frames = parseStack(stack).slice(0, 12);
      if (frames.length) {
        stacks.push({
          frames,
          via,
        });
      }
    } catch {
      // Some native frames have no JavaScript position.
    }
  }
  return { stacks, fallback };
}
