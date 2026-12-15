import { sourceLabel } from '../shared/source-label.js';
import type { Annotation } from '../types/core.js';
import type { OutputFormat } from '../types/export.js';

export const outputFormats = ['compact', 'standard', 'detailed', 'forensic'] as const;

function inline(value: string): string {
  return value.replace(/[\\`*_{}[\]<>|]/g, '\\$&').replace(/\r?\n/g, ' ');
}

function appendSource(lines: string[], item: Annotation): void {
  const source = item.component.source;
  if (!source) {
    lines.push('- Source: unavailable');
    return;
  }
  lines.push(
    `- Source: ${inline(source.file)}:${source.line}${source.column ? `:${source.column}` : ''}`,
  );
  if (source.via) {
    lines.push(`- Source type: ${sourceLabel(source)}`);
  }
}

function appendContextAndHierarchy(lines: string[], item: Annotation, format: OutputFormat): void {
  const component = item.component;
  if (component.context?.trim()) {
    lines.push(`- Context: ${inline(component.context.trim().replace(/\s+/g, ' ').slice(0, 600))}`);
  }
  if (format !== 'compact' && component.hierarchy?.length) {
    const names = format === 'standard' ? component.hierarchy.slice(-3) : component.hierarchy;
    lines.push(`- Hierarchy: ${names.map(inline).join(' > ')}`);
  }
}

function appendDetails(lines: string[], item: Annotation, format: OutputFormat): void {
  const component = item.component;
  if (format !== 'detailed' && format !== 'forensic' && component.selectionMode !== 'area') {
    return;
  }
  const { x, y, width, height } = component.bounds;
  lines.push(`- Bounds: ${x}, ${y}; ${width} × ${height}`);
  if (component.selectedText) {
    lines.push(`- Selected text: ${inline(component.selectedText)}`);
  }
  if (item.screenshot) {
    lines.push('- Screenshot attached; image bytes are not included in this Markdown');
  }
}

function appendForensic(lines: string[], item: Annotation, format: OutputFormat): void {
  if (format !== 'forensic') {
    return;
  }
  lines.push(`- Annotation ID: ${inline(item.id)}`, `- Created: ${inline(item.createdAt)}`);
  if (item.component.styles && Object.keys(item.component.styles).length) {
    lines.push(`- Styles: ${inline(JSON.stringify(item.component.styles))}`);
  }
}

function section(item: Annotation, index: number, format: OutputFormat): string {
  const component = item.component;
  const lines = [`## Annotation ${index + 1}`, '', `- Component: ${inline(component.name)}`];
  if (component.selectionMode) {
    lines.push(`- Selection: ${component.selectionMode}`);
  }
  appendSource(lines, item);
  appendContextAndHierarchy(lines, item, format);
  appendDetails(lines, item, format);
  appendForensic(lines, item, format);
  lines.push('', '### Requested fix', '', item.feedback.trim());
  return lines.join('\n');
}

/** Serialize local React Native feedback at the selected level of detail. */
export function toMarkdown(
  annotations: readonly Annotation[],
  format: OutputFormat = 'detailed',
): string {
  return `# UI feedback${annotations.length ? `\n\n${annotations.map((item, index) => section(item, index, format)).join('\n\n')}` : ''}\n`;
}
