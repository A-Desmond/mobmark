import type { Annotation, ComponentInfo } from './core.js';

export type Session =
  | { readonly mode: 'idle' }
  | { readonly mode: 'selecting' }
  | { readonly mode: 'inspecting'; readonly requestId: number }
  | {
      readonly mode: 'editing';
      readonly component: ComponentInfo;
      readonly annotationId?: string;
    };

export type SessionAction =
  | { readonly type: 'START_SELECTION' }
  | { readonly type: 'START_INSPECTION'; readonly requestId: number }
  | {
      readonly type: 'INSPECTED';
      readonly requestId: number;
      readonly component: ComponentInfo;
    }
  | { readonly type: 'EDIT'; readonly annotation: Annotation }
  | { readonly type: 'CANCEL' }
  | { readonly type: 'SAVED' };
