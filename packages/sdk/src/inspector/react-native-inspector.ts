import type { InspectionResult, InspectorAdapter, Point, SafeValue } from '../types/core.js';
import { normalizeInspectorData, selectedSource } from './normalize.js';
import { record } from './source-candidates.js';
import { symbolicateInspectorSource } from './source-runtime.js';

// Only keep a lookup while the inspection result is reachable. Avoid retaining fibers in drafts.
const sourceLookups = new WeakMap<
  InspectionResult,
  () => ReturnType<typeof symbolicateInspectorSource>
>();
export function lookupInspectedSource(result: InspectionResult) {
  const lookup = sourceLookups.get(result);
  sourceLookups.delete(result);
  return lookup?.();
}

type PrivateInspector = (
  root: unknown,
  x: number,
  y: number,
  callback: (data: unknown) => boolean,
) => void;
type RendererInspector = (
  root: unknown,
  x: number,
  y: number,
  callback: (data: unknown) => void,
) => void;
type Renderer = { rendererConfig?: { getInspectorDataForViewAtPoint?: RendererInspector } };
type DevToolsHook = { renderers?: ReadonlyMap<unknown, Renderer> };
function loadInspector(): PrivateInspector | null {
  const global = globalThis as typeof globalThis & {
    __REACT_DEVTOOLS_GLOBAL_HOOK__?: DevToolsHook;
  };
  const hook = global.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  const renderers = hook?.renderers;
  if (!renderers?.size) {
    return null;
  }
  return (root, x, y, callback) => {
    let shouldBreak = false;
    for (const renderer of renderers.values()) {
      if (shouldBreak) {
        break;
      }
      const inspect = renderer.rendererConfig?.getInspectorDataForViewAtPoint;
      if (!inspect) {
        continue;
      }
      inspect(root, x, y, (data) => {
        const hierarchy =
          typeof data === 'object' && data !== null && 'hierarchy' in data ? data.hierarchy : null;
        if (Array.isArray(hierarchy) && hierarchy.length) {
          shouldBreak = callback(data);
        }
      });
    }
  };
}

type Measurable = {
  measureInWindow(callback: (x: number, y: number, width: number, height: number) => void): void;
};
function isMeasurable(value: unknown): value is Measurable | number {
  return (
    (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'object' &&
      value !== null &&
      'measureInWindow' in value &&
      typeof value.measureInWindow === 'function')
  );
}

const styleNames = new Set([
  'color',
  'backgroundColor',
  'fontSize',
  'fontWeight',
  'fontFamily',
  'lineHeight',
  'textAlign',
  'opacity',
  'width',
  'height',
  'minWidth',
  'minHeight',
  'maxWidth',
  'maxHeight',
  'margin',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'padding',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderWidth',
  'borderColor',
  'borderRadius',
  'flex',
  'flexDirection',
  'justifyContent',
  'alignItems',
  'position',
  'top',
  'right',
  'bottom',
  'left',
]);

function safeStyles(value: unknown): Readonly<Record<string, SafeValue>> | undefined {
  const output: Record<string, SafeValue> = {};
  const visit = (style: unknown): void => {
    if (Array.isArray(style)) {
      style.forEach(visit);
      return;
    }
    if (typeof style !== 'object' || style === null) {
      return;
    }
    for (const [key, entry] of Object.entries(style)) {
      if (!styleNames.has(key)) {
        continue;
      }
      if (typeof entry === 'string') {
        output[key] = entry.slice(0, 100);
      } else if (typeof entry === 'number' && Number.isFinite(entry)) {
        output[key] = entry;
      }
    }
  };
  visit(value);
  return Object.keys(output).length ? output : undefined;
}

/** Development inspector boundary. React Native's renderer API may change between versions. */
export class ReactNativeInspector implements InspectorAdapter {
  private root: unknown = null;
  setHostRoot(root: unknown): void {
    this.root = root;
  }

  inspectAtPoint(point: Point): Promise<InspectionResult> {
    return new Promise((resolve) => {
      const getInspectorDataForViewAtPoint = loadInspector();
      if (
        typeof this.root !== 'object' ||
        this.root === null ||
        !isMeasurable(this.root) ||
        !getInspectorDataForViewAtPoint
      ) {
        resolve({
          ok: false,
          reason: 'unavailable',
        });
        return;
      }
      const root = this.root;
      let resolved = false;
      const timeout = setTimeout(
        () =>
          finish({
            ok: false,
            reason: 'not-found',
          }),
        1500,
      );
      const finish = (result: InspectionResult): void => {
        if (resolved) {
          return;
        }
        resolved = true;
        clearTimeout(timeout);
        resolve(result);
      };
      root.measureInWindow((rootX, rootY) => {
        try {
          getInspectorDataForViewAtPoint(root, point.x - rootX, point.y - rootY, (data) => {
            finish(inspectionResult(data));
            return true;
          });
        } catch {
          finish({
            ok: false,
            reason: 'unavailable',
          });
        }
      });
    });
  }
}

function inspectionDetails(data: unknown, hierarchy: readonly string[] | undefined) {
  const props = record(record(data)?.props);
  const styles = safeStyles(props?.style);
  const text = props?.children;
  const isText = hierarchy?.some((name) => name === 'Text' || name === 'RCTText');
  return {
    ...(styles ? { styles } : {}),
    ...(isText && typeof text === 'string' && text ? { selectedText: text.slice(0, 300) } : {}),
  };
}

function inspectionResult(data: unknown): InspectionResult {
  const component = normalizeInspectorData(data);
  if (!component) {
    return { ok: false, reason: 'unsupported' };
  }
  const source = selectedSource(data);
  const node = record(data);
  const target = node?.touchedViewTag;
  const badgeTarget = node?.closestPublicInstance;
  const result: InspectionResult = {
    ok: true,
    component: {
      ...component,
      ...(source ? { source } : {}),
      ...inspectionDetails(data, component.hierarchy),
    },
    ...(typeof target === 'number' && Number.isFinite(target) ? { captureTarget: target } : {}),
    ...(typeof badgeTarget === 'object' && badgeTarget !== null && 'measureInWindow' in badgeTarget
      ? { badgeTarget }
      : {}),
  };
  if (!source) {
    sourceLookups.set(result, async () => {
      // Let the highlight render before walking the navigation tree.
      await new Promise<void>((resume) => setTimeout(resume, 0));
      return symbolicateInspectorSource(data);
    });
  }
  return result;
}
