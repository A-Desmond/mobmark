import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export class Store {
  constructor(directory, { eventLimit = 10_000, pruneInterval = 100 } = {}) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.directory = directory;
    this.eventLimit = eventLimit;
    this.pruneInterval = pruneInterval;
    this.db = new DatabaseSync(join(directory, 'annotations.sqlite'));
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        device_name TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS device_keys (
        session_id TEXT PRIMARY KEY,
        digest TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS annotations (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES sessions(id),
        revision INTEGER NOT NULL,
        content TEXT NOT NULL,
        screenshot_id TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        thread TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS annotations_session_status ON annotations(session_id, status);
      CREATE INDEX IF NOT EXISTS annotations_screenshot ON annotations(screenshot_id);
      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        annotation_id TEXT NOT NULL,
        session_id TEXT,
        kind TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
    if (
      !this.db
        .prepare('PRAGMA table_info(events)')
        .all()
        .some((column) => column.name === 'session_id')
    ) {
      this.db.exec('ALTER TABLE events ADD COLUMN session_id TEXT');
    }
    this.db.exec('CREATE INDEX IF NOT EXISTS events_session_seq ON events(session_id, seq)');
    this.getAnnotationStatement = this.db.prepare('SELECT * FROM annotations WHERE id = ?');
    this.listPendingStatement = this.db.prepare(
      "SELECT * FROM annotations WHERE status IN ('pending', 'acknowledged') ORDER BY updated_at DESC LIMIT ?",
    );
    this.db.prepare('DELETE FROM events WHERE seq <= ?').run(this.cursor() - this.eventLimit);
  }

  close() {
    this.db.close();
  }

  decode(row) {
    if (!row) {
      return null;
    }
    return {
      ...JSON.parse(row.content),
      id: row.id,
      sessionId: row.session_id,
      revision: row.revision,
      screenshotId: row.screenshot_id,
      status: row.status,
      thread: JSON.parse(row.thread),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  get(id) {
    return this.decode(this.getAnnotationStatement.get(id));
  }

  authorizeSession(sessionId, digest, claim = false) {
    const row = this.db.prepare('SELECT digest FROM device_keys WHERE session_id=?').get(sessionId);
    if (row) {
      return row.digest === digest;
    }
    // Bind on first write, or first access for sessions created before device keys.
    if (claim || this.db.prepare('SELECT 1 FROM sessions WHERE id=?').get(sessionId)) {
      this.db
        .prepare('INSERT OR IGNORE INTO device_keys(session_id,digest) VALUES(?,?)')
        .run(sessionId, digest);
      return (
        this.db.prepare('SELECT digest FROM device_keys WHERE session_id=?').get(sessionId)
          .digest === digest
      );
    }
    return true;
  }

  listSessions() {
    return this.db
      .prepare('SELECT * FROM sessions ORDER BY created_at DESC')
      .all()
      .map((row) => ({
        id: row.id,
        projectId: row.project_id,
        deviceName: row.device_name,
        createdAt: row.created_at,
      }));
  }

  getSession(id) {
    const row = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id);
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      projectId: row.project_id,
      deviceName: row.device_name,
      createdAt: row.created_at,
      annotations: this.db
        .prepare('SELECT * FROM annotations WHERE session_id = ? ORDER BY created_at')
        .all(id)
        .map((item) => this.decode(item)),
    };
  }

  pending(sessionId, limit = 100) {
    const rows = sessionId
      ? this.db
          .prepare(
            "SELECT * FROM annotations WHERE session_id = ? AND status IN ('pending', 'acknowledged') ORDER BY updated_at DESC LIMIT ?",
          )
          .all(sessionId, limit)
      : this.listPendingStatement.all(limit);
    return rows.map((row) => this.decode(row));
  }

  // Read the current revision under the same write lock as the event and thread update.
  #transaction(operation) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  upsert(input, screenshotId = null) {
    return this.#transaction(() => {
      const existing = this.get(input.id);
      if (existing && existing.sessionId !== input.sessionId) {
        throw Object.assign(new Error('Session mismatch'), {
          status: 409,
        });
      }
      if (existing && input.revision <= existing.revision) {
        return existing;
      }
      const now = new Date().toISOString();
      const content = JSON.stringify({
        component: input.component,
        feedback: input.feedback,
        screen: input.screen ?? null,
        screenshot: input.removeScreenshot
          ? null
          : (input.screenshot ?? existing?.screenshot ?? null),
      });
      this.db
        .prepare(
          'INSERT OR IGNORE INTO sessions(id,project_id,device_name,created_at) VALUES(?,?,?,?)',
        )
        .run(input.sessionId, input.projectId, input.deviceName ?? 'Mobile device', now);
      this.db
        .prepare(
          `INSERT INTO annotations(id,session_id,revision,content,screenshot_id,status,thread,created_at,updated_at)
        VALUES(?,?,?,?,?,'pending','[]',?,?)
        ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, content=excluded.content,
          screenshot_id=excluded.screenshot_id, status='pending', updated_at=excluded.updated_at`,
        )
        .run(
          input.id,
          input.sessionId,
          input.revision,
          content,
          input.removeScreenshot ? null : (screenshotId ?? existing?.screenshotId ?? null),
          existing?.createdAt ?? now,
          now,
        );
      this.event(
        input.id,
        input.sessionId,
        existing ? 'annotation.updated' : 'annotation.added',
        now,
      );
      return this.get(input.id);
    });
  }

  event(id, sessionId, kind, now = new Date().toISOString()) {
    const result = this.db
      .prepare('INSERT INTO events(annotation_id,session_id,kind,created_at) VALUES(?,?,?,?)')
      .run(id, sessionId, kind, now);
    const seq = Number(result.lastInsertRowid);
    if (seq % this.pruneInterval === 0) {
      this.db.prepare('DELETE FROM events WHERE seq <= ?').run(seq - this.eventLimit);
    }
  }

  updateStatus(id, status, revision, summary) {
    return this.#transaction(() => {
      if (!['acknowledged', 'resolved', 'dismissed'].includes(status)) {
        throw Object.assign(new Error('Invalid status update'), {
          status: 400,
        });
      }
      const current = this.get(id);
      if (current && current.revision !== revision) {
        throw Object.assign(
          new Error('Revision changed. Read the latest annotation before updating status.'),
          {
            status: 409,
          },
        );
      }
      // A retried tool call must not append another summary or publish a second event.
      if (!current || current.status === status) {
        return current;
      }
      if (current.status === 'resolved' || current.status === 'dismissed') {
        throw Object.assign(
          new Error(
            `This revision is already ${current.status}. Only a newer revision can reopen it.`,
          ),
          {
            status: 409,
          },
        );
      }
      const now = new Date().toISOString();
      const thread = summary
        ? [
            ...current.thread,
            {
              author: 'agent',
              message: summary,
              createdAt: now,
            },
          ]
        : current.thread;
      this.db
        .prepare('UPDATE annotations SET status=?, thread=?, updated_at=? WHERE id=?')
        .run(status, JSON.stringify(thread), now, id);
      this.event(id, current.sessionId, `annotation.${status}`, now);
      return this.get(id);
    });
  }

  reply(id, message) {
    return this.#transaction(() => {
      const current = this.get(id);
      if (!current) {
        return null;
      }
      const now = new Date().toISOString();
      const thread = [
        ...current.thread,
        {
          author: 'agent',
          message,
          createdAt: now,
        },
      ];
      this.db
        .prepare('UPDATE annotations SET thread=?, updated_at=? WHERE id=?')
        .run(JSON.stringify(thread), now, id);
      this.event(id, current.sessionId, 'annotation.reply', now);
      return this.get(id);
    });
  }

  delete(id) {
    return this.#transaction(() => {
      const current = this.get(id);
      if (!current) {
        return false;
      }
      const now = new Date().toISOString();
      this.db.prepare('DELETE FROM annotations WHERE id=?').run(id);
      this.event(id, current.sessionId, 'annotation.deleted', now);
      return true;
    });
  }

  changes(after, sessionId) {
    const first = this.db.prepare('SELECT MIN(seq) AS seq FROM events').get().seq;
    if (first !== null && after < Number(first) - 1) {
      return {
        cursor: this.cursor(),
        events: [],
        reset: true,
      };
    }
    const latest = this.cursor();
    if (after > latest) {
      return {
        cursor: latest,
        events: [],
        reset: true,
      };
    }
    const query = 'SELECT seq,annotation_id,kind,created_at FROM events WHERE seq > ?';
    const order = ' ORDER BY seq LIMIT 100';
    const rows = sessionId
      ? this.db.prepare(`${query} AND session_id = ?${order}`).all(after, sessionId)
      : this.db.prepare(query + order).all(after);
    const events = rows.map((row) => ({
      sequence: row.seq,
      kind: row.kind,
      annotationId: row.annotation_id,
      createdAt: row.created_at,
      annotation: row.kind === 'annotation.deleted' ? null : this.get(row.annotation_id),
    }));
    return {
      cursor: rows.length === 100 ? rows.at(-1).seq : latest,
      events,
    };
  }

  cursor() {
    return Number(this.db.prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM events').get().seq);
  }

  snapshot(sessionId) {
    const annotations = this.db
      .prepare('SELECT * FROM annotations WHERE session_id = ? ORDER BY created_at')
      .all(sessionId)
      .map((row) => this.decode(row));
    return { cursor: this.cursor(), annotations };
  }

  referencedScreenshotIds() {
    return new Set(
      this.db
        .prepare('SELECT DISTINCT screenshot_id FROM annotations WHERE screenshot_id IS NOT NULL')
        .all()
        .map((row) => row.screenshot_id),
    );
  }

  hasScreenshotReference(id) {
    return Boolean(
      this.db.prepare('SELECT 1 FROM annotations WHERE screenshot_id = ? LIMIT 1').get(id),
    );
  }
}
