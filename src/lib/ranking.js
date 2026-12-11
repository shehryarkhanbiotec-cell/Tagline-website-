export function getVideoTimestampMs(video) {
  if (!video) return Date.now();
  if (video.createdAt && typeof video.createdAt.toMillis === 'function') {
    return video.createdAt.toMillis();
  }
  if (video.createdAt && typeof video.createdAt.seconds === 'number') {
    return video.createdAt.seconds * 1000;
  }
  if (typeof video.publishedAt === 'string') {
    const parsed = Date.parse(video.publishedAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

export function getGlobalLikeRate(videos) {
  let totalLikes = 0;
  let totalViews = 0;
  for (const v of videos) {
    totalLikes += Math.max(0, Number(v.likeCount) || 0);
    totalViews += Math.max(0, Number(v.viewCount) || 0);
  }
  if (totalViews === 0) return 0.2;
  return totalLikes / (totalViews + 10);
}

export function computeVideoRanking(video, globalAvgLikeRate = 0.2) {
  const views = Math.max(0, Number(video.viewCount) || 0);
  const likes = Math.max(0, Number(video.likeCount) || 0);
  const watchParties = Math.max(0, Number(video.watchPartyCount) || 0);

  const rawEngagement = views + likes * 5 + watchParties * 10;

  // 1. Time-Decay Trending Algorithm:
  //    (Views + Likes*5 + WatchParties*10) / (DaysOld + 2)^1.5
  const ageDays = Math.max(0, (Date.now() - getVideoTimestampMs(video)) / (1000 * 60 * 60 * 24));
  const trendingScore = rawEngagement / Math.pow(ageDays + 2, 1.5);

  // 2. Bayesian Weighted Score:
  //    Shrinks low-sample videos toward platform average before weighting engagement
  const priorWeight = 10;
  const bayesianRate = (likes + priorWeight * globalAvgLikeRate) / (views + priorWeight);
  const bayesianScore = rawEngagement * (0.5 + bayesianRate);

  return {
    views,
    likes,
    watchParties,
    rawEngagement,
    trendingScore,
    bayesianScore,
  };
}

export function sortVideosByMode(videos, sortMode = 'trending') {
  const globalRate = getGlobalLikeRate(videos);

  const enriched = videos.map((v) => ({
    video: v,
    metrics: computeVideoRanking(v, globalRate),
    createdMs: getVideoTimestampMs(v),
  }));

  enriched.sort((a, b) => {
    if (sortMode === 'newest') {
      return b.createdMs - a.createdMs;
    }
    if (sortMode === 'most_viewed') {
      if (b.metrics.views !== a.metrics.views) {
        return b.metrics.views - a.metrics.views;
      }
      if (b.metrics.likes !== a.metrics.likes) {
        return b.metrics.likes - a.metrics.likes;
      }
      return b.createdMs - a.createdMs;
    }
    if (sortMode === 'top_rated') {
      if (b.metrics.bayesianScore !== a.metrics.bayesianScore) {
        return b.metrics.bayesianScore - a.metrics.bayesianScore;
      }
      if (b.metrics.likes !== a.metrics.likes) {
        return b.metrics.likes - a.metrics.likes;
      }
      return b.createdMs - a.createdMs;
    }

    // Default: 'trending' (Time-Decay)
    if (b.metrics.trendingScore !== a.metrics.trendingScore) {
      return b.metrics.trendingScore - a.metrics.trendingScore;
    }
    if (b.metrics.rawEngagement !== a.metrics.rawEngagement) {
      return b.metrics.rawEngagement - a.metrics.rawEngagement;
    }
    return b.createdMs - a.createdMs;
  });

  return enriched.map((item) => item.video);
}

export function getCreatorTier(score) {
  if (score >= 250) return 'Featured Director';
  if (score >= 80) return 'Rising Filmmaker';
  return 'Independent Creator';
}

export function rankCreators(creators, approvedVideos) {
  const globalRate = getGlobalLikeRate(approvedVideos);
  const statsByCreator = new Map();

  for (const video of approvedVideos) {
    if (video.status && video.status !== 'APPROVED') continue;
    const cid = video.creatorId;
    if (!cid) continue;

    if (!statsByCreator.has(cid)) {
      statsByCreator.set(cid, {
        approvedFilmCount: 0,
        totalViews: 0,
        totalLikes: 0,
        totalWatchParties: 0,
        videoScoreSum: 0,
      });
    }

    const bucket = statsByCreator.get(cid);
    const metrics = computeVideoRanking(video, globalRate);
    bucket.approvedFilmCount += 1;
    bucket.totalViews += metrics.views;
    bucket.totalLikes += metrics.likes;
    bucket.totalWatchParties += metrics.watchParties;
    bucket.videoScoreSum += metrics.bayesianScore;
  }

  const ranked = creators.map((creator) => {
    const s = statsByCreator.get(creator.id) || {
      approvedFilmCount: 0,
      totalViews: 0,
      totalLikes: 0,
      totalWatchParties: 0,
      videoScoreSum: 0,
    };
    const score = Math.round(s.videoScoreSum + s.approvedFilmCount * 20);
    return {
      ...creator,
      approvedFilmCount: s.approvedFilmCount,
      totalViews: s.totalViews,
      totalLikes: s.totalLikes,
      totalWatchParties: s.totalWatchParties,
      score,
      tier: getCreatorTier(score),
    };
  });

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.totalViews !== a.totalViews) return b.totalViews - a.totalViews;
    return b.approvedFilmCount - a.approvedFilmCount;
  });

  return ranked.map((creator, idx) => ({
    ...creator,
    rank: idx + 1,
  }));
}
