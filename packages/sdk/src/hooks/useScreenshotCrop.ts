import type React from 'react';
import { useRef, useState } from 'react';
import type { View } from 'react-native';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import type { ComponentInfo } from '../types/core.js';
import type { CropRender, Snapshot } from '../types/provider.js';

async function captureView(root: React.ComponentRef<typeof View>): Promise<string> {
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const capture = captureRef(root, { format: 'png', result: 'tmpfile' });
  capture.then(
    (uri) => {
      if (expired) {
        releaseCapture(uri);
      }
    },
    () => {
      /* Intentionally inert callback. */
    },
  );
  try {
    return await Promise.race([
      capture,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          expired = true;
          reject(new Error('Screenshot capture timed out'));
        }, 8000);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
export function screenshotImageUri(uri: string): string {
  if (/^(?:file|content|https?|data):/i.test(uri)) {
    return uri;
  }
  return `file://${uri.startsWith('/') ? '' : '/'}${uri}`;
}
export async function takeSnapshot(root: React.ComponentRef<typeof View>): Promise<Snapshot> {
  const bounds = await new Promise<ComponentInfo['bounds']>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Capture root measurement timed out')), 3000);
    root.measureInWindow((x, y, width, height) => {
      clearTimeout(timer);
      if (width > 0 && height > 0) {
        resolve({
          x,
          y,
          width,
          height,
        });
      } else {
        reject(new Error('Capture root has no visible bounds'));
      }
    });
  });
  const uri = await captureView(root);
  return { uri, bounds };
}

export function useScreenshotCrop(): {
  cropView: React.RefObject<React.ComponentRef<typeof View> | null>;
  cropReady: React.RefObject<{
    resolve: () => void;
    reject: (error: Error) => void;
  } | null>;
  cropRender: CropRender | null;
  cropSnapshot: (snapshot: Snapshot, selected: ComponentInfo['bounds']) => Promise<string>;
} {
  const cropView = useRef<React.ComponentRef<typeof View>>(null);
  const cropReady = useRef<{
    resolve: () => void;
    reject: (reason: Error) => void;
  } | null>(null);
  const [cropRender, setCropRender] = useState<CropRender | null>(null);
  async function cropSnapshot(
    snapshot: Snapshot,
    selected: ComponentInfo['bounds'],
  ): Promise<string> {
    const left = Math.max(selected.x, snapshot.bounds.x);
    const top = Math.max(selected.y, snapshot.bounds.y);
    const right = Math.min(selected.x + selected.width, snapshot.bounds.x + snapshot.bounds.width);
    const bottom = Math.min(
      selected.y + selected.height,
      snapshot.bounds.y + snapshot.bounds.height,
    );
    if (right <= left || bottom <= top) {
      throw new Error('Selection is outside capture root');
    }
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Crop image load timed out')), 5000);
        cropReady.current = {
          resolve: () => {
            clearTimeout(timer);
            resolve();
          },
          reject: (reason) => {
            clearTimeout(timer);
            reject(reason);
          },
        };
        setCropRender({
          uri: screenshotImageUri(snapshot.uri),
          bounds: snapshot.bounds,
          selected: {
            x: left,
            y: top,
            width: right - left,
            height: bottom - top,
          },
        });
      });
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Crop render timed out')), 3000);
        requestAnimationFrame(() => {
          clearTimeout(timer);
          resolve();
        });
      });
      if (!cropView.current) {
        throw new Error('Crop view unavailable');
      }
      return await captureView(cropView.current);
    } finally {
      cropReady.current = null;
      setCropRender(null);
    }
  }

  return { cropView, cropReady, cropRender, cropSnapshot };
}
