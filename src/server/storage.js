import fs from 'fs';
import path from 'path';

/**
 * Local disk storage helper for Phase 1.
 * Keeps uploads, thumbnails, avatars, and HLS playlists safely inside ./storage.
 */
class LocalDiskStorage {
  constructor(rootDir = path.resolve(process.cwd(), 'storage')) {
    this.baseDir = rootDir;
  }

  ensureDirectories() {
    const dirs = ['uploads', 'thumbnails', 'avatars', 'hls'];
    for (const dir of dirs) {
      const fullPath = path.join(this.baseDir, dir);
      if (!fs.existsSync(fullPath)) {
        fs.mkdirSync(fullPath, { recursive: true });
      }
    }
  }

  resolveSafe(subDir, ...segments) {
    const targetBase = path.resolve(this.baseDir, subDir);
    const resolved = path.resolve(targetBase, ...segments);
    if (resolved !== targetBase && !resolved.startsWith(targetBase + path.sep)) {
      throw new Error('Invalid storage path');
    }
    return resolved;
  }

  getPublicUrl(kind, relativePath) {
    const normalized = relativePath.replace(/^\/+/, '');
    return `/media/${kind}/${normalized}`;
  }
}

export const storage = new LocalDiskStorage();
