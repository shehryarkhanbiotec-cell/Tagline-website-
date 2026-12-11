import { ArrowLeft, ArrowUpRight, Clock, Eye, Heart, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { HlsVideoPlayer } from '../components/HlsVideoPlayer.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  fetchVideoById,
  recordVideoViewHit,
  toggleVideoLikeAction,
} from '../lib/catalogService.js';

function formatDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function WatchPage({ videoId, onNavigate }) {
  const { firebaseUser, creatorProfile } = useAuth();
  const [video, setVideo] = useState(null);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [startingParty, setStartingParty] = useState(false);
  const [liking, setLiking] = useState(false);
  const [likeNotice, setLikeNotice] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setLikeNotice(null);

    fetchVideoById(videoId)
      .then((res) => {
        if (active) {
          setVideo(res.video);
          setFiles(res.files);
          if (res.video && res.video.status === 'APPROVED') {
            recordVideoViewHit(res.video.id).then((hit) => {
              if (active && hit && typeof hit.views === 'number') {
                setVideo((prev) =>
                  prev
                    ? {
                        ...prev,
                        viewCount: Math.max(prev.viewCount || 0, hit.views),
                        likeCount: Math.max(prev.likeCount || 0, hit.likes || 0),
                        watchPartyCount: Math.max(prev.watchPartyCount || 0, hit.watchParties || 0),
                      }
                    : prev,
                );
              }
            });
          }
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error && err.message.includes('Missing or insufficient permissions')
              ? 'This film is awaiting approval or restricted to its creator and moderators.'
              : 'Unable to load this video.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [videoId]);

  const handleToggleLike = async () => {
    if (!video || liking) return;
    if (!firebaseUser) {
      onNavigate('/login');
      return;
    }
    if (!firebaseUser.emailVerified) {
      setLikeNotice('Please verify your email address before liking films.');
      return;
    }

    setLiking(true);
    setLikeNotice(null);
    try {
      const updated = await toggleVideoLikeAction(video.id);
      setVideo((prev) =>
        prev
          ? {
              ...prev,
              likeCount: updated.likes,
              likedByMe: updated.liked,
            }
          : prev,
      );
    } catch (err) {
      setLikeNotice(err instanceof Error ? err.message : 'Unable to update like.');
    } finally {
      setLiking(false);
    }
  };

  const handleStartWatchTogether = async () => {
    if (!video || startingParty) return;
    setStartingParty(true);
    try {
      const hostName =
        creatorProfile?.displayName ||
        firebaseUser?.displayName ||
        (firebaseUser?.email ? firebaseUser.email.split('@')[0] : '') ||
        sessionStorage.getItem('tagline_party_name') ||
        'Host';

      const res = await fetch('/api/watch-party/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: video.id, hostName }),
      });
      if (!res.ok) {
        throw new Error('Could not create Watch Together room.');
      }
      const room = await res.json();
      onNavigate(`/party/${room.roomId}?v=${encodeURIComponent(video.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Watch Together.');
    } finally {
      setStartingParty(false);
    }
  };

  if (loading) {
    return (
      <main className="max-w-6xl mx-auto px-6 py-12">
        <div className="aspect-video w-full rounded-xl bg-[#101014] animate-pulse" />
      </main>
    );
  }

  if (error || !video) {
    return (
      <main className="max-w-xl mx-auto px-6 py-16 text-center">
        <div className="bg-[#101014] border border-white/10 rounded-2xl p-8">
          <h1 className="text-xl font-semibold mb-3">Film unavailable</h1>
          <p className="text-sm text-[#9F9EA8] mb-6">{error || 'This title could not be found.'}</p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold cursor-pointer"
          >
            Back to Catalog
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-6xl mx-auto px-6 py-8 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-2 text-xs text-[#9F9EA8] hover:text-[#F5F4F0] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Browse
        </button>

        <div className="flex flex-wrap items-center gap-3">
          {video.status === 'APPROVED' && (
            <button
              type="button"
              disabled={liking}
              onClick={() => void handleToggleLike()}
              className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer ${
                video.likedByMe
                  ? 'bg-[#E5A93C]/15 border border-[#E5A93C] text-[#E5A93C]'
                  : 'bg-[#17171C] border border-white/15 text-[#F5F4F0] hover:border-[#E5A93C]/50'
              }`}
            >
              <Heart
                className={`w-4 h-4 ${video.likedByMe ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              {video.likedByMe ? 'Liked' : 'Like'} ({video.likeCount || 0})
            </button>
          )}

          {video.hlsMasterUrl && (
            <button
              type="button"
              disabled={startingParty}
              onClick={() => void handleStartWatchTogether()}
              className="px-4 py-2 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold hover:bg-[#F2BC57] inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <Users className="w-4 h-4" aria-hidden="true" />
              {startingParty ? 'Creating Room...' : 'Watch Together'}
            </button>
          )}
        </div>
      </div>

      {likeNotice && (
        <div className="mb-4 p-3 rounded-xl bg-amber-950/30 border border-[#E5A93C]/30 text-xs text-[#F5F4F0]">
          {likeNotice}
        </div>
      )}

      {video.hlsMasterUrl ? (
        <HlsVideoPlayer src={video.hlsMasterUrl} poster={video.thumbnailUrl} title={video.title} />
      ) : (
        <div className="aspect-video w-full rounded-xl bg-[#101014] border border-white/10 flex flex-col items-center justify-center p-6 text-center">
          <Clock className="w-8 h-8 text-[#E5A93C] mb-3" aria-hidden="true" />
          <h2 className="text-lg font-semibold mb-1">HLS Conversion In Progress</h2>
          <p className="text-xs text-[#9F9EA8]">
            Status: {video.processingStatus}. Refresh once transcoding completes.
          </p>
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#9F9EA8] mb-2">
            <span>{video.language}</span>
            <span aria-hidden="true">·</span>
            <span>{video.categoryName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatDuration(video.durationSeconds)}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#F5F4F0]">
              <Eye className="w-3.5 h-3.5 text-[#E5A93C]" aria-hidden="true" />
              {video.viewCount || 0} views
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#F5F4F0]">
              <Users className="w-3.5 h-3.5 text-[#E5A93C]" aria-hidden="true" />
              {video.watchPartyCount || 0} parties
            </span>
            {video.status !== 'APPROVED' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#E5A93C] font-medium">Preview ({video.status})</span>
              </>
            )}
          </div>

          <h1
            className="text-3xl font-semibold text-[#F5F4F0] mb-4"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            {video.title}
          </h1>

          <p className="text-sm md:text-base text-[#A1A1AA] leading-relaxed">{video.description}</p>
        </div>

        <aside className="lg:col-span-4 space-y-5">
          <div className="p-5 rounded-2xl bg-[#101014] border border-white/8">
            <p className="text-xs text-[#9F9EA8] mb-1">Filmmaker</p>
            <button
              type="button"
              onClick={() => onNavigate(`/creator/${video.creatorId}`)}
              className="text-base font-semibold text-[#F5F4F0] hover:text-[#E5A93C] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {video.creatorName}
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {files.length > 0 && (
            <div className="p-5 rounded-2xl bg-[#101014] border border-white/8">
              <p className="text-xs text-[#9F9EA8] mb-3">Available HLS Renditions</p>
              <div className="space-y-2">
                {files.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between text-xs font-mono tabular-nums py-1 border-b border-white/5 last:border-0"
                  >
                    <span className="text-[#F5F4F0]">{f.quality}</span>
                    <span className="text-[#9F9EA8]">
                      {f.width}×{f.height} · {f.bitrateKbps} kbps
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
