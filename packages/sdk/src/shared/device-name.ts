const MAX_LENGTH = 100;
const appleDevices: Readonly<Record<string, string>> = { pad: 'iPad', tv: 'Apple TV' };

function text(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

/**
 * Label the sending device for agents, for example "Google Pixel 8 · Android 15"
 * or "iPad · iOS 19.1". Takes React Native's Platform values so it stays testable.
 */
export function deviceName(os: string, constants: unknown): string {
  const info = (typeof constants === 'object' && constants !== null ? constants : {}) as Record<
    string,
    unknown
  >;
  let name: string;
  if (os === 'ios') {
    const device = appleDevices[text(info.interfaceIdiom)] ?? 'iPhone';
    const version = text(info.osVersion);
    name = version ? `${device} · iOS ${version}` : device;
  } else if (os === 'android') {
    const manufacturer = text(info.Manufacturer);
    const model = text(info.Model);
    // Many models already start with the manufacturer, such as "Pixel 8" vs "Google Pixel 8".
    const device =
      manufacturer && !model.toLowerCase().startsWith(manufacturer.toLowerCase())
        ? `${manufacturer} ${model}`.trim()
        : model || manufacturer || 'Android device';
    const version = text(info.Release);
    name = version ? `${device} · Android ${version}` : device;
  } else {
    name = os ? `${os} device` : 'Mobile device';
  }
  return name.slice(0, MAX_LENGTH);
}
