import { io, Socket } from 'socket.io-client';
import { API_URL } from '../constants/config';
import { getFreshToken } from './api';

let socket: Socket | null = null;

export function connectSocket(): Socket {
  if (socket) return socket;
  socket = io(API_URL, {
    transports: ['websocket'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
    // Called on every (re)connect so an expired access token is refreshed first
    auth: (cb) => { getFreshToken().then((token) => cb({ token })); },
  });
  return socket;
}

export const getSocket = () => socket;

export function disconnectSocket() {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}

/** Join a room and resolve when the server acknowledged (re-joins automatically after reconnects). */
export function joinRoom(kind: 'game' | 'server', id: string): () => void {
  const s = connectSocket();
  const event = `join:${kind}`;
  const payload = kind === 'game' ? { gameId: id } : { serverId: id };
  const join = () => s.emit(event, payload, () => {});
  join();
  s.on('connect', join);
  return () => {
    s.off('connect', join);
    s.emit(`leave:${kind}`, payload);
  };
}
