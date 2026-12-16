// Worker ids for Tasks sessions. Each Tasks gets a random UUID from POST /admin/workers;
// next_job refuses any other id, so a sub-agent or a typo cannot pose as a worker.
// The list is kept in a small JSON file so a restart of the bridge keeps old Tasks working.
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';

export interface WorkerRecord {
  id: string;
  created_at: string;
}

export class WorkerRegistry {
  readonly file: string | null;
  readonly ids = new Map<string, { created_at: string }>();

  constructor(file: string | null = null) {
    this.file = file;
    if (file) {
      try {
        for (const w of (JSON.parse(readFileSync(file, 'utf8')) as { workers?: WorkerRecord[] }).workers ?? []) this.ids.set(w.id, { created_at: w.created_at });
      } catch {
        /* no file yet */
      }
    }
  }

  add(): string {
    const id = randomUUID();
    this.ids.set(id, { created_at: new Date().toISOString() });
    this.#save();
    return id;
  }

  has(id: string): boolean {
    return this.ids.has(id);
  }

  remove(id: string): boolean {
    const ok = this.ids.delete(id);
    if (ok) this.#save();
    return ok;
  }

  list(): WorkerRecord[] {
    return [...this.ids].map(([id, v]) => ({ id, ...v }));
  }

  #save(): void {
    if (!this.file) return;
    mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    writeFileSync(tmp, JSON.stringify({ workers: this.list() }, null, 2));
    renameSync(tmp, this.file);
  }
}
