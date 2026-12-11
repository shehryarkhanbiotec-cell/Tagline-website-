import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import { optionalFirebaseAuth, requireFirebaseAuth } from './src/server/authMiddleware.js';
import {
  getAllEngagementStats,
  getVideoEngagementStats,
  recordVideoView,
  toggleVideoLike,
} from './src/server/engagement.js';
import { enqueueTranscodeJob, ensureDemoHlsStream, getTranscodeJob } from './src/server/ffmpeg.js';
import { SEED_CATEGORIES, SEED_CREATORS, SEED_VIDEOS } from './src/server/seedCatalog.js';
import { storage } from './src/server/storage.js';
import {
  attachWatchPartyWebSocket,
  createWatchPartyRoom,
  getWatchPartyRoomSummary,
} from './src/server/watchParty.js';

dotenv.config();

storage.ensureDirectories();

const PORT = 3000;
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_MIME = new Set(['video/mp4', 'video/quicktime', 'video/webm']);
const MAX_VIDEO_SIZE_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB max video upload

const uploadTempDir = storage.resolveSafe('uploads');
const uploadMulter = multer({
  dest: uploadTempDir,
  limits: {
    fileSize: MAX_VIDEO_SIZE_BYTES,
  },
});

const uploadBodySchema = z.object({
  videoId: z
    .string()
    .min(3)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/),
});

function extForMime(mime) {
  switch (mime) {
    case 'image/jpeg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'video/mp4':
      return '.mp4';
    case 'video/quicktime':
      return '.mov';
    case 'video/webm':
      return '.webm';
    default:
      return '';
  }
}

function removeFileIfExists(filePath) {
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

// Health & Demo Seed Catalog
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/seed/catalog', (_req, res) => {
  res.json({
    categories: SEED_CATEGORIES,
    creators: SEED_CREATORS,
    videos: SEED_VIDEOS,
  });
});

// Watch Together Rooms
app.post('/api/watch-party/rooms', (req, res) => {
  const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId : '';
  const hostName = typeof req.body?.hostName === 'string' ? req.body.hostName : 'Host';
  try {
    const room = createWatchPartyRoom({ videoId, hostName });
    res.status(201).json(room);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to create room.' });
  }
});

app.get('/api/watch-party/rooms/:roomId', (req, res) => {
  const summary = getWatchPartyRoomSummary(req.params.roomId);
  if (!summary) {
    res.status(404).json({ error: 'Watch party room not found or expired.' });
    return;
  }
  res.json(summary);
});

// Video Engagement & Ranking Metrics
app.get('/api/engagement', optionalFirebaseAuth, (req, res) => {
  const uid = req.authUser?.uid ?? null;
  res.json({ statsByVideoId: getAllEngagementStats(uid) });
});

app.get('/api/engagement/:videoId', optionalFirebaseAuth, (req, res) => {
  const uid = req.authUser?.uid ?? null;
  res.json(getVideoEngagementStats(req.params.videoId, uid));
});

app.post('/api/engagement/view', (req, res) => {
  const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId : '';
  const viewerKey =
    typeof req.body?.viewerKey === 'string' && req.body.viewerKey.trim()
      ? req.body.viewerKey.trim()
      : req.ip || 'anon';
  try {
    const result = recordVideoView(videoId, viewerKey);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to record view.' });
  }
});

app.post('/api/engagement/like', requireFirebaseAuth, (req, res) => {
  const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId : '';
  try {
    const result = toggleVideoLike(videoId, req.authUser.uid);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to update like.' });
  }
});

// Creator Avatar Upload
app.post(
  '/api/media/avatar',
  requireFirebaseAuth,
  uploadMulter.single('avatar'),
  (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Avatar image file is required.' });
      return;
    }

    if (!ALLOWED_IMAGE_MIME.has(file.mimetype) || file.size > 5 * 1024 * 1024) {
      removeFileIfExists(file.path);
      res.status(400).json({ error: 'Avatar must be a JPEG, PNG, or WebP image under 5 MB.' });
      return;
    }

    try {
      const uid = req.authUser.uid.replace(/[^a-zA-Z0-9_-]/g, '');
      const ext = extForMime(file.mimetype);
      const filename = `${uid}_${Date.now()}${ext}`;
      const targetPath = storage.resolveSafe('avatars', filename);
      fs.renameSync(file.path, targetPath);

      res.status(201).json({
        avatarUrl: storage.getPublicUrl('avatars', filename),
      });
    } catch (error) {
      removeFileIfExists(file.path);
      console.error('Avatar upload error:', error);
      res.status(500).json({ error: 'Failed to store avatar image.' });
    }
  },
);

