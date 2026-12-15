import type { AnnotationPersistence, PersistedAnnotations } from '@mobmark/sdk';
import { Directory, File, Paths } from 'expo-file-system';

const root = new Directory(Paths.document, 'mobmark');
const screenshots = new Directory(root, 'screenshots');
const state = new File(root, 'annotations.json');
const legacyRoot = new Directory(Paths.document, 'mobnotation');
const legacyScreenshots = new Directory(legacyRoot, 'screenshots');
const legacyState = new File(legacyRoot, 'annotations.json');

function ensureDirectories(): void {
  root.create({ idempotent: true, intermediates: true });
  screenshots.create({ idempotent: true, intermediates: true });
}

export const annotationStorage: AnnotationPersistence = {
  async load() {
    if (state.exists) {
      return JSON.parse(await state.text()) as PersistedAnnotations;
    }
    if (!legacyState.exists) {
      return null;
    }
    const saved = JSON.parse(await legacyState.text()) as PersistedAnnotations;
    try {
      ensureDirectories();
      const items = await Promise.all(
        saved.items.map(async (item) => {
          const screenshot = item.screenshot;
          if (
            !(screenshot?.uri.startsWith(legacyScreenshots.uri) && new File(screenshot.uri).exists)
          ) {
            return item;
          }
          const destination = new File(
            screenshots,
            `${item.id.replace(/[^a-zA-Z0-9_-]/g, '_')}-${Date.now()}-${Math.random().toString(36).slice(2)}.png`,
          );
          await new File(screenshot.uri).copy(destination);
          return {
            ...item,
            screenshot: {
              ...screenshot,
              uri: destination.uri,
            },
          };
        }),
      );
      const migrated = { ...saved, items };
      await annotationStorage.save(migrated);
      return migrated;
    } catch {
      // The original directory remains readable if migration cannot finish.
      return saved;
    }
  },
  async save(value) {
    ensureDirectories();
    const temporary = new File(root, 'annotations.next.json');
    await temporary.write(JSON.stringify(value));
    await temporary.move(state, { overwrite: true });
  },
  async retainScreenshot(uri, annotationId) {
    ensureDirectories();
    const safeId = annotationId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const destination = new File(
      screenshots,
      `${safeId}-${Date.now()}-${Math.random().toString(36).slice(2)}.png`,
    );
    await new File(uri).copy(destination);
    return destination.uri;
  },
  async removeScreenshot(uri) {
    if (!(uri.startsWith(screenshots.uri) || uri.startsWith(legacyScreenshots.uri))) {
      return;
    }
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  },
};
