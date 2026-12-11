import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  OperationType,
  auth,
  authFetch,
  db,
  handleFirestoreError,
} from './firebase.js';
import { sortVideosByMode } from './ranking.js';

let cachedSeedCatalog = null;

export async function fetchSeedCatalog() {
  if (cachedSeedCatalog) return cachedSeedCatalog;
  const res = await fetch('/api/seed/catalog');
  if (!res.ok) {
    throw new Error('Failed to load catalog defaults.');
  }
  cachedSeedCatalog = await res.json();
  return cachedSeedCatalog;
}

export async function fetchEngagementStatsMap() {
  try {
    await auth.authStateReady();
    const user = auth.currentUser;
    const headers = {};
    if (user) {
      const token = await user.getIdToken();
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch('/api/engagement', { headers });
    if (!res.ok) return {};
    const data = await res.json();
    return data.statsByVideoId || {};
  } catch {
    return {};
  }
}

function mergeVideoEngagement(video, stats) {
  if (!video) return video;
  const s = stats || {};
  return {
    ...video,
    viewCount: Math.max(Number(video.viewCount) || 0, Number(s.views) || 0),
    likeCount: Math.max(Number(video.likeCount) || 0, Number(s.likes) || 0),
    watchPartyCount: Math.max(Number(video.watchPartyCount) || 0, Number(s.watchParties) || 0),
    likedByMe: Boolean(s.likedByMe),
  };
}

export function sanitizeId(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export async function syncUserAccount(params) {
  const path = `users/${params.uid}`;
  const ref = doc(db, 'users', params.uid);
  const isBootstrapAdmin =
    params.emailVerified && params.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        ...data,
        role: isBootstrapAdmin ? 'ADMIN' : data.role,
      };
    }

    if (!params.emailVerified) {
      return {
        uid: params.uid,
        email: params.email,
        fullName: params.fullName,
        role: 'VIEWER',
      };
    }

    const newProfile = {
      uid: params.uid,
      email: params.email.slice(0, 200),
      fullName: (params.fullName || params.email.split('@')[0] || 'Viewer').slice(0, 120),
      role: isBootstrapAdmin ? 'ADMIN' : 'VIEWER',
      createdAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCreatorById(creatorId) {
  const safeId = sanitizeId(creatorId);
  if (!safeId) return null;

  try {
    const snap = await getDoc(doc(db, 'creators', safeId));
    if (snap.exists()) {
      return { id: snap.id, ...snap.data() };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `creators/${safeId}`);
  }

  const seed = await fetchSeedCatalog();
  return seed.creators.find((c) => c.id === safeId) ?? null;
}

export async function fetchAllCreators() {
  const map = new Map();
  const seed = await fetchSeedCatalog();
  for (const c of seed.creators) {
    map.set(c.id, c);
  }

  try {
    const q = query(collection(db, 'creators'), limit(50));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      map.set(d.id, { id: d.id, ...d.data() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'creators');
  }

  return Array.from(map.values());
}

export async function registerCreatorProfile(params) {
  const safeUid = sanitizeId(params.uid);
  const creatorRef = doc(db, 'creators', safeUid);
  const userRef = doc(db, 'users', safeUid);

  const creatorDoc = {
    userId: safeUid,
    displayName: params.displayName.trim().slice(0, 80),
    bio: params.bio.trim().slice(0, 600),
    avatarUrl: params.avatarUrl.trim().slice(0, 500) || '/media/avatars/default',
    region: params.region.trim().slice(0, 80),
    createdAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(creatorRef, creatorDoc);

    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      const current = userSnap.data();
      if (current.role === 'VIEWER') {
        batch.update(userRef, { role: 'CREATOR' });
      }
    }

    await batch.commit();
    return { id: safeUid, ...creatorDoc };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `creators/${safeUid}`);
  }
}

export async function fetchCategories() {
  const map = new Map();
  const seed = await fetchSeedCatalog();
  for (const cat of seed.categories) {
    map.set(cat.id, cat);
  }

  try {
    const snap = await getDocs(query(collection(db, 'categories'), limit(50)));
    for (const d of snap.docs) {
      map.set(d.id, { id: d.id, ...d.data() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }

  return Array.from(map.values());
}

export async function fetchApprovedVideos(filters) {
  const map = new Map();
  const [seed, statsMap] = await Promise.all([
    fetchSeedCatalog(),
    fetchEngagementStatsMap(),
  ]);
  for (const v of seed.videos) {
    map.set(v.id, v);
  }

  try {
    const q = query(
      collection(db, 'videos'),
      where('status', '==', 'APPROVED'),
      limit(60),
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      map.set(d.id, { id: d.id, ...d.data() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'videos');
  }

  let list = Array.from(map.values()).map((v) => mergeVideoEngagement(v, statsMap[v.id]));

  if (filters?.category && filters.category !== 'all') {
    list = list.filter((v) => v.categoryId === filters.category);
  }
  if (filters?.language && filters.language !== 'all') {
    list = list.filter((v) => v.language === filters.language);
  }
  if (filters?.q && filters.q.trim()) {
    const term = filters.q.trim().toLowerCase();
    list = list.filter(
      (v) =>
        v.title.toLowerCase().includes(term) ||
        v.description.toLowerCase().includes(term) ||
        v.creatorName.toLowerCase().includes(term) ||
        v.categoryName.toLowerCase().includes(term),
    );
  }

  return sortVideosByMode(list, filters?.sort || 'trending');
}

export async function fetchCreatorVideos(creatorId, includeOwnUnapproved) {
  const safeCreatorId = sanitizeId(creatorId);
  const map = new Map();
  const seed = await fetchSeedCatalog();

  for (const v of seed.videos) {
    if (v.creatorId === safeCreatorId) {
      map.set(v.id, v);
    }
  }

  try {
    const q = includeOwnUnapproved
      ? query(collection(db, 'videos'), where('creatorId', '==', safeCreatorId), limit(50))
      : query(
          collection(db, 'videos'),
          where('creatorId', '==', safeCreatorId),
          where('status', '==', 'APPROVED'),
          limit(50),
        );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      map.set(d.id, { id: d.id, ...d.data() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'videos');
  }

  return Array.from(map.values());
}

export async function fetchVideoById(videoId) {
  const safeId = sanitizeId(videoId);
  if (!safeId) return { video: null, files: [] };

  let video = null;
  const files = [];

  await auth.authStateReady();
  const currentUser = auth.currentUser;

  const statsPromise = (async () => {
    try {
      const headers = {};
      if (currentUser) {
        headers.Authorization = `Bearer ${await currentUser.getIdToken()}`;
      }
      const res = await fetch(`/api/engagement/${encodeURIComponent(safeId)}`, { headers });
      return res.ok ? await res.json() : {};
    } catch {
      return {};
    }
  })();

  try {
    const snap = await getDoc(doc(db, 'videos', safeId));
    if (snap.exists()) {
      video = { id: snap.id, ...snap.data() };
      const filesSnap = await getDocs(query(collection(db, 'videos', safeId, 'files'), limit(10)));
      for (const f of filesSnap.docs) {
        files.push({ id: f.id, ...f.data() });
      }
      const stats = await statsPromise;
      let likedByUser = Boolean(stats.likedByMe);
      if (currentUser) {
        try {
          const likeSnap = await getDoc(doc(db, 'videos', safeId, 'likes', currentUser.uid));
          if (likeSnap.exists()) likedByUser = true;
        } catch {
          // Ignore if unapproved or no permission
        }
      }
      return {
        video: mergeVideoEngagement(video, { ...stats, likedByMe: likedByUser }),
        files,
      };
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (!msg.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.GET, `videos/${safeId}`);
    }
    throw error;
  }

  const [seed, stats] = await Promise.all([fetchSeedCatalog(), statsPromise]);
  const seedVideo = seed.videos.find((v) => v.id === safeId) ?? null;
  if (seedVideo) {
    const defaultQualities = [
      { q: '240p', w: 426, h: 240, bps: 464 },
      { q: '360p', w: 640, h: 360, bps: 896 },
      { q: '480p', w: 854, h: 480, bps: 1528 },
      { q: '720p', w: 1280, h: 720, bps: 2928 },
      { q: '1080p', w: 1920, h: 1080, bps: 5192 },
    ];
    for (const item of defaultQualities) {
      files.push({
        id: item.q,
        videoId: seedVideo.id,
        quality: item.q,
        playlistUrl: `/media/hls/${seedVideo.id}/${item.q}/playlist.m3u8`,
        bitrateKbps: item.bps,
        width: item.w,
        height: item.h,
      });
    }
  }

  return { video: mergeVideoEngagement(seedVideo, stats), files };
}

export async function recordVideoViewHit(videoId) {
  const safeId = sanitizeId(videoId);
  if (!safeId) return null;

  let viewerKey = sessionStorage.getItem('tagline_viewer_key');
  if (!viewerKey) {
    viewerKey = `v_${Math.random().toString(36).slice(2, 12)}`;
    sessionStorage.setItem('tagline_viewer_key', viewerKey);
  }

  try {
    const res = await fetch('/api/engagement/view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoId: safeId, viewerKey }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function toggleVideoLikeAction(videoId) {
  const safeId = sanitizeId(videoId);
  if (!safeId) throw new Error('Invalid video ID');

  const res = await authFetch('/api/engagement/like', {
    method: 'POST',
    body: JSON.stringify({ videoId: safeId }),
  });
  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload.error || 'Could not update like.');
  }

  // Also persist atomically in Firestore if the video document exists in Firestore
  const user = auth.currentUser;
  if (user && user.emailVerified) {
    try {
      const videoRef = doc(db, 'videos', safeId);
      const videoSnap = await getDoc(videoRef);
      if (videoSnap.exists() && videoSnap.data().status === 'APPROVED') {
        const likeRef = doc(db, 'videos', safeId, 'likes', user.uid);
        const likeSnap = await getDoc(likeRef);
        const currentCount = Number(videoSnap.data().likeCount) || 0;
        const batch = writeBatch(db);

        if (payload.liked && !likeSnap.exists()) {
          batch.set(likeRef, {
            userId: user.uid,
            videoId: safeId,
            createdAt: serverTimestamp(),
          });
          batch.update(videoRef, {
            likeCount: currentCount + 1,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } else if (!payload.liked && likeSnap.exists()) {
          batch.delete(likeRef);
          batch.update(videoRef, {
            likeCount: Math.max(0, currentCount - 1),
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        }
      }
    } catch (err) {
      console.warn('Firestore like sync skipped:', err);
    }
  }

  return payload;
}

export async function createPendingVideoRecord(params) {
  const safeId = sanitizeId(params.videoId);
  const path = `videos/${safeId}`;
  try {
    await setDoc(doc(db, 'videos', safeId), {
      creatorId: params.creatorId,
      creatorName: params.creatorName.slice(0, 80),
      categoryId: params.categoryId,
      categoryName: params.categoryName.slice(0, 60),
      title: params.title.trim().slice(0, 140),
      description: params.description.trim().slice(0, 2000),
      language: params.language,
      thumbnailUrl: params.thumbnailUrl.slice(0, 500),
      rawVideoPath: params.rawVideoPath.slice(0, 500),
      hlsMasterUrl: '',
      durationSeconds: 0,
      status: 'PENDING',
      processingStatus: 'QUEUED',
      viewCount: 0,
      likeCount: 0,
      watchPartyCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVideoTranscodeResult(params) {
  const safeId = sanitizeId(params.videoId);
  const videoRef = doc(db, 'videos', safeId);

  try {
    const payload = {
      processingStatus: params.processingStatus,
      hlsMasterUrl: params.hlsMasterUrl.slice(0, 500),
      durationSeconds: Math.max(0, Math.round(params.durationSeconds)),
      updatedAt: serverTimestamp(),
    };
    if (params.processingError) {
      payload.processingError = params.processingError.slice(0, 500);
    }

    await updateDoc(videoRef, payload);

    if (params.processingStatus === 'READY' && params.renditions && params.renditions.length > 0) {
      const batch = writeBatch(db);
      for (const r of params.renditions) {
        const fileRef = doc(db, 'videos', safeId, 'files', r.quality);
        batch.set(fileRef, {
          videoId: safeId,
          quality: r.quality,
          playlistUrl: r.playlistUrl.slice(0, 500),
          bitrateKbps: r.bitrateKbps,
          width: r.width,
          height: r.height,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `videos/${safeId}`);
  }
}

export async function fetchAdminVideos(status) {
  try {
    const q = query(
      collection(db, 'videos'),
      where('status', '==', status),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'videos');
  }
}

export async function fetchAdminActions() {
  try {
    const q = query(collection(db, 'admin_actions'), orderBy('createdAt', 'desc'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_actions');
  }
}

export async function moderateVideoDecision(params) {
  const safeVideoId = sanitizeId(params.video.id);
  const actionId = `act_${safeVideoId}_${Date.now()}`;
  const videoRef = doc(db, 'videos', safeVideoId);
  const actionRef = doc(db, 'admin_actions', actionId);

  try {
    const batch = writeBatch(db);
    const videoUpdate = {
      status: params.decision,
      updatedAt: serverTimestamp(),
    };
    if (params.decision === 'REJECTED' && params.reason?.trim()) {
      videoUpdate.rejectionReason = params.reason.trim().slice(0, 500);
    }
    batch.update(videoRef, videoUpdate);

    const actionPayload = {
      videoId: safeVideoId,
      videoTitle: params.video.title.slice(0, 140),
      adminUserId: params.adminUserId,
      action: params.decision,
      createdAt: serverTimestamp(),
    };
    if (params.reason?.trim()) {
      actionPayload.reason = params.reason.trim().slice(0, 500);
    }
    batch.set(actionRef, actionPayload);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `videos/${safeVideoId}`);
  }
}

export async function seedCatalogToFirestoreOnce() {
  const metaRef = doc(db, 'meta', 'seed');
  try {
    const metaSnap = await getDoc(metaRef);
    if (metaSnap.exists()) {
      return { seeded: false };
    }

    const seed = await fetchSeedCatalog();
    const batch = writeBatch(db);

    for (const cat of seed.categories) {
      batch.set(doc(db, 'categories', cat.id), {
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
      });
    }

    for (const creator of seed.creators) {
      batch.set(doc(db, 'creators', creator.id), {
        userId: creator.userId,
        displayName: creator.displayName,
        bio: creator.bio,
        avatarUrl: creator.avatarUrl || '/media/avatars/default',
        region: creator.region,
        createdAt: serverTimestamp(),
      });
    }

    for (const video of seed.videos) {
      batch.set(doc(db, 'videos', video.id), {
        creatorId: video.creatorId,
        creatorName: video.creatorName,
        categoryId: video.categoryId,
        categoryName: video.categoryName,
        title: video.title,
        description: video.description,
        language: video.language,
        thumbnailUrl: video.thumbnailUrl,
        rawVideoPath: video.rawVideoPath,
        hlsMasterUrl: video.hlsMasterUrl,
        durationSeconds: video.durationSeconds,
        status: 'APPROVED',
        processingStatus: 'READY',
        viewCount: 0,
        likeCount: 0,
        watchPartyCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(metaRef, {
      seededAt: serverTimestamp(),
      version: 1,
    });

    await batch.commit();
    return { seeded: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/seed');
  }
}
