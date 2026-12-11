import crypto from 'crypto';
import { WebSocket, WebSocketServer } from 'ws';
import { recordWatchPartyStart } from './engagement.js';

const rooms = new Map();
const MAX_MESSAGES_PER_ROOM = 100;
const ROOM_IDLE_TTL_MS = 10 * 60 * 1000; // Clean up empty rooms after 10 minutes

function sanitizeRoomId(raw) {
  const clean = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (clean.length < 3 || clean.length > 64) return null;
  return clean;
}

function sanitizeVideoId(raw) {
  const clean = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (clean.length < 2 || clean.length > 128) return null;
  return clean;
}

function sanitizeName(raw) {
  const clean = String(raw || '').trim().slice(0, 50);
  return clean || 'Viewer';
}

function getEffectiveTime(room) {
  if (!room.isPlaying) {
    return room.currentTime;
  }
  const elapsedSec = Math.max(0, (Date.now() - room.lastUpdatedAt) / 1000);
  return Number((room.currentTime + elapsedSec).toFixed(2));
}

function serializeParticipants(room) {
  return Array.from(room.participants.values()).map((p) => ({
    clientId: p.clientId,
    name: p.name,
    isHost: p.clientId === room.hostClientId,
  }));
}

function buildStatePayload(room) {
  return {
    type: 'party:state',
    roomId: room.roomId,
    videoId: room.videoId,
    hostClientId: room.hostClientId,
    isPlaying: room.isPlaying,
    currentTime: getEffectiveTime(room),
    participants: serializeParticipants(room),
    messages: room.messages,
  };
}

function broadcastToRoom(room, payload, excludeWs = null) {
  const encoded = JSON.stringify(payload);
  for (const participant of room.participants.values()) {
    if (participant.ws !== excludeWs && participant.ws.readyState === WebSocket.OPEN) {
      participant.ws.send(encoded);
    }
  }
}