// Video + Thumbnail Upload & Background FFmpeg HLS Queue
app.post(
  '/api/media/upload',
  requireFirebaseAuth,
  uploadMulter.fields([
    { name: 'video', maxCount: 1 },
    { name: 'thumbnail', maxCount: 1 },
  ]),
  (req, res) => {
    const files = req.files;
    const videoFile = files?.video?.[0];
    const thumbFile = files?.thumbnail?.[0];

    const cleanup = () => {
      removeFileIfExists(videoFile?.path);
      removeFileIfExists(thumbFile?.path);
    };

    const parsed = uploadBodySchema.safeParse(req.body);
    if (!parsed.success) {
      cleanup();
      res.status(400).json({ error: 'Invalid videoId parameter.' });
      return;
    }

    if (!videoFile || !thumbFile) {
      cleanup();
      res.status(400).json({ error: 'Both a video file and a thumbnail image are required.' });
      return;
    }

    if (!ALLOWED_VIDEO_MIME.has(videoFile.mimetype) || videoFile.size > MAX_VIDEO_SIZE_BYTES) {
      cleanup();
      res.status(400).json({ error: 'Video must be MP4, MOV, or WebM up to 5 GB.' });
      return;
    }

    if (!ALLOWED_IMAGE_MIME.has(thumbFile.mimetype) || thumbFile.size > 8 * 1024 * 1024) {
      cleanup();
      res.status(400).json({ error: 'Thumbnail must be JPEG, PNG, or WebP under 8 MB.' });
      return;
    }

    try {
      const { videoId } = parsed.data;
      const videoExt = extForMime(videoFile.mimetype) || '.mp4';
      const thumbExt = extForMime(thumbFile.mimetype) || '.jpg';

      const videoFilename = `${videoId}${videoExt}`;
      const thumbFilename = `${videoId}${thumbExt}`;

      const finalVideoPath = storage.resolveSafe('uploads', videoFilename);
      const finalThumbPath = storage.resolveSafe('thumbnails', thumbFilename);

      fs.renameSync(videoFile.path, finalVideoPath);
      fs.renameSync(thumbFile.path, finalThumbPath);

      const jobId = crypto.randomUUID();
      enqueueTranscodeJob(jobId, videoId, req.authUser.uid, finalVideoPath);

      res.status(202).json({
        jobId,
        videoId,
        rawVideoPath: `uploads/${videoFilename}`,
        thumbnailUrl: storage.getPublicUrl('thumbnails', thumbFilename),
        processingStatus: 'QUEUED',
      });
    } catch (error) {
      cleanup();
      console.error('Upload processing error:', error);
      res.status(500).json({ error: 'Failed to store uploaded media.' });
    }
  },
);

// Poll FFmpeg Transcoding Job
app.get('/api/media/jobs/:jobId', requireFirebaseAuth, (req, res) => {
  const jobId = req.params.jobId;
  const job = getTranscodeJob(jobId);
  if (!job) {
    res.status(404).json({ error: 'Transcode job not found.' });
    return;
  }
  if (job.ownerUid !== req.authUser.uid) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  res.json({
    jobId: job.jobId,
    videoId: job.videoId,
    status: job.status,
    hlsMasterUrl: job.hlsMasterUrl,
    durationSeconds: job.durationSeconds,
    renditions: job.renditions,
    error: job.error,
  });
});

// Safe Media Serving (HLS playlists/segments, Thumbnails, Avatars)
function serveSafeMedia(kind) {
  return (req, res) => {
    const rawRelative = req.params[0] ?? '';
    const segments = rawRelative.split('/').filter(Boolean);
    if (segments.length === 0) {
      res.status(404).end();
      return;
    }

    let resolvedPath;
    try {
      resolvedPath = storage.resolveSafe(kind, ...segments);
    } catch {
      res.status(403).json({ error: 'Invalid media path' });
      return;
    }

    if (!fs.existsSync(resolvedPath) || fs.statSync(resolvedPath).isDirectory()) {
      res.status(404).end();
      return;
    }

    if (resolvedPath.endsWith('.m3u8')) {
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'public, max-age=60');
    } else if (resolvedPath.endsWith('.ts')) {
      res.setHeader('Content-Type', 'video/MP2T');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }

    res.sendFile(resolvedPath);
  };
}

app.get('/media/hls/*', serveSafeMedia('hls'));
app.get('/media/thumbnails/*', serveSafeMedia('thumbnails'));
app.get('/media/avatars/*', serveSafeMedia('avatars'));

// Global Error Handler (handles multer & validation errors cleanly)
app.use((err, _req, res, _next) => {
  console.error('Express error:', err);
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: `Upload error: ${err.message}` });
    return;
  }
  res.status(500).json({ error: 'Internal server error' });
});

async function generateSeedDemoStreams() {
  const demos = [
    { id: 'demo-kaghan-mist', hueColor: '#E5A93C', toneHz: 220 },
    { id: 'demo-sirin-looms', hueColor: '#C47D3B', toneHz: 261.63 },
    { id: 'demo-indus-echoes', hueColor: '#7A9B76', toneHz: 293.66 },
    { id: 'demo-mansehra-rain', hueColor: '#8B9EB7', toneHz: 329.63 },
  ];

  for (const demo of demos) {
    try {
      await ensureDemoHlsStream(demo.id, {
        hueColor: demo.hueColor,
        toneHz: demo.toneHz,
        durationSec: 12,
      });
    } catch (error) {
      console.error(`Failed to generate demo HLS stream for ${demo.id}:`, error);
    }
  }
}

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const noWsCode = result.code.replace(
          /await wsTransport\.connect\(handlers\);/g,
          'return;',
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(noWsCode);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tagline server running on http://0.0.0.0:${PORT}`);
    void generateSeedDemoStreams();
  });
  httpServer.requestTimeout = 0;
  httpServer.timeout = 0;
  attachWatchPartyWebSocket(httpServer);
}

void startServer();
