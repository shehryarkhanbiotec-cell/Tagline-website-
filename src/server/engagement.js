import fs from 'fs';
import { storage } from './storage.js';

const VIEW_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes per viewer per film
const recentViewMap = new Map();

function sanitizeId(raw) {
  const clean = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (clean.length < 2 || clean.length > 128) return null;
  return clean;
}

function getStorePath() {
  storage.ensureDirectories();
  return storage.resolveSafe('engagement.json');
}

function loadStore() {
  const filePath = getStorePath();
  try {
    if (!fs.existsSync(filePath)) {
      return { videos: {} };
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.videos && typeof parsed.videos === 'object') {
      return parsed;
    }
  } catch (err) {
    console.error('Failed to read engagement store:', err);
  }
  return { videos: {} };
}

let store = loadStore();

function saveStore() {
  try {
    const filePath = getStorePath();
    fs.writeFileSync(filePath, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist engagement store:', err);
  }
}

function ensureVideoEntry(videoId) {
  if (!store.videos[videoId]) {
    store.videos[videoId] = {
      views: 0,
      watchParties: 0,
      likedBy: [],
    };
  }
  const entry = store.videos[videoId];
  if (!Array.isArray(entry.likedBy)) entry.likedBy = [];
  if (typeof entry.views !== 'number') entry.views = 0;
  if (typeof entry.watchParties !== 'number') entry.watchParties = 0;
  return entry;
}

function formatEntry(entry, currentUid) {
  return {
    views: entry.views,
    likes: entry.likedBy.length,
    watchParties: entry.watchParties,
    likedByMe: Boolean(currentUid && entry.likedBy.includes(currentUid)),
  };
}

export function getAllEngagementStats(currentUid = null) {
  const result = {};
  for (const [videoId, entry] of Object.entries(store.videos)) {
    result[videoId] = formatEntry(entry, currentUid);
  }
  return result;
}

export function getVideoEngagementStats(rawVideoId, currentUid = null) {
  const videoId = sanitizeId(rawVideoId);
  if (!videoId) return { views: 0, likes: 0, watchParties: 0, likedByMe: false };
  const entry = store.videos[videoId];
  if (!entry) return { views: 0, likes: 0, watchParties: 0, likedByMe: false };
  return formatEntry(entry, currentUid);
}

export function recordVideoView(rawVideoId, viewerKey = 'anon') {
  const videoId = sanitizeId(rawVideoId);
  if (!videoId) {
    throw new Error('Invalid videoId');
  }

  const cleanViewer = String(viewerKey || 'anon').slice(0, 128);
  const dedupeKey = `${videoId}:${cleanViewer}`;
  const now = Date.now();
  const lastSeen = recentViewMap.get(dedupeKey) || 0;

  const entry = ensureVideoEntry(videoId);
  let counted = false;

  if (now - lastSeen > VIEW_COOLDOWN_MS) {
    entry.views += 1;
    recentViewMap.set(dedupeKey, now);
    counted = true;
    saveStore();
  }

  return {
    counted,
    ...formatEntry(entry, null),
  };
}

export function recordWatchPartyStart(rawVideoId) {
  const videoId = sanitizeId(rawVideoId);
  if (!videoId) return;
  const entry = ensureVideoEntry(videoId);
  entry.watchParties += 1;
  saveStore();
}

export function toggleVideoLike(rawVideoId, uid) {
  const videoId = sanitizeId(rawVideoId);
  const safeUid = sanitizeId(uid);
  if (!videoId || !safeUid) {
    throw new Error('Invalid videoId or user');
  }

  const entry = ensureVideoEntry(videoId);
  const idx = entry.likedBy.indexOf(safeUid);
  let liked = false;

  if (idx >= 0) {
    entry.likedBy.splice(idx, 1);
    liked = false;
  } else {
    entry.likedBy.push(safeUid);
    liked = true;
  }

  saveStore();
  return {
    liked,
    ...formatEntry(entry, safeUid),
  };
}
