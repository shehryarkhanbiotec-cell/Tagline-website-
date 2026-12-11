import { Award, CheckCircle2, Clock, Eye, Heart, Upload, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CreatorAvatar, FilmPoster } from '../components/MediaFrame.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  fetchAllCreators,
  fetchApprovedVideos,
  fetchCreatorById,
  fetchCreatorVideos,
} from '../lib/catalogService.js';
import { rankCreators } from '../lib/ranking.js';

export function CreatorsDirectoryPage({ onNavigate }) {
  const { creatorProfile } = useAuth();
  const [creators, setCreators] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([fetchAllCreators(), fetchApprovedVideos({})])
      .then(([list, approvedVideos]) => {
        if (active) {
          setCreators(rankCreators(list, approvedVideos));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="max-w-7xl mx-auto px-6 py-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 pb-6 border-b border-white/8">
        <div>
          <h1 className="text-3xl font-semibold text-[#F5F4F0] mb-2">
            Independent Filmmakers &amp; Leaderboard
          </h1>
          <p className="text-sm text-[#9F9EA8] max-w-2xl">
            Ranked by Bayesian film performance across views, viewer likes, Watch Together sessions,
            and published releases.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(creatorProfile ? '/upload' : '/creator/register')}
          className="px-4 py-2.5 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold hover:bg-[#F2BC57] transition-colors whitespace-nowrap w-fit cursor-pointer"
        >
          {creatorProfile ? 'Upload New Film' : 'Join as a Creator'}
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-52 rounded-2xl bg-[#101014] animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {creators.map((creator) => (
            <button
              key={creator.id}
              type="button"
              onClick={() => onNavigate(`/creator/${creator.id}`)}
              className="text-left p-6 rounded-2xl bg-[#101014] border border-white/8 hover:border-[#E5A93C]/50 transition-colors flex flex-col justify-between gap-4 cursor-pointer"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-[#E5A93C]">
                    Rank #{creator.rank} · {creator.tier}
                  </span>
                  <span className="font-mono tabular-nums text-[#9F9EA8]">
                    Score {creator.score}
                  </span>
                </div>

                <div className="flex items-center gap-4">
                  <CreatorAvatar
                    src={creator.avatarUrl}
                    name={creator.displayName}
                    className="w-16 h-16 text-lg"
                  />
                  <div>
                    <h2 className="text-lg font-semibold text-[#F5F4F0]">{creator.displayName}</h2>
                    <p className="text-xs text-[#E5A93C] mt-0.5">{creator.region}</p>
                  </div>
                </div>
                <p className="text-sm text-[#A1A1AA] leading-relaxed line-clamp-3">{creator.bio}</p>
              </div>

              <div className="pt-3 border-t border-white/8 flex items-center justify-between text-xs font-mono tabular-nums text-[#9F9EA8]">
                <span>{creator.approvedFilmCount} films</span>
                <span className="inline-flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  {creator.totalViews}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Heart className="w-3.5 h-3.5" aria-hidden="true" />
                  {creator.totalLikes}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}

export function CreatorProfilePage({ creatorId, onNavigate }) {
  const { firebaseUser, isAdmin } = useAuth();
  const [creator, setCreator] = useState(null);
  const [rankInfo, setRankInfo] = useState(null);
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);

  const isOwnProfile = Boolean(firebaseUser && firebaseUser.uid === creatorId);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [profile, vids, allCreators, approvedVideos] = await Promise.all([
          fetchCreatorById(creatorId),
          fetchCreatorVideos(creatorId, isOwnProfile || isAdmin),
          fetchAllCreators(),
          fetchApprovedVideos({}),
        ]);
        if (active) {
          setCreator(profile);
          setVideos(vids);
          const rankedList = rankCreators(allCreators, approvedVideos);
          setRankInfo(rankedList.find((c) => c.id === creatorId) || null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [creatorId, isOwnProfile, isAdmin]);

  if (loading) {
    return (
      <main className="max-w-7xl mx-auto px-6 py-16 text-sm text-[#9F9EA8]">
        Loading filmmaker profile...
      </main>
    );
  }

  if (!creator) {
    return (
      <main className="max-w-xl mx-auto px-6 py-16 text-center">
        <h1 className="text-2xl font-semibold mb-3">Creator not found</h1>
        <button
          type="button"
          onClick={() => onNavigate('/creators')}
          className="px-4 py-2 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold cursor-pointer"
        >
          Browse Creators
        </button>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-6 py-12">
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-10 mb-10 border-b border-white/8">
        <div className="flex items-start sm:items-center gap-6">
          <CreatorAvatar
            src={creator.avatarUrl}
            name={creator.displayName}
            className="w-24 h-24 text-2xl"
          />
          <div>
            <p className="text-xs text-[#E5A93C] font-medium mb-1">{creator.region}</p>
            <h1 className="text-3xl font-semibold text-[#F5F4F0] mb-2">{creator.displayName}</h1>
            <p className="text-sm text-[#A1A1AA] max-w-2xl leading-relaxed mb-3">{creator.bio}</p>
            {rankInfo && (
              <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-[#9F9EA8]">
                <span className="inline-flex items-center gap-1.5 text-[#E5A93C]">
                  <Award className="w-3.5 h-3.5" aria-hidden="true" />
                  Rank #{rankInfo.rank} · {rankInfo.tier} (Score {rankInfo.score})
                </span>
                <span>{rankInfo.totalViews} views</span>
                <span>{rankInfo.totalLikes} likes</span>
              </div>
            )}
          </div>
        </div>

        {isOwnProfile && (
          <button
            type="button"
            onClick={() => onNavigate('/upload')}
            className="px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold hover:bg-[#F2BC57] inline-flex items-center gap-2 whitespace-nowrap w-fit cursor-pointer"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            Upload Film
          </button>
        )}
      </section>

      <section>
        <div className="flex items-baseline justify-between mb-6">
          <h2 className="text-xl font-semibold text-[#F5F4F0]">
            {isOwnProfile ? 'Your Submissions & Releases' : 'Published Films'}
          </h2>
          <span className="text-xs font-mono tabular-nums text-[#9F9EA8]">
            {videos.length} {videos.length === 1 ? 'film' : 'films'}
          </span>
        </div>

        {videos.length === 0 ? (
          <div className="p-10 rounded-2xl bg-[#101014] border border-white/8 text-center text-sm text-[#9F9EA8]">
            No films published yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {videos.map((v) => (
              <article key={v.id} className="group">
                <a
                  href={`/watch/${v.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    if (v.status === 'APPROVED' || isOwnProfile || isAdmin) {
                      onNavigate(`/watch/${v.id}`);
                    }
                  }}
                  className="block aspect-video rounded-xl overflow-hidden border border-white/8 mb-3"
                >
                  <FilmPoster
                    src={v.thumbnailUrl}
                    title={v.title}
                    subtitle={v.language}
                    className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </a>

                <div className="flex items-center gap-2 text-xs text-[#9F9EA8] mb-1">
                  <span>{v.language}</span>
                  <span aria-hidden="true">·</span>
                  <span>{v.categoryName}</span>
                  {isOwnProfile && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#F5F4F0]">
                        {v.status === 'APPROVED' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        )}
                        {v.status === 'PENDING' && (
                          <Clock className="w-3.5 h-3.5 text-[#E5A93C]" aria-hidden="true" />
                        )}
                        {v.status === 'REJECTED' && (
                          <XCircle className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
                        )}
                        {v.status}
                      </span>
                    </>
                  )}
                </div>

                <h3 className="text-lg font-semibold text-[#F5F4F0] group-hover:text-[#E5A93C] transition-colors">
                  {v.title}
                </h3>
                {v.status === 'REJECTED' && v.rejectionReason && (
                  <p className="text-xs text-red-300 mt-1">Note: {v.rejectionReason}</p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
