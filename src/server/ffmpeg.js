import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { storage } from './storage.js';

export const HLS_RENDITIONS = [
  {
    quality: '240p',
    width: 426,
    height: 240,
    videoBitrate: '400k',
    maxRate: '428k',
    bufSize: '600k',
    audioBitrate: '64k',
    bitrateKbps: 464,
  },
  {
    quality: '360p',
    width: 640,
    height: 360,
    videoBitrate: '800k',
    maxRate: '856k',
    bufSize: '1200k',
    audioBitrate: '96k',
    bitrateKbps: 896,
  },
  {
    quality: '480p',
    width: 854,
    height: 480,
    videoBitrate: '1400k',
    maxRate: '1498k',
    bufSize: '2100k',
    audioBitrate: '128k',
    bitrateKbps: 1528,
  },
  {
    quality: '720p',
    width: 1280,
    height: 720,
    videoBitrate: '2800k',
    maxRate: '2996k',
    bufSize: '4200k',
    audioBitrate: '128k',
    bitrateKbps: 2928,
  },
  {
    quality: '1080p',
    width: 1920,
    height: 1080,
    videoBitrate: '5000k',
    maxRate: '5350k',
    bufSize: '7500k',
    audioBitrate: '192k',
    bitrateKbps: 5192,
  },
];

const jobs = new Map();
const jobQueue = [];
let workerRunning = false;

export function getTranscodeJob(jobId) {
  return jobs.get(jobId);
}

function runCommand(bin, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { shell: false });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${bin} exited with code ${code}: ${stderr.slice(-500)}`));
      }
    });
  });
}

export async function probeVideoMeta(inputPath) {
  const { stdout } = await runCommand('ffprobe', [
    '-v',
    'quiet',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    inputPath,
  ]);
  const parsed = JSON.parse(stdout);
  const rawDuration = Number.parseFloat(parsed.format?.duration ?? '0');
  const durationSeconds = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.round(rawDuration) : 0;
  const hasAudio = Array.isArray(parsed.streams) && parsed.streams.some((s) => s.codec_type === 'audio');
  return { durationSeconds, hasAudio };
}

export async function transcodeToHls(inputPath, videoId) {
  const outputDir = storage.resolveSafe('hls', videoId);
  fs.mkdirSync(outputDir, { recursive: true });

  const { durationSeconds, hasAudio } = await probeVideoMeta(inputPath);
  const renditions = [];
  const masterLines = ['#EXTM3U', '#EXT-X-VERSION:3'];

  for (const spec of HLS_RENDITIONS) {
    const qualityDir = path.join(outputDir, spec.quality);
    fs.mkdirSync(qualityDir, { recursive: true });

    const playlistFile = path.join(qualityDir, 'playlist.m3u8');
    const segmentPattern = path.join(qualityDir, 'seg_%03d.ts');

    const args = [
      '-y',
      '-i',
      inputPath,
      '-vf',
      `scale=${spec.width}:${spec.height}:force_original_aspect_ratio=decrease,pad=${spec.width}:${spec.height}:(ow-iw)/2:(oh-ih)/2`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-profile:v',
      'main',
      '-crf',
      '22',
      '-g',
      '48',
      '-keyint_min',
      '48',
      '-sc_threshold',
      '0',
      '-b:v',
      spec.videoBitrate,
      '-maxrate',
      spec.maxRate,
      '-bufsize',
      spec.bufSize,
    ];

    if (hasAudio) {
      args.push('-c:a', 'aac', '-b:a', spec.audioBitrate, '-ac', '2', '-ar', '48000');
    } else {
      args.push('-an');
    }

    args.push(
      '-f',
      'hls',
      '-hls_time',
      '4',
      '-hls_playlist_type',
      'vod',
      '-hls_segment_filename',
      segmentPattern,
      playlistFile,
    );

    await runCommand('ffmpeg', args);

    const playlistUrl = storage.getPublicUrl('hls', `${videoId}/${spec.quality}/playlist.m3u8`);
    renditions.push({
      quality: spec.quality,
      playlistUrl,
      bitrateKbps: spec.bitrateKbps,
      width: spec.width,
      height: spec.height,
    });

    masterLines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${spec.bitrateKbps * 1000},RESOLUTION=${spec.width}x${spec.height},NAME="${spec.quality}"`,
      `${spec.quality}/playlist.m3u8`,
    );
  }

  const masterPath = path.join(outputDir, 'master.m3u8');
  fs.writeFileSync(masterPath, masterLines.join('\n') + '\n', 'utf8');

  return {
    hlsMasterUrl: storage.getPublicUrl('hls', `${videoId}/master.m3u8`),
    durationSeconds,
    renditions,
  };
}

async function processQueue() {
  if (workerRunning) return;
  workerRunning = true;

  while (jobQueue.length > 0) {
    const next = jobQueue.shift();
    if (!next) continue;
    const job = jobs.get(next.jobId);
    if (!job) continue;

    job.status = 'PROCESSING';
    try {
      const result = await transcodeToHls(next.inputPath, next.videoId);
      job.status = 'READY';
      job.hlsMasterUrl = result.hlsMasterUrl;
      job.durationSeconds = result.durationSeconds;
      job.renditions = result.renditions;
    } catch (error) {
      console.error(`FFmpeg transcode failed for ${next.videoId}:`, error);
      job.status = 'FAILED';
      job.error = error instanceof Error ? error.message : 'FFmpeg transcode failed';
    }
  }

  workerRunning = false;
}

export function enqueueTranscodeJob(jobId, videoId, ownerUid, inputPath) {
  const job = {
    jobId,
    videoId,
    ownerUid,
    status: 'QUEUED',
    hlsMasterUrl: '',
    durationSeconds: 0,
    renditions: [],
  };
  jobs.set(jobId, job);
  jobQueue.push({ jobId, inputPath, videoId });
  void processQueue();
  return job;
}

export async function ensureDemoHlsStream(demoId, options) {
  const masterPath = storage.resolveSafe('hls', demoId, 'master.m3u8');
  if (fs.existsSync(masterPath)) {
    return;
  }

  const tempMp4 = storage.resolveSafe('uploads', `${demoId}_source.mp4`);
  const duration = options.durationSec ?? 12;

  await runCommand('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `testsrc2=size=1280x720:rate=24:duration=${duration}`,
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=${options.toneHz}:sample_rate=48000:duration=${duration}`,
    '-vf',
    `eq=saturation=0.55:contrast=1.08,colorbalance=rs=0.06:gs=0.02:bs=-0.04,drawbox=x=0:y=0:w=iw:h=48:color=${options.hueColor}@0.45:t=fill`,
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '96k',
    '-shortest',
    tempMp4,
  ]);

  await transcodeToHls(tempMp4, demoId);
  if (fs.existsSync(tempMp4)) {
    fs.unlinkSync(tempMp4);
  }
}
