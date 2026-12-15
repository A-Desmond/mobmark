import { isBounds } from '../shared/geometry.js';
import type { ComponentInfo, SourceLocation } from '../types/core.js';
import type { SourceCandidate } from '../types/inspector.js';
import { record, sourceCandidates } from './source-candidates.js';

function projectSourcePath(raw: string): string | null {
  let path = raw.replace(/^file:\/\//, '').replace(/\\/g, '/');
  path = path.replace(/^https?:\/\/[^/]+\//, '').replace(/[?#].*$/, '');
  const parts = path.split('/').filter(Boolean);
  // Check the original path before shortening it: a dependency can contain
  // its own src/ directory and must never be attributed to the host app.
  if (
    parts.some((part) => part === 'node_modules' || part === 'react-native') ||
    parts.some((part, index) => part === 'packages' && parts[index + 1] === 'sdk')
  ) {
    return null;
  }
  const roots = [
    'apps',
    'packages',
    'modules',
    'examples',
    'src',
    'app',
    'pages',
    'components',
    'screens',
    'features',
  ];
  const root = parts.findIndex((part) => roots.includes(part));
  if (root >= 0) {
    return parts.slice(root).join('/');
  }
  if (path.startsWith('/') || /^[A-Za-z]:\//.test(path) || parts.includes('..')) {
    return null;
  }
  return path.replace(/^\.\//, '') || null;
}

/** Convert renderer inspection data to a bounded, serializable snapshot. */
export function normalizeInspectorData(value: unknown): ComponentInfo | null {
  const data = record(value);
  const frame = record(data?.frame);
  if (!(data && frame)) {
    return null;
  }
  const bounds = {
    x: frame.left,
    y: frame.top,
    width: frame.width,
    height: frame.height,
  };
  if (!isBounds(bounds)) {
    return null;
  }
  const hierarchy = Array.isArray(data.hierarchy) ? data.hierarchy : [];
  const selected =
    typeof data.selectedIndex === 'number' &&
    Number.isInteger(data.selectedIndex) &&
    data.selectedIndex >= 0 &&
    data.selectedIndex < hierarchy.length
      ? data.selectedIndex
      : hierarchy.length - 1;
  const start = Math.max(0, selected - 15);
  const entries = hierarchy.slice(start, start + 16);
  const indexedNames = entries.map((entry) => {
    const name = record(entry)?.name;
    return typeof name === 'string' && name.length > 0 ? name.slice(0, 100) : null;
  });
  const names = indexedNames.filter((name): name is string => name !== null);
  const name = indexedNames[selected - start] ?? names.at(-1) ?? 'Unknown component';
  const context = typeof data.context === 'string' ? data.context.trim().slice(0, 600) : '';
  return {
    name,
    bounds,
    ...(names.length ? { hierarchy: names } : {}),
    ...(context ? { context } : {}),
  };
}

/** Only project-relative source paths may be exported. */
export function normalizeSource(value: unknown): SourceLocation | null {
  const source = record(value);
  if (
    !source ||
    typeof source.file !== 'string' ||
    source.file.startsWith('/') ||
    /^[A-Za-z]:[\\/]/.test(source.file) ||
    source.file.includes('..')
  ) {
    return null;
  }
  if (typeof source.line !== 'number' || !Number.isInteger(source.line) || source.line < 1) {
    return null;
  }
  const column = source.column;
  return {
    file: source.file.slice(0, 300),
    line: source.line,
    kind: source.kind === 'definition' ? 'definition' : 'call-site',
    ...(source.via === 'parent' || source.via === 'navigation' ? { via: source.via } : {}),
    ...(typeof column === 'number' && Number.isInteger(column) && column >= 1 ? { column } : {}),
  };
}

function sourceFromStack(value: unknown): SourceLocation | null {
  if (typeof value !== 'string') {
    return null;
  }
  const lines = value.split(/\r?\n/);
  // The frame function is usually the owner rendering the selected JSX node
  // (for example `FixtureHeader` when selecting a `View`), so matching the
  // frame name to the native component name would discard valid call sites.
  for (const line of lines) {
    const source = sourceFromFrame(line);
    if (source) {
      return source;
    }
  }
  return null;
}
function sourceFromFrame(line: string): SourceLocation | null {
  // Avoid scanning a long Metro .bundle URL from every character. Only
  // source frames can match the path expression below.
  if (!/\.[jt]sx?(?:\?|:\d)/.test(line)) {
    return null;
  }
  // Metro/Hermes, V8 and React's formatted component stacks use slightly
  // different prefixes ("at Foo (file:line:column)", "address at ...",
  // and URL frames). Match the location itself rather than its prefix.
  const matches = line.matchAll(
    /((?:[^\s()]|\([^()\s]+\)\/)+?\.(?:tsx?|jsx?))(?:\?[^\s():]*)?:(\d+)(?::(\d+))?/g,
  );
  for (const match of matches) {
    const raw = match[1];
    if (!raw) {
      continue;
    }
    if (raw.includes('react-jsx-dev-runtime') || raw.includes('jsx-dev-runtime')) {
      continue;
    }
    const file = projectSourcePath(raw);
    if (!file) {
      continue;
    }
    const source = normalizeSource({
      file,
      line: Number(match[2]),
      column: match[3] ? Number(match[3]) : undefined,
      kind: 'call-site',
    });
    if (source) {
      return source;
    }
  }
  return null;
}

export function projectLocation(value: unknown): SourceLocation | null {
  const source = record(value);
  if (!source) {
    return null;
  }
  const file = source.fileName ?? source.file ?? source.filename;
  const line = source.lineNumber ?? source.line;
  const column = source.columnNumber ?? source.column;
  if (typeof file !== 'string' || typeof line !== 'number') {
    return null;
  }
  if (/\.bundle(?:[?#]|$)/.test(file)) {
    return null;
  }
  const relative = projectSourcePath(file);
  return relative
    ? normalizeSource({
        file: relative,
        line,
        column,
        kind: 'call-site',
      })
    : null;
}

export function directLocation(candidate: SourceCandidate): SourceLocation | null {
  for (const location of candidate.locations) {
    const source = projectLocation(location);
    if (source) {
      return source;
    }
  }
  return sourceFromStack(candidate.stack);
}

export function selectedSource(value: unknown): SourceLocation | null {
  const first = sourceCandidates(value).next();
  return first.done ? null : directLocation(first.value);
}

export function sourceFromInspectorData(value: unknown): SourceLocation | null {
  for (const candidate of sourceCandidates(value)) {
    const source = directLocation(candidate);
    if (source) {
      return candidate.via
        ? {
            ...source,
            via: candidate.via,
          }
        : source;
    }
  }
  return null;
}
