/** Derive a phone-reachable MCP URL from the local Metro bundle URL. */
export function endpointFromMetroUrl(scriptUrl: unknown, port = 4748): string | null {
  if (typeof scriptUrl !== 'string' || !Number.isInteger(port) || port < 1 || port > 65_535) {
    return null;
  }
  try {
    const url = new URL(scriptUrl);
    if (url.protocol !== 'http:') {
      return null;
    }
    const host = url.hostname.toLowerCase();
    const octets = host.split('.').map(Number);
    const privateIpv4 =
      octets.length === 4 &&
      octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) &&
      (octets[0] === 10 ||
        (octets[0] === 172 && (octets[1] ?? 0) >= 16 && (octets[1] ?? 0) <= 31) ||
        (octets[0] === 192 && octets[1] === 168));
    if (
      !privateIpv4 &&
      host !== 'localhost' &&
      host !== '127.0.0.1' &&
      host !== '[::1]' &&
      !host.endsWith('.local')
    ) {
      return null;
    }
    return `http://${url.hostname}:${port}`;
  } catch {
    return null;
  }
}
