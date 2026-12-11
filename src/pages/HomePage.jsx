import { ArrowUpRight, Eye, Heart, Play, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FilmPoster } from '../components/MediaFrame.jsx';
import { fetchAllCreators, fetchApprovedVideos, fetchCategories } from '../lib/catalogService.js';
import { REGIONAL_LANGUAGES } from '../lib/constants.js';

function formatDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function HomePage({ onNavigate }) {
  const [categories, setCategories] = useState([]);
  const [videos, setVideos] = useState([]);
  const [creatorCount, setCreatorCount] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedLanguage, setSelectedLanguage] = useState('all');
  const [sortBy, setSortBy] = useState('trending');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const [cats, creators] = await Promise.all([fetchCategories(), fetchAllCreators()]);
        if (active) {
          setCategories(cats);
          setCreatorCount(creators.length);
        }
      } catch (err) {
        console.error(err);
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const list = await fetchApprovedVideos({
          category: selectedCategory,
          language: selectedLanguage,
          q: searchTerm,
          sort: sortBy,
        });
        if (active) {
          setVideos(list);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load catalog.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [selectedCategory, selectedLanguage, searchTerm, sortBy]);

  const featuredFilm = videos[0] ?? null;

  return (
    <main className="max-w-7xl mx-auto px-6 pb-20">
      {featuredFilm && (
        <section className="pt-10 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-between bg-[#101014] border border-white/8 rounded-2xl p-8">
              <div>
                <p className="text-xs font-medium text-[#E5A93C] tracking-wide mb-4">
                  Featured Premiere · {featuredFilm.language} · {featuredFilm.categoryName}
                </p>
                <h1
                  className="text-3xl md:text-4xl font-semibold text-[#F5F4F0] leading-tight mb-4"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  {featuredFilm.title}
                </h1>
                <p className="text-sm md:text-base text-[#A1A1AA] leading-relaxed mb-6">
                  {featuredFilm.description}
                </p>
                <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-[#9F9EA8] mb-6">
                  <span className="inline-flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-[#E5A93C]" aria-hidden="true" />
                    {featuredFilm.viewCount || 0} views
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Heart className="w-3.5 h-3.5 text-[#E5A93C]" aria-hidden="true" />
                    {featuredFilm.likeCount || 0} likes
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-4 border-t border-white/8">
                <button
                  type="button"
                  onClick={() => onNavigate(`/watch/${featuredFilm.id}`)}
                  className="px-5 py-3 rounded-lg bg-[#E5A93C] text-[#08080A] text-sm font-semibold hover:bg-[#F2BC57] transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  Watch Film
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(`/creator/${featuredFilm.creatorId}`)}
                  className="text-sm font-medium text-[#F5F4F0] hover:text-[#E5A93C] transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  {featuredFilm.creatorName}
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              onClick={() => onNavigate(`/watch/${featuredFilm.id}`)}
              className="lg:col-span-7 relative rounded-2xl overflow-hidden border border-white/8 cursor-pointer group min-h-[280px]"
            >
              <FilmPoster
                src={featuredFilm.thumbnailUrl}
                title={featuredFilm.title}
                subtitle={featuredFilm.creatorName}
                className="w-full h-full lg:h-full transition-transform duration-300 group-hover:scale-[1.02]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute bottom-5 left-6 right-6 flex items-center justify-between text-xs text-[#F5F4F0]/90 font-mono tabular-nums">
                <span>Mansehra &amp; Hazara Showcase</span>
                <span>{formatDuration(featuredFilm.durationSeconds)} · HLS 1080p</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mt-8 py-6 border-y border-white/8">
            <div>
              <div className="text-2xl font-semibold text-[#F5F4F0] tabular-nums font-mono">
                {videos.length}
              </div>
              <div className="text-xs text-[#9F9EA8] mt-1">Approved Films</div>
            </div>
            <div>
              <div className="text-2xl font-semibold text-[#F5F4F0] tabular-nums font-mono">
                {creatorCount}
              </div>
              <div className="text-xs text-[#9F9EA8] mt-1">Independent Creators</div>
            </div>
            <div>
              <div className="text-2xl font-semibold text-[#F5F4F0] tabular-nums font-mono">
                {categories.length}
              </div>
              <div className="text-xs text-[#9F9EA8] mt-1">Regional Categories</div>
            </div>
            <div>
              <div className="text-2xl font-semibold text-[#E5A93C] tabular-nums font-mono">
                240p–1080p
              </div>
              <div className="text-xs text-[#9F9EA8] mt-1">Adaptive HLS Streams</div>
            </div>
          </div>
        </section>
      )}

      <section className="pt-4 pb-8 space-y-5">
        <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-xl">
            <Search
              className="w-4 h-4 text-[#9F9EA8] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search titles, dialects, or filmmakers..."
              aria-label="Search films"
              className="w-full pl-11 pr-10 py-3 rounded-xl bg-[#101014] border border-white/10 text-sm text-[#F5F4F0] placeholder:text-[#71717A] focus:outline-none focus:border-[#E5A93C]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9F9EA8] hover:text-[#F5F4F0] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2.5">
              <label htmlFor="language-filter" className="text-xs text-[#9F9EA8] whitespace-nowrap">
                Language
              </label>
              <select
                id="language-filter"
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-[#101014] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C] cursor-pointer"
              >
                <option value="all">All Languages</option>
                {REGIONAL_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2.5">
              <label htmlFor="sort-filter" className="text-xs text-[#9F9EA8] whitespace-nowrap">
                Rank by
              </label>
              <select
                id="sort-filter"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-[#101014] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C] cursor-pointer"
              >
                <option value="trending">Trending (Time-Decay)</option>
                <option value="top_rated">Top Rated (Bayesian)</option>
                <option value="most_viewed">Most Viewed</option>
                <option value="newest">Newest</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-[#E5A93C] text-[#08080A] font-semibold'
                : 'bg-[#101014] border border-white/8 text-[#A1A1AA] hover:text-[#F5F4F0]'
            }`}
          >
            All Films
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-[#E5A93C] text-[#08080A] font-semibold'
                  : 'bg-[#101014] border border-white/8 text-[#A1A1AA] hover:text-[#F5F4F0]'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="p-5 rounded-xl bg-red-950/40 border border-red-500/30 text-sm text-red-200 mb-6">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {[1, 2, 3].map((n) => (
            <div key={n} className="space-y-3 animate-pulse">
              <div className="aspect-video rounded-xl bg-[#17171C]" />
              <div className="h-4 w-2/3 bg-[#17171C] rounded" />
              <div className="h-3 w-1/2 bg-[#17171C] rounded" />
            </div>
          ))}
        </div>
      ) : videos.length === 0 ? (
        <div className="py-16 px-6 rounded-2xl bg-[#101014] border border-white/8 text-center">
          <h2 className="text-xl font-semibold text-[#F5F4F0] mb-2">No films match your filter</h2>
          <p className="text-sm text-[#9F9EA8] max-w-md mx-auto mb-6">
            Try clearing your search query or switching back to all regional languages and
            categories.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('all');
              setSelectedLanguage('all');
              setSearchTerm('');
              setSortBy('trending');
            }}
            className="px-4 py-2 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold hover:bg-[#F2BC57] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <section>
          <div className="flex items-baseline justify-between mb-6">
            <h2 className="text-xl font-semibold text-[#F5F4F0]">Regional Catalog</h2>
            <span className="text-xs text-[#9F9EA8] font-mono tabular-nums">
              {videos.length} {videos.length === 1 ? 'title' : 'titles'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {videos.map((video, index) => (
              <article key={video.id} className="group flex flex-col">
                <a
                  href={`/watch/${video.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(`/watch/${video.id}`);
                  }}
                  className="relative aspect-video rounded-xl overflow-hidden border border-white/8 mb-3.5 block"
                >
                  <FilmPoster
                    src={video.thumbnailUrl}
                    title={video.title}
                    subtitle={video.language}
                    className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-80" />
                  <div className="absolute top-3 left-3 text-xs font-mono tabular-nums text-[#E5A93C] bg-black/75 px-2 py-0.5 rounded">
                    #{index + 1}
                  </div>
                  <div className="absolute bottom-3 right-3 text-xs font-mono tabular-nums text-[#F5F4F0] bg-black/75 px-2 py-0.5 rounded">
                    {formatDuration(video.durationSeconds)}
                  </div>
                </a>

                <div className="text-xs text-[#9F9EA8] flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <span>{video.language}</span>
                    <span aria-hidden="true">·</span>
                    <span>{video.categoryName}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums text-[#9F9EA8]">
                    <span className="inline-flex items-center gap-1">
                      <Eye className="w-3 h-3" aria-hidden="true" />
                      {video.viewCount || 0}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Heart className="w-3 h-3" aria-hidden="true" />
                      {video.likeCount || 0}
                    </span>
                  </div>
                </div>

                <h3 className="text-lg font-semibold text-[#F5F4F0] group-hover:text-[#E5A93C] transition-colors mb-1">
                  <a
                    href={`/watch/${video.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(`/watch/${video.id}`);
                    }}
                  >
                    {video.title}
                  </a>
                </h3>

                <p className="text-xs text-[#A1A1AA] line-clamp-2 mb-2.5 leading-relaxed">
                  {video.description}
                </p>

                <button
                  type="button"
                  onClick={() => onNavigate(`/creator/${video.creatorId}`)}
                  className="text-xs font-medium text-[#E5A93C]/90 hover:text-[#E5A93C] text-left w-fit cursor-pointer"
                >
                  {video.creatorName}
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
