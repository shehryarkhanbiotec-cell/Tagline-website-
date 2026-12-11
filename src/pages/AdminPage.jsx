import { Check, Database, Eye, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { FilmPoster } from '../components/MediaFrame.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  fetchAdminActions,
  fetchAdminVideos,
  moderateVideoDecision,
  seedCatalogToFirestoreOnce,
} from '../lib/catalogService.js';

export function AdminPage({ onNavigate }) {
  const { authReady, firebaseUser, isAdmin } = useAuth();
  const [statusTab, setStatusTab] = useState('PENDING');
  const [videos, setVideos] = useState([]);
  const [actions, setActions] = useState([]);
  const [reasons, setReasons] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [seedNotice, setSeedNotice] = useState(null);
  const [error, setError] = useState(null);

  const loadQueue = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [list, log] = await Promise.all([
        fetchAdminVideos(statusTab),
        fetchAdminActions(),
      ]);
      setVideos(list);
      setActions(log);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load moderation queue.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, statusTab]);

  useEffect(() => {
    if (authReady && isAdmin) {
      void loadQueue();
    }
  }, [authReady, isAdmin, loadQueue]);

  if (!authReady) {
    return (
      <main className="max-w-6xl mx-auto px-6 py-16 text-sm text-[#9F9EA8]">
        Verifying permissions...
      </main>
    );
  }

  if (!firebaseUser || !isAdmin) {
    return (
      <main className="max-w-xl mx-auto px-6 py-16 text-center">
        <div className="bg-[#101014] border border-white/10 rounded-2xl p-8">
          <h1 className="text-2xl font-semibold mb-3">Admin access required</h1>
          <p className="text-sm text-[#9F9EA8] mb-6">
            Only authorized Tagline moderators can approve or reject submitted films.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold cursor-pointer"
          >
            Return to Browse
          </button>
        </div>
      </main>
    );
  }

  const handleDecision = async (video, decision) => {
    setBusyId(video.id);
    setError(null);
    try {
      await moderateVideoDecision({
        video,
        adminUserId: firebaseUser.uid,
        decision,
        reason: reasons[video.id],
      });
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedDatabase = async () => {
    setError(null);
    try {
      const res = await seedCatalogToFirestoreOnce();
      setSeedNotice(
        res.seeded
          ? 'Demo categories, creators, and films synced to Firestore.'
          : 'Demo catalog was already seeded in Firestore.',
      );
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to seed database.');
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-6 py-12 pb-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 mb-8 border-b border-white/8">
        <div>
          <h1 className="text-3xl font-semibold text-[#F5F4F0] mb-2">Content Moderation</h1>
          <p className="text-sm text-[#9F9EA8]">
            Review submitted films, inspect HLS conversion readiness, and publish approved works.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSeedDatabase()}
          className="px-4 py-2.5 rounded-lg bg-[#17171C] border border-white/10 text-xs font-medium text-[#F5F4F0] hover:border-[#E5A93C]/50 inline-flex items-center gap-2 whitespace-nowrap w-fit cursor-pointer"
        >
          <Database className="w-4 h-4 text-[#E5A93C]" aria-hidden="true" />
          Sync Demo Catalog to Database
        </button>
      </div>

      {seedNotice && (
        <div className="mb-6 p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-xs text-emerald-200">
          {seedNotice}
        </div>
      )}

      {error && (
        <div className="mb-6 p-4 rounded-xl bg-red-950/40 border border-red-500/30 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-2 mb-8">
        {['PENDING', 'APPROVED', 'REJECTED'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusTab(st)}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              statusTab === st
                ? 'bg-[#E5A93C] text-[#08080A] font-semibold'
                : 'bg-[#101014] border border-white/8 text-[#A1A1AA] hover:text-[#F5F4F0]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div key={n} className="h-36 rounded-2xl bg-[#101014] animate-pulse" />
          ))}
        </div>
      ) : videos.length === 0 ? (
        <div className="p-12 rounded-2xl bg-[#101014] border border-white/8 text-center text-sm text-[#9F9EA8]">
          No {statusTab.toLowerCase()} videos in the queue.
        </div>
      ) : (
        <div className="space-y-5 mb-14">
          {videos.map((v) => (
            <article
              key={v.id}
              className="p-5 rounded-2xl bg-[#101014] border border-white/8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center"
            >
              <div className="md:col-span-3 aspect-video rounded-xl overflow-hidden border border-white/8">
                <FilmPoster src={v.thumbnailUrl} title={v.title} className="w-full h-full" />
              </div>

              <div className="md:col-span-5 space-y-2">
                <div className="text-xs text-[#9F9EA8] flex flex-wrap items-center gap-2">
                  <span>{v.language}</span>
                  <span aria-hidden="true">·</span>
                  <span>{v.categoryName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">HLS: {v.processingStatus}</span>
                </div>

                <h2 className="text-lg font-semibold text-[#F5F4F0]">{v.title}</h2>
                <p className="text-xs text-[#A1A1AA] line-clamp-2">{v.description}</p>
                <p className="text-xs text-[#E5A93C]">Submitted by {v.creatorName}</p>
              </div>

              <div className="md:col-span-4 space-y-3">
                {statusTab === 'PENDING' && (
                  <input
                    type="text"
                    value={reasons[v.id] ?? ''}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [v.id]: e.target.value }))}
                    placeholder="Optional note or rejection reason..."
                    className="w-full px-3 py-2 rounded-lg bg-[#08080A] border border-white/10 text-xs text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
                  />
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/watch/${v.id}`)}
                    className="px-3.5 py-2 rounded-lg bg-[#17171C] border border-white/10 text-xs text-[#F5F4F0] hover:border-white/25 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    Preview
                  </button>

                  {statusTab !== 'APPROVED' && (
                    <button
                      type="button"
                      disabled={busyId === v.id}
                      onClick={() => void handleDecision(v, 'APPROVED')}
                      className="px-3.5 py-2 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold hover:bg-[#F2BC57] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Approve
                    </button>
                  )}

                  {statusTab !== 'REJECTED' && (
                    <button
                      type="button"
                      disabled={busyId === v.id}
                      onClick={() => void handleDecision(v, 'REJECTED')}
                      className="px-3.5 py-2 rounded-lg bg-red-950/60 border border-red-500/40 text-xs font-medium text-red-200 hover:bg-red-900/60 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      Reject
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {actions.length > 0 && (
        <section className="pt-8 border-t border-white/8">
          <h2 className="text-lg font-semibold text-[#F5F4F0] mb-4">Recent Moderation Log</h2>
          <div className="bg-[#101014] border border-white/8 rounded-2xl divide-y divide-white/8">
            {actions.map((act) => (
              <div
                key={act.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-medium text-[#F5F4F0]">{act.videoTitle}</span>
                  {act.reason && <span className="text-[#9F9EA8] ml-2">({act.reason})</span>}
                </div>
                <span
                  className={`font-mono ${
                    act.action === 'APPROVED' ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {act.action}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
