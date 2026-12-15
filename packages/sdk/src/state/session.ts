import type { Session, SessionAction } from '../types/session.js';

/** Invalid and stale transitions leave the session unchanged. */
export function transition(session: Session, action: SessionAction): Session {
  if (action.type === 'CANCEL') {
    return { mode: 'idle' };
  }
  switch (session.mode) {
    case 'idle':
      if (action.type === 'START_SELECTION') {
        return {
          mode: 'selecting',
        };
      }
      if (action.type === 'EDIT') {
        return {
          mode: 'editing',
          component: action.annotation.component,
          annotationId: action.annotation.id,
        };
      }
      return session;
    case 'selecting':
      return action.type === 'START_INSPECTION'
        ? {
            mode: 'inspecting',
            requestId: action.requestId,
          }
        : session;
    case 'inspecting':
      return action.type === 'INSPECTED' && action.requestId === session.requestId
        ? {
            mode: 'editing',
            component: action.component,
          }
        : session;
    case 'editing':
      return action.type === 'SAVED' ? { mode: 'idle' } : session;
    default:
      return session;
  }
}

// A new selection needs both a visible preview and a draft. On native
// surfaces the draft may arrive later, once the original screen is captured.
export function editorState(session: Session, hasDraft: boolean, previewPending: boolean) {
  if (session.mode === 'inspecting' || previewPending) {
    return 'ready';
  }
  if (hasDraft) {
    return 'open';
  }
  return session.mode === 'idle' ? 'unmounted' : 'ready';
}

export const selectionPreviewMs = 300;
