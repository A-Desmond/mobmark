import { useEffect, useMemo, useRef, useState } from 'react';
import { createWriter, restore } from '../state/persistence.js';
import type { AnnotationPersistence, PersistedAnnotations } from '../types/mcp.js';

export function usePersistence(
  storage: AnnotationPersistence | undefined,
  apply: (saved: PersistedAnnotations) => void,
  report: (message: string) => void,
) {
  const [loaded, setLoaded] = useState<AnnotationPersistence>();
  const [failed, setFailed] = useState<AnnotationPersistence>();
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const writer = useMemo(
    () => storage && createWriter(storage, () => report('Could not save annotations locally.')),
    [storage, report],
  );

  useEffect(() => {
    if (!storage) {
      return;
    }
    let active = true;
    setLoaded(undefined);
    setFailed(undefined);
    restore(storage)
      .then((saved) => {
        if (!active) {
          return;
        }
        if (saved) {
          applyRef.current(saved);
        }
        setLoaded(storage);
      })
      .catch(() => {
        if (!active) {
          return;
        }
        setFailed(storage);
        report('Could not restore annotations. Local saving paused until reload.');
      });
    return () => {
      active = false;
    };
  }, [storage, report]);

  return {
    ready: !storage || storage === loaded || storage === failed,
    write: storage && storage === loaded ? writer : undefined,
  };
}
