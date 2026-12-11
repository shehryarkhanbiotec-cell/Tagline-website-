import Hls from 'hls.js';
import { Maximize, Pause, Play, Settings2, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function HlsVideoPlayer({
  src,
  poster,
  title,
  syncState = null,
  canControl = true,
  onPlaybackChange = null,
}) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const isRemoteUpdateRef = useRef(false);
  const remoteResetTimerRef = useRef(null);
  const seekEmitTimerRef = useRef(null);
  const latestSyncRef = useRef(syncState);
  latestSyncRef.current = syncState;

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [levels, setLevels] = useState([]);
  const [selectedLevel, setSelectedLevel] = useState(-1);
  const [activeAutoHeight, setActiveAutoHeight] = useState(null);
  const [playerError, setPlayerError] = useState(null);
  const [needsInteractionSync, setNeedsInteractionSync] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    setPlayerError(null);
    setLevels([]);
    setSelectedLevel(-1);
    setActiveAutoHeight(null);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        startLevel: -1,
      });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        const discovered = data.levels
          .map((lvl, idx) => ({
            index: idx,
            height: lvl.height || 0,
            bitrateKbps: Math.round((lvl.bitrate || 0) / 1000),
            label: lvl.height ? `${lvl.height}p` : `Stream ${idx + 1}`,
          }))
          .sort((a, b) => b.height - a.height);
        setLevels(discovered);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
        const lvl = hls.levels[data.level];
        if (lvl?.height) {
          setActiveAutoHeight(lvl.height);
        }
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            setPlayerError('Stream is preparing or temporarily unreachable. Retry in a moment.');
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            setPlayerError('Unable to play this HLS stream.');
          }
        }
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      return;
    }

    setPlayerError('Your browser does not support HLS playback.');
  }, [src]);

  // Apply remote Watch Together state without triggering a sync echo loop
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !syncState) return;

    isRemoteUpdateRef.current = true;
    if (remoteResetTimerRef.current) {
      clearTimeout(remoteResetTimerRef.current);
    }

    if (
      Number.isFinite(syncState.currentTime) &&
      Math.abs(video.currentTime - syncState.currentTime) > 1.2
    ) {
      video.currentTime = syncState.currentTime;
      setCurrentTime(syncState.currentTime);
    }

    if (syncState.isPlaying) {
      if (video.paused) {
        video
          .play()
          .then(() => {
            setNeedsInteractionSync(false);
          })
          .catch(() => {
            setNeedsInteractionSync(true);
          });
      }
    } else if (!video.paused) {
      video.pause();
      setNeedsInteractionSync(false);
    }

    remoteResetTimerRef.current = setTimeout(() => {
      isRemoteUpdateRef.current = false;
    }, 250);
  }, [syncState?.seq]);

  useEffect(() => {
    return () => {
      if (remoteResetTimerRef.current) clearTimeout(remoteResetTimerRef.current);
      if (seekEmitTimerRef.current) clearTimeout(seekEmitTimerRef.current);
    };
  }, []);

  const handleQualityChange = (levelIndex) => {
    setSelectedLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const togglePlay = async () => {
    const video = videoRef.current;
    if (!video || !canControl) return;

    if (video.paused) {
      try {
        await video.play();
        if (!isRemoteUpdateRef.current) {
          onPlaybackChange?.({ isPlaying: true, currentTime: video.currentTime });
        }
      } catch {
        setPlayerError('Playback blocked by browser. Click play again.');
      }
    } else {
      video.pause();
      if (!isRemoteUpdateRef.current) {
        onPlaybackChange?.({ isPlaying: false, currentTime: video.currentTime });
      }
    }
  };

  const handleJoinSyncedPlayback = async () => {
    const video = videoRef.current;
    if (!video) return;
    const target = latestSyncRef.current;
    isRemoteUpdateRef.current = true;
    if (target && Number.isFinite(target.currentTime)) {
      video.currentTime = target.currentTime;
      setCurrentTime(target.currentTime);
    }
    try {
      await video.play();
      setNeedsInteractionSync(false);
    } catch {
      video.muted = true;
      setIsMuted(true);
      await video.play().catch(() => {});
      setNeedsInteractionSync(false);
    } finally {
      setTimeout(() => {
        isRemoteUpdateRef.current = false;
      }, 200);
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const handleSeek = (nextTime) => {
    const video = videoRef.current;
    if (!video || !canControl) return;
    video.currentTime = nextTime;
    setCurrentTime(nextTime);

    if (onPlaybackChange && !isRemoteUpdateRef.current) {
      if (seekEmitTimerRef.current) {
        clearTimeout(seekEmitTimerRef.current);
      }
      seekEmitTimerRef.current = setTimeout(() => {
        onPlaybackChange({ isPlaying: !video.paused, currentTime: nextTime });
      }, 180);
    }
  };

  const handleFullscreen = async () => {
    const container = containerRef.current;
    if (!container) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (container.requestFullscreen) {
      await container.requestFullscreen();
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full aspect-video bg-[#050507] rounded-xl overflow-hidden border border-white/10 group"
    >
      <video
        ref={videoRef}
        poster={poster}
        playsInline
        preload="metadata"
        onClick={() => void togglePlay()}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const target = e.currentTarget;
          setDuration(target.duration);
          const remote = latestSyncRef.current;
          if (remote && Number.isFinite(remote.currentTime) && remote.currentTime > 0.5) {
            isRemoteUpdateRef.current = true;
            target.currentTime = remote.currentTime;
            setCurrentTime(remote.currentTime);
            setTimeout(() => {
              isRemoteUpdateRef.current = false;
            }, 200);
          }
        }}
        className={`w-full h-full object-contain ${canControl ? 'cursor-pointer' : 'cursor-default'}`}
        aria-label={title}
      />

      {playerError && (
        <div className="absolute inset-0 bg-[#08080A]/85 flex flex-col items-center justify-center p-6 text-center">
          <p className="text-sm text-[#F5F4F0] max-w-md mb-4">{playerError}</p>
          <button
            type="button"
            onClick={() => {
              setPlayerError(null);
              hlsRef.current?.loadSource(src);
            }}
            className="px-4 py-2 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold hover:bg-[#F2BC57] cursor-pointer"
          >
            Reload Stream
          </button>
        </div>
      )}

      {needsInteractionSync && !playerError && (
        <div className="absolute inset-0 bg-[#08080A]/75 flex flex-col items-center justify-center p-6 text-center">
          <p className="text-sm text-[#F5F4F0] mb-4">
            The host started the film. Click below to sync playback with sound.
          </p>
          <button
            type="button"
            onClick={() => void handleJoinSyncedPlayback()}
            className="px-5 py-3 rounded-xl bg-[#E5A93C] text-[#08080A] text-sm font-semibold hover:bg-[#F2BC57] inline-flex items-center gap-2 shadow-xl cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            Sync &amp; Play
          </button>
        </div>
      )}

      {!isPlaying && !playerError && !needsInteractionSync && canControl && (
        <button
          type="button"
          onClick={() => void togglePlay()}
          aria-label="Play video"
          className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-[#E5A93C] text-[#08080A] flex items-center justify-center shadow-2xl hover:bg-[#F2BC57] transition-transform hover:scale-105 cursor-pointer"
        >
          <Play className="w-7 h-7 fill-current ml-0.5" aria-hidden="true" />
        </button>
      )}

      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent pt-10 pb-3 px-4">
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={currentTime}
          disabled={!canControl}
          onChange={(e) => handleSeek(Number(e.target.value))}
          aria-label="Seek video timeline"
          className={`w-full h-1.5 mb-3 accent-[#E5A93C] bg-white/20 rounded-lg ${
            canControl ? 'cursor-pointer' : 'cursor-not-allowed opacity-65'
          }`}
        />

        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={!canControl}
              onClick={() => void togglePlay()}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className={`p-2 rounded-lg text-[#F5F4F0] transition-colors ${
                canControl ? 'hover:bg-white/10 cursor-pointer' : 'opacity-45 cursor-not-allowed'
              }`}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className="p-2 rounded-lg text-[#F5F4F0] hover:bg-white/10 transition-colors cursor-pointer"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <span className="text-xs text-[#F5F4F0]/90 font-mono tabular-nums whitespace-nowrap">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 bg-[#121216]/90 border border-white/15 rounded-lg px-2.5 py-1.5">
              <Settings2 className="w-3.5 h-3.5 text-[#E5A93C] shrink-0" aria-hidden="true" />
              <label htmlFor="hls-quality-select" className="sr-only">
                Video quality
              </label>
              <select
                id="hls-quality-select"
                value={selectedLevel}
                onChange={(e) => handleQualityChange(Number(e.target.value))}
                className="bg-transparent text-xs font-mono text-[#F5F4F0] focus:outline-none cursor-pointer"
              >
                <option value={-1} className="bg-[#121216] text-[#F5F4F0]">
                  {activeAutoHeight ? `Auto (${activeAutoHeight}p)` : 'Auto'}
                </option>
                {levels.map((lvl) => (
                  <option
                    key={lvl.index}
                    value={lvl.index}
                    className="bg-[#121216] text-[#F5F4F0]"
                  >
                    {lvl.label} ({lvl.bitrateKbps} kbps)
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void handleFullscreen()}
              aria-label="Toggle fullscreen"
              className="p-2 rounded-lg text-[#F5F4F0] hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Maximize className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
