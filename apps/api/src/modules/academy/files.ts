import { mkdir, open, rm, statfs } from 'node:fs/promises';
import path from 'node:path';
import type { ObjectId } from 'mongodb';
import { env } from '@/config/env';

const root = () => path.resolve(env.ACADEMY_FILES_DIR);

/** Course files live on the server's disk, one file per upload, named by its id. */
export const academyFiles = {
  pathOf(id: ObjectId) {
    return path.join(root(), id.toHexString());
  },

  /** Writes one piece of an upload at its place in the file. */
  async writeAt(id: ObjectId, offset: number, data: Buffer) {
    await mkdir(root(), { recursive: true });
    const file = await open(this.pathOf(id), offset === 0 ? 'w' : 'r+', 0o640);
    try {
      let written = 0;
      while (written < data.length) {
        const { bytesWritten } = await file.write(
          data,
          written,
          data.length - written,
          offset + written,
        );
        written += bytesWritten;
      }
    } finally {
      await file.close();
    }
  },

  async remove(ids: ObjectId[]) {
    await Promise.all(ids.map((id) => rm(this.pathOf(id), { force: true })));
  },

  async freeBytes() {
    await mkdir(root(), { recursive: true });
    const stats = await statfs(root());
    return stats.bavail * stats.bsize;
  },
};
