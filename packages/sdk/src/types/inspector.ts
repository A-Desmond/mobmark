import type { SourceLocation } from './core.js';

export type SourceCandidate = {
  locations: readonly unknown[];
  stack: string | null;
  via: SourceLocation['via'];
};

export type StackFrame = {
  file?: string | null;
  lineNumber?: number | null;
  column?: number | null;
  methodName?: string | null;
};

export type CandidateStack = {
  frames: StackFrame[];
  via: SourceLocation['via'];
};

export type MetroStackFrame = {
  file: string;
  lineNumber: number;
  column: number;
  methodName: string;
};

export type InspectorData = Record<string, unknown>;
export type Renderer = {
  rendererConfig?: {
    getInspectorDataForViewAtPoint?: (
      root: unknown,
      x: number,
      y: number,
      callback: (data: unknown) => boolean,
    ) => void;
  };
};
export type DevToolsHook = { renderers?: ReadonlyMap<unknown, Renderer> };
export type Measurable = {
  measureInWindow(callback: (x: number, y: number, width: number, height: number) => void): void;
};
export type SymbolicationTools = {
  parseStack(stack: string): StackFrame[];
  symbolicate(frames: StackFrame[]): Promise<{ stack: StackFrame[] }>;
};
