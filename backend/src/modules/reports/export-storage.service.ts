import { Injectable, NotFoundException } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';

/**
 * Local-disk stand-in for the object-storage design in docs/FEATURES.md
 * Phase 7. Files live under `<backend>/storage/exports` (EXPORT_STORAGE_DIR)
 * and are served back by ExportsService.download. Swap for S3/R2 later by
 * keeping this interface — nothing outside this class touches the filesystem.
 */
@Injectable()
export class ExportStorageService {
  private readonly baseDir = path.resolve(
    process.env.EXPORT_STORAGE_DIR ?? path.join(process.cwd(), 'storage', 'exports'),
  );

  constructor() {
    void fs.mkdir(this.baseDir, { recursive: true });
  }

  async save(jobId: string, buffer: Buffer): Promise<{ path: string; sizeBytes: number }> {
    const filePath = path.join(this.baseDir, `${jobId}.bin`);
    await fs.mkdir(this.baseDir, { recursive: true });
    await fs.writeFile(filePath, buffer);
    return { path: filePath, sizeBytes: buffer.length };
  }

  async read(filePath: string): Promise<Buffer> {
    this.assertInsideBaseDir(filePath);
    try {
      return await fs.readFile(filePath);
    } catch {
      throw new NotFoundException('Export file no longer exists (it may have been cleaned up by retention).');
    }
  }

  async remove(filePath: string): Promise<void> {
    if (!filePath) return;
    this.assertInsideBaseDir(filePath);
    await fs.unlink(filePath).catch(() => undefined);
  }

  private assertInsideBaseDir(filePath: string): void {
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(this.baseDir)) {
      throw new NotFoundException('Unsafe export file path.');
    }
  }
}
