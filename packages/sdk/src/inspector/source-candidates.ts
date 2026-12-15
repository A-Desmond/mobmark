import type { InspectorData, SourceCandidate } from '../types/inspector.js';

export function record(value: unknown): InspectorData | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as InspectorData)
    : null;
}

function stackText(value: unknown): string | null {
  const stack = typeof value === 'string' ? value : record(value)?.stack;
  if (typeof stack === 'string') {
    return stack;
  }
  const nested = record(stack)?.stack;
  return typeof nested === 'string' ? nested : null;
}

function chain(start: InspectorData, key: 'return' | '_debugOwner'): InspectorData[] {
  const visited = new Set([start]);
  const result: InspectorData[] = [];
  let current = record(start[key]);
  while (current && result.length < 32 && !visited.has(current)) {
    visited.add(current);
    result.push(current);
    current = record(current[key]);
  }
  return result;
}

function candidate(
  node: InspectorData | null,
  via: SourceCandidate['via'],
  source?: unknown,
): SourceCandidate {
  return {
    locations: [node?._debugSource, node?._source, record(node?._debugInfo)?.source, source],
    stack: stackText(node?._debugStack),
    via,
  };
}

// React Navigation gives the pressed BottomTabItem its own route, even when
// another tab is active. Never infer the target from the active route or label.
function tabRoute(node: InspectorData): string | null {
  const props = record(node.memoizedProps);
  const route = record(props?.route);
  if (typeof route?.name !== 'string' || !route.name) {
    return null;
  }
  const type = node.type;
  const name = typeof type === 'function' ? type.name : record(type)?.displayName;
  if (
    name === 'BottomTabItem' ||
    (typeof props?.focused === 'boolean' && record(props.descriptor)?.route === route)
  ) {
    return route.name;
  }
  return null;
}

function screenType(node: InspectorData): unknown {
  const type = node.type;
  return typeof type === 'function' && 'Screen' in type ? type.Screen : record(type)?.Screen;
}

// Expo Router's layout retains the original JSX elements in children. Match
// the navigator's own Screen type and a unique name before using its stack.
function matchingScreen(node: InspectorData, screen: unknown, route: string): InspectorData | null {
  const children = record(node.memoizedProps)?.children;
  let match: InspectorData | null = null;
  const list = Array.isArray(children) ? children : [children];
  if (list.length > 128) {
    return null;
  }
  for (const item of list) {
    const element = record(item);
    if (!element || element.type !== screen || record(element.props)?.name !== route) {
      continue;
    }
    if (match) {
      return null;
    }
    match = element;
  }
  return match;
}

/** Yield only the selected node on the fast path. Ancestors are read on demand. */
export function* sourceCandidates(value: unknown): Generator<SourceCandidate> {
  const data = record(value);
  if (!data) {
    return;
  }
  const selected = record(data.closestInstance);
  yield candidate(selected, undefined, data.source);
  if (selected) {
    yield* ancestorCandidates(selected);
  }
  const stack = stackText(data.componentStack);
  if (stack) {
    yield { locations: [], stack, via: 'parent' };
  }
}

function* ancestorCandidates(selected: InspectorData): Generator<SourceCandidate> {
  const parents = chain(selected, 'return');
  const owners = chain(selected, '_debugOwner');
  const parentSet = new Set(parents);
  // Some renderer versions expose only the owner path for composite nodes.
  const navigationPath = parents.length ? parents : owners;
  let route = tabRoute(selected);
  let reachedNavigator = false;
  for (let index = 0; index < Math.max(parents.length, owners.length); index++) {
    const node = navigationPath[index];
    if (node && !reachedNavigator) {
      route ??= tabRoute(node);
      const screen = route && screenType(node);
      if (route && screen) {
        reachedNavigator = true;
        const match = matchingScreen(node, screen, route);
        if (match) {
          yield candidate(match, 'navigation');
        }
      }
    }
    const parent = parents[index];
    if (parent) {
      yield candidate(parent, 'parent');
    }
    const owner = owners[index];
    if (owner && !parentSet.has(owner)) {
      yield candidate(owner, 'parent');
    }
  }
}
