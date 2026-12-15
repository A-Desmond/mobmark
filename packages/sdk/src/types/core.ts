export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Bounds extends Point {
  readonly height: number;
  readonly width: number;
}

export interface SourceLocation {
  readonly column?: number;
  readonly file: string;
  readonly kind: 'call-site' | 'definition';
  readonly line: number;
  /** Set when a surrounding component or a matched tab declaration supplied the location. */
  readonly via?: 'parent' | 'navigation';
}

export type SafeValue =
  | null
  | boolean
  | number
  | string
  | readonly SafeValue[]
  | { readonly [key: string]: SafeValue };

export interface ComponentInfo {
  readonly bounds: Bounds;
  /** Short surrounding text supplied by an inspector, when available. */
  readonly context?: string;
  readonly hierarchy?: readonly string[];
  readonly name: string;
  readonly selectedText?: string;
  readonly selectionMode?: 'elements' | 'multi' | 'area' | 'text' | 'animation';
  readonly source?: SourceLocation;
  readonly styles?: Readonly<Record<string, SafeValue>>;
}

export type InspectionResult =
  | {
      readonly ok: true;
      readonly component: ComponentInfo;
      /** Transient host instance; never persist this in an annotation. */
      readonly captureTarget?: unknown;
      /** Transient measurable host instance used to keep annotation badges attached while content moves. */
      readonly badgeTarget?: unknown;
    }
  | {
      readonly ok: false;
      readonly reason: 'unsupported' | 'not-found' | 'unavailable';
    };

export interface InspectorAdapter {
  inspectAtPoint(point: Point): Promise<InspectionResult>;
  setHostRoot?(root: unknown): void;
}

export interface ScreenshotAttachment {
  readonly mimeType: 'image/png' | 'image/jpeg';
  readonly uri: string;
}

export interface Annotation {
  readonly component: ComponentInfo;
  readonly createdAt: string;
  readonly feedback: string;
  readonly id: string;
  readonly screenshot?: ScreenshotAttachment;
  /** Explicit removal survives offline edits until the next MCP upload. */
  readonly screenshotRemoved?: boolean;
}
