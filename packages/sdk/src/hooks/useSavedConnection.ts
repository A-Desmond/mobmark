import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';
import { parseSavedConnection, type SavedConnection } from '../state/saved-connection.js';

// The cache folder is not backed up or shown in Files; if the system clears it, MobMark finds
// the server through Metro again.
const folder = () => new Directory(Paths.cache, 'mobmark');
const file = () => new File(folder(), 'connection.json');

async function load(): Promise<SavedConnection | null> {
  try {
    const saved = file();
    return saved.exists ? parseSavedConnection(await saved.text()) : null;
  } catch {
    return null;
  }
}

async function save(text: string): Promise<void> {
  folder().create({ idempotent: true, intermediates: true });
  // Version 19 writes synchronously and later versions return a promise; await covers both.
  await file().write(text);
}

/**
 * Keeps the MCP connection across reloads when the app passes no persistence adapter.
 * Returns false until the saved connection has been read, so nothing connects before then.
 */
export function useSavedConnection(
  withoutPersistence: boolean,
  enabled: boolean,
  apply: (saved: SavedConnection) => void,
  value: SavedConnection,
): boolean {
  // Only development builds with MobMark turned on keep a connection file.
  const active = withoutPersistence && enabled && __DEV__;
  const [ready, setReady] = useState(!active);
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const written = useRef<string | null>(null);
  const writing = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!active) {
      setReady(true);
      return;
    }
    let current = true;
    setReady(false);
    load().then((saved) => {
      if (!current) {
        return;
      }
      if (saved) {
        written.current = JSON.stringify(saved);
        applyRef.current(saved);
      }
      setReady(true);
    });
    return () => {
      current = false;
    };
  }, [active]);

  const text = JSON.stringify(value);
  useEffect(() => {
    if (!(active && ready) || text === written.current) {
      return;
    }
    written.current = text;
    writing.current = writing.current
      .then(() => save(text))
      .catch(() => {
        // Only the reconnect after a reload is lost; the next change tries again.
        written.current = null;
      });
  }, [active, ready, text]);

  return ready;
}