function addSystemMessage(room, text) {
  const msg = {
    id: `sys_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    senderId: 'system',
    senderName: 'System',
    text,
    kind: 'system',
    createdAt: Date.now(),
  };
  room.messages.push(msg);
  if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
    room.messages.shift();
  }
  return msg;
}

export function createWatchPartyRoom({ videoId, hostName }) {
  const safeVideoId = sanitizeVideoId(videoId);
  if (!safeVideoId) {
    throw new Error('Invalid videoId');
  }

  const roomId = `party_${crypto.randomBytes(4).toString('hex')}`;
  const room = {
    roomId,
    videoId: safeVideoId,
    hostClientId: null,
    isPlaying: false,
    currentTime: 0,
    lastUpdatedAt: Date.now(),
    participants: new Map(),
    messages: [],
    createdByName: sanitizeName(hostName),
    cleanupTimer: null,
  };

  addSystemMessage(room, `${room.createdByName} started a Watch Together room.`);
  rooms.set(roomId, room);
  recordWatchPartyStart(safeVideoId);
  return {
    roomId: room.roomId,
    videoId: room.videoId,
    isPlaying: room.isPlaying,
    currentTime: room.currentTime,
    participantCount: 0,
  };
}

export function getWatchPartyRoomSummary(rawRoomId) {
  const roomId = sanitizeRoomId(rawRoomId);
  if (!roomId) return null;
  const room = rooms.get(roomId);
  if (!room) return null;

  return {
    roomId: room.roomId,
    videoId: room.videoId,
    isPlaying: room.isPlaying,
    currentTime: getEffectiveTime(room),
    participantCount: room.participants.size,
    hostName:
      (room.hostClientId && room.participants.get(room.hostClientId)?.name) || room.createdByName,
  };
}

export function attachWatchPartyWebSocket(httpServer) {
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws/watch-party',
  });

  // Keepalive ping to prevent proxy timeouts
  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAlive === false) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, 25000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    let activeRoom = null;
    let activeClientId = null;

    const leaveCurrentRoom = () => {
      if (!activeRoom || !activeClientId) return;
      const room = activeRoom;
      const leaving = room.participants.get(activeClientId);
      room.participants.delete(activeClientId);

      if (leaving) {
        const leaveMsg = addSystemMessage(room, `${leaving.name} left the room.`);
        let newHostName = null;

        if (room.hostClientId === activeClientId) {
          const nextParticipant = room.participants.values().next().value;
          if (nextParticipant) {
            room.hostClientId = nextParticipant.clientId;
            newHostName = nextParticipant.name;
            addSystemMessage(room, `${nextParticipant.name} is now the host.`);
          } else {
            room.hostClientId = null;
            room.isPlaying = false;
          }
        }

        broadcastToRoom(room, {
          type: 'party:presence',
          roomId: room.roomId,
          hostClientId: room.hostClientId,
          participants: serializeParticipants(room),
          systemMessage: leaveMsg,
          hostChangedTo: newHostName,
        });
      }

      if (room.participants.size === 0) {
        if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
        room.cleanupTimer = setTimeout(() => {
          const current = rooms.get(room.roomId);
          if (current && current.participants.size === 0) {
            rooms.delete(room.roomId);
          }
        }, ROOM_IDLE_TTL_MS);
      }

      activeRoom = null;
      activeClientId = null;
    };

    ws.on('message', (rawBuffer) => {
      let msg;
      try {
        msg = JSON.parse(rawBuffer.toString('utf8'));
      } catch {
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'party:join') {
        const roomId = sanitizeRoomId(msg.roomId);
        if (!roomId) {
          ws.send(JSON.stringify({ type: 'party:error', error: 'Invalid room ID.' }));
          return;
        }

        let room = rooms.get(roomId);
        if (!room) {
          const safeVideoId = sanitizeVideoId(msg.videoId);
          if (!safeVideoId) {
            ws.send(
              JSON.stringify({
                type: 'party:error',
                error: 'Watch party room not found or expired.',
              }),
            );
            return;
          }
          room = {
            roomId,
            videoId: safeVideoId,
            hostClientId: null,
            isPlaying: false,
            currentTime: 0,
            lastUpdatedAt: Date.now(),
            participants: new Map(),
            messages: [],
            createdByName: sanitizeName(msg.displayName),
            cleanupTimer: null,
          };
          rooms.set(roomId, room);
        }

        if (room.cleanupTimer) {
          clearTimeout(room.cleanupTimer);
          room.cleanupTimer = null;
        }

        const clientId =
          sanitizeRoomId(msg.clientId) || `usr_${crypto.randomBytes(4).toString('hex')}`;
        const displayName = sanitizeName(msg.displayName);

        const alreadyInRoom = room.participants.has(clientId);
        if (!room.hostClientId) {
          room.hostClientId = clientId;
        }

        room.participants.set(clientId, {
          clientId,
          name: displayName,
          ws,
        });

        activeRoom = room;
        activeClientId = clientId;

        let joinSysMsg = null;
        if (!alreadyInRoom) {
          joinSysMsg = addSystemMessage(room, `${displayName} joined the watch party.`);
        }

        // Send complete current room state to joining client
        ws.send(JSON.stringify(buildStatePayload(room)));

        // Notify other connected clients of updated presence
        broadcastToRoom(
          room,
          {
            type: 'party:presence',
            roomId: room.roomId,
            hostClientId: room.hostClientId,
            participants: serializeParticipants(room),
            systemMessage: joinSysMsg,
          },
          ws,
        );
        return;
      }

      if (!activeRoom || !activeClientId) return;

      if (msg.type === 'party:playback') {
        if (activeRoom.hostClientId !== activeClientId) {
          return;
        }

        const isPlaying = Boolean(msg.isPlaying);
        const rawTime = Number(msg.currentTime);
        const safeTime = Number.isFinite(rawTime) && rawTime >= 0 && rawTime <= 86400 ? rawTime : 0;

        activeRoom.isPlaying = isPlaying;
        activeRoom.currentTime = Number(safeTime.toFixed(2));
        activeRoom.lastUpdatedAt = Date.now();

        broadcastToRoom(
          activeRoom,
          {
            type: 'party:playback',
            roomId: activeRoom.roomId,
            isPlaying: activeRoom.isPlaying,
            currentTime: activeRoom.currentTime,
            updatedBy: activeClientId,
          },
          ws,
        );
        return;
      }

      if (msg.type === 'party:chat') {
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 400) : '';
        if (!text) return;

        const messageId =
          sanitizeRoomId(msg.id) || `msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        if (activeRoom.messages.some((m) => m.id === messageId)) {
          return; // Idempotent guard
        }

        const sender = activeRoom.participants.get(activeClientId);
        const chatMsg = {
          id: messageId,
          senderId: activeClientId,
          senderName: sender?.name || 'Viewer',
          text,
          kind: 'chat',
          createdAt: Date.now(),
        };

        activeRoom.messages.push(chatMsg);
        if (activeRoom.messages.length > MAX_MESSAGES_PER_ROOM) {
          activeRoom.messages.shift();
        }

        broadcastToRoom(activeRoom, {
          type: 'party:chat',
          roomId: activeRoom.roomId,
          message: chatMsg,
        });
      }
    });

    ws.on('close', leaveCurrentRoom);
    ws.on('error', leaveCurrentRoom);
  });

  return wss;
}
