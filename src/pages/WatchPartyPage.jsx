import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Send,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HlsVideoPlayer } from '../components/HlsVideoPlayer.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { fetchVideoById } from '../lib/catalogService.js';

function getOrCreateClientId(firebaseUid) {
  if (firebaseUid) return firebaseUid;
  const key = 'tagline_party_client_id';
  let existing = sessionStorage.getItem(key);
  if (!existing) {
    existing = `guest_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(key, existing);
  }
  return existing;
}

function formatMessageTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function WatchPartyPage({ roomId, fallbackVideoId = '', onNavigate }) {
  const { authReady, firebaseUser, creatorProfile } = useAuth();

  const authDisplayName =
    creatorProfile?.displayName ||
    firebaseUser?.displayName ||
    (firebaseUser?.email ? firebaseUser.email.split('@')[0] : '');

  const [displayName, setDisplayName] = useState(
    () => authDisplayName || sessionStorage.getItem('tagline_party_name') || '',
  );
  const [hasJoinedName, setHasJoinedName] = useState(() =>
    Boolean(authDisplayName || sessionStorage.getItem('tagline_party_name')),
  );
  const [nameInput, setNameInput] = useState('');

  const [videoId, setVideoId] = useState(fallbackVideoId);
  const [video, setVideo] = useState(null);
  const [loadingRoom, setLoadingRoom] = useState(true);
  const [error, setError] = useState(null);

  const [hostClientId, setHostClientId] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [messages, setMessages] = useState([]);
  const [syncState, setSyncState] = useState(null);
  const [connectionState, setConnectionState] = useState('connecting');
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const seqRef = useRef(0);
  const chatEndRef = useRef(null);

  const clientId = getOrCreateClientId(firebaseUser?.uid);
  const isHost = Boolean(hostClientId && hostClientId === clientId);

  useEffect(() => {
    if (authDisplayName && !displayName) {
      setDisplayName(authDisplayName);
      setHasJoinedName(true);
    }
  }, [authDisplayName, displayName]);

  // 1. Resolve room -> videoId + film details
  useEffect(() => {
    let active = true;
    async function loadRoomAndVideo() {
      setLoadingRoom(true);
      setError(null);
      try {
        let targetVideoId = fallbackVideoId;
        const roomRes = await fetch(`/api/watch-party/rooms/${encodeURIComponent(roomId)}`);
        if (roomRes.ok) {
          const roomData = await roomRes.json();
          targetVideoId = roomData.videoId || targetVideoId;
        } else if (!targetVideoId) {
          throw new Error('This Watch Together room was not found or has expired.');
        }

        if (!targetVideoId) {
          throw new Error('Missing film for this Watch Together room.');
        }

        const filmResult = await fetchVideoById(targetVideoId);
        if (!filmResult.video) {
          throw new Error('This film could not be loaded.');
        }

        if (active) {
          setVideoId(targetVideoId);
          setVideo(filmResult.video);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load Watch Together room.');
        }
      } finally {
        if (active) setLoadingRoom(false);
      }
    }

    void loadRoomAndVideo();
    return () => {
      active = false;
    };
  }, [roomId, fallbackVideoId]);

  // 2. Connect WebSocket for live playback sync, presence, and chat
  useEffect(() => {
    if (!authReady || !hasJoinedName || !videoId || error) return;

    let stopped = false;
    let attempt = 0;

    const connect = () => {
      if (stopped) return;
      setConnectionState('connecting');

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProtocol}//${window.location.host}/ws/watch-party`);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setConnectionState('connected');
        ws.send(
          JSON.stringify({
            type: 'party:join',
            roomId,
            videoId,
            clientId,
            displayName: displayName || 'Viewer',
          }),
        );
      };

      ws.onmessage = (evt) => {
        let payload;
        try {
          payload = JSON.parse(evt.data);
        } catch {
          return;
        }

        if (payload.type === 'party:error') {
          setError(payload.error || 'Unable to join Watch Together room.');
          return;
        }

        if (payload.type === 'party:state') {
          setHostClientId(payload.hostClientId);
          setParticipants(Array.isArray(payload.participants) ? payload.participants : []);
          setMessages(Array.isArray(payload.messages) ? payload.messages : []);
          seqRef.current += 1;
          setSyncState({
            isPlaying: Boolean(payload.isPlaying),
            currentTime: Number(payload.currentTime) || 0,
            seq: seqRef.current,
          });
          return;
        }

        if (payload.type === 'party:presence') {
          setHostClientId(payload.hostClientId);
          setParticipants(Array.isArray(payload.participants) ? payload.participants : []);
          if (payload.systemMessage) {
            setMessages((prev) =>
              prev.some((m) => m.id === payload.systemMessage.id)
                ? prev
                : [...prev, payload.systemMessage],
            );
          }
          return;
        }

        if (payload.type === 'party:playback') {
          seqRef.current += 1;
          setSyncState({
            isPlaying: Boolean(payload.isPlaying),
            currentTime: Number(payload.currentTime) || 0,
            seq: seqRef.current,
          });
          return;
        }

        if (payload.type === 'party:chat' && payload.message) {
          setMessages((prev) =>
            prev.some((m) => m.id === payload.message.id) ? prev : [...prev, payload.message],
          );
        }
      };

      ws.onclose = () => {
        wsRef.current = null;
        if (stopped) return;
        setConnectionState('reconnecting');
        const delayMs = Math.min(5000, 1500 * Math.max(1, attempt + 1));
        attempt += 1;
        reconnectTimerRef.current = setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      stopped = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [authReady, hasJoinedName, videoId, roomId, clientId, displayName, error]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handlePlaybackChange = useCallback(
    ({ isPlaying, currentTime }) => {
      if (!isHost || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        return;
      }
      wsRef.current.send(
        JSON.stringify({
          type: 'party:playback',
          roomId,
          isPlaying,
          currentTime,
        }),
      );
    },
    [isHost, roomId],
  );

  const handleSendChat = (e) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;

    const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    wsRef.current.send(
      JSON.stringify({
        type: 'party:chat',
        roomId,
        id: msgId,
        text,
      }),
    );
    setChatInput('');
  };

  const handleCopyInvite = async () => {
    const shareUrl = `${window.location.origin}/party/${roomId}?v=${encodeURIComponent(videoId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handleConfirmGuestName = (e) => {
    e.preventDefault();
    const clean = nameInput.trim().slice(0, 50) || 'Guest Viewer';
    sessionStorage.setItem('tagline_party_name', clean);
    setDisplayName(clean);
    setHasJoinedName(true);
  };

  if (loadingRoom) {
    return (
      <main className="max-w-7xl mx-auto px-6 py-12">
        <div className="aspect-video w-full rounded-xl bg-[#101014] animate-pulse" />
      </main>
    );
  }

  if (error || !video) {
    return (
      <main className="max-w-xl mx-auto px-6 py-16 text-center">
        <div className="bg-[#101014] border border-white/10 rounded-2xl p-8">
          <h1 className="text-xl font-semibold mb-3">Watch Together unavailable</h1>
          <p className="text-sm text-[#9F9EA8] mb-6">
            {error || 'This Watch Together room could not be loaded.'}
          </p>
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

  if (!hasJoinedName) {
    return (
      <main className="max-w-md mx-auto px-6 py-16">
        <div className="bg-[#101014] border border-white/10 rounded-2xl p-8">
          <p className="text-xs font-mono text-[#E5A93C] mb-2">WATCH TOGETHER ROOM</p>
          <h1 className="text-2xl font-semibold text-[#F5F4F0] mb-2">{video.title}</h1>
          <p className="text-sm text-[#9F9EA8] mb-6">
            Enter a display name to join your friends in the room chat.
          </p>
          <form onSubmit={handleConfirmGuestName} className="space-y-4">
            <div>
              <label htmlFor="guest-name" className="block text-xs text-[#A1A1AA] mb-1.5">
                Your Name
              </label>
              <input
                id="guest-name"
                type="text"
                required
                minLength={2}
                maxLength={50}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g., Hamza"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#E5A93C] text-[#08080A] text-sm font-semibold hover:bg-[#F2BC57] cursor-pointer"
            >
              Join Watch Party
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-6 py-8 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-white/8">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate(`/watch/${video.id}`)}
            className="inline-flex items-center gap-1.5 text-xs text-[#9F9EA8] hover:text-[#F5F4F0] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Solo Watch
          </button>
          <span className="text-white/20" aria-hidden="true">
            |
          </span>
          <span className="text-xs font-semibold text-[#E5A93C] uppercase tracking-wider">
            Watch Together
          </span>
          <span className="text-xs font-mono text-[#9F9EA8]">{roomId}</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#101014] border border-white/10 text-xs text-[#F5F4F0]">
            <Users className="w-3.5 h-3.5 text-[#E5A93C]" aria-hidden="true" />
            {participants.length} {participants.length === 1 ? 'viewer' : 'viewers'}
          </span>

          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="px-4 py-2 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold hover:bg-[#F2BC57] inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Invite Link Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy Invite Link
              </>
            )}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-5">
          {video.hlsMasterUrl ? (
            <HlsVideoPlayer
              src={video.hlsMasterUrl}
              poster={video.thumbnailUrl}
              title={video.title}
              syncState={syncState}
              canControl={isHost}
              onPlaybackChange={handlePlaybackChange}
            />
          ) : (
            <div className="aspect-video w-full rounded-xl bg-[#101014] border border-white/10 flex items-center justify-center p-6 text-sm text-[#9F9EA8]">
              HLS stream is still processing.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#101014] border border-white/8 text-xs">
            <div className="flex items-center gap-2 text-[#F5F4F0]">
              <Crown className="w-4 h-4 text-[#E5A93C]" aria-hidden="true" />
              {isHost ? (
                <span>You are the host · Play, pause, and seek sync for everyone</span>
              ) : (
                <span>
                  Synced with host · You can still change volume, quality, and fullscreen
                </span>
              )}
            </div>
            <span className="font-mono text-[#9F9EA8]">
              {connectionState === 'connected'
                ? 'Live Sync'
                : connectionState === 'reconnecting'
                  ? 'Reconnecting...'
                  : 'Connecting...'}
            </span>
          </div>

          <div>
            <p className="text-xs text-[#9F9EA8] mb-1">
              {video.language} · {video.categoryName} · {video.creatorName}
            </p>
            <h1
              className="text-2xl md:text-3xl font-semibold text-[#F5F4F0] mb-3"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              {video.title}
            </h1>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">{video.description}</p>
          </div>
        </div>

        <aside className="lg:col-span-4 bg-[#101014] border border-white/10 rounded-2xl flex flex-col h-[540px] overflow-hidden">
          <div className="p-4 border-b border-white/8">
            <h2 className="text-sm font-semibold text-[#F5F4F0] mb-2">In This Room</h2>
            <div className="flex flex-wrap gap-2">
              {participants.map((p) => (
                <span
                  key={p.clientId}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#17171C] border border-white/8 text-xs text-[#F5F4F0]"
                >
                  {p.isHost && <Crown className="w-3 h-3 text-[#E5A93C]" aria-hidden="true" />}
                  {p.name}
                  {p.clientId === clientId ? ' (You)' : ''}
                </span>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <p className="text-xs text-[#71717A] text-center py-8">
                Say hello to start chatting while you watch together.
              </p>
            ) : (
              messages.map((m) =>
                m.kind === 'system' ? (
                  <div key={m.id} className="text-[11px] text-[#9F9EA8] text-center py-1">
                    {m.text}
                  </div>
                ) : (
                  <div key={m.id} className="space-y-0.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          m.senderId === clientId ? 'text-[#E5A93C]' : 'text-[#F5F4F0]'
                        }`}
                      >
                        {m.senderName}
                      </span>
                      <span className="text-[10px] font-mono text-[#71717A]">
                        {formatMessageTime(m.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#D4D4D8] leading-relaxed break-words">{m.text}</p>
                  </div>
                ),
              )
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={handleSendChat}
            className="p-3 border-t border-white/8 flex items-center gap-2 bg-[#0C0C0F]"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={400}
              placeholder="Message the watch party..."
              aria-label="Room chat message"
              className="flex-1 px-3 py-2 rounded-lg bg-[#08080A] border border-white/10 text-xs text-[#F5F4F0] placeholder:text-[#71717A] focus:outline-none focus:border-[#E5A93C]"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || connectionState !== 'connected'}
              aria-label="Send message"
              className="p-2 rounded-lg bg-[#E5A93C] text-[#08080A] hover:bg-[#F2BC57] disabled:opacity-45 cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </aside>
      </div>
    </main>
  );
}
