const targets = {
  tap: 150,
  draw: 150,
  editor: null,
  toolbar: 100,
  save: 50,
  'MCP status (approx)': 500,
};
type Metric = keyof typeof targets;
const samples = new Map<Metric, number[]>();

export function percentile95(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(values.length * 0.95) - 1] ?? 0;
}

// Bound memory and avoid sorting in the middle of an animation.
export function reportLatency(metric: Metric, startedAt: number, end = Date.now()) {
  if (!(__DEV__ && Number.isFinite(startedAt)) || startedAt > end) {
    return;
  }
  const elapsed = end - startedAt;
  const recent = samples.get(metric) ?? [];
  if (recent.length === 100) {
    recent.shift();
  }
  recent.push(elapsed);
  samples.set(metric, recent);
  console.info(
    '[MobMark] ' +
      metric +
      ' ' +
      elapsed +
      'ms · p95 ' +
      percentile95(recent) +
      'ms (' +
      recent.length +
      ' samples)' +
      (targets[metric] === null ? '' : ` · target <${targets[metric]}ms`),
  );
}
