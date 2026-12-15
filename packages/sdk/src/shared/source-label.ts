import type { SourceLocation } from '../types/core.js';

export function sourceLabel(source?: SourceLocation): string {
  if (source?.via === 'navigation') {
    return 'Tab configuration';
  }
  if (source?.via === 'parent') {
    return 'Parent component';
  }
  return 'Source';
}
