import { useSyncExternalStore } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { ChatCallDto, ChatCallJoinDto } from '@muvance/shared';
import { api } from './api';
import { patchBootstrap } from './data';

/**
 * The call you're in (one at a time), kept outside React so the call keeps going while you move
 * between conversations. The calls going on in your conversations live in the bootstrap data.
 */

export interface CallSession {
  callId: string;
  spaceId: string;
  video: boolean;
  token: string;
  /** You started it, and nobody has answered yet. */
  calling: boolean;
  /** Shrunk to a bar so you can keep chatting. */
  minimized: boolean;
}

let session: CallSession | null = null;
const listeners = new Set<() => void>();

function set(next: CallSession | null) {
  session = next;
  for (const l of listeners) l();
}

export function useCallSession() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => session,
  );
}

export const currentCall = () => session;

export function upsertCall(qc: QueryClient, call: ChatCallDto) {
  patchBootstrap(qc, (d) => ({
    ...d,
    calls: [...d.calls.filter((c) => c.id !== call.id), call],
  }));
}

export function removeCall(qc: QueryClient, callId: string) {
  patchBootstrap(qc, (d) => ({ ...d, calls: d.calls.filter((c) => c.id !== callId) }));
}

/** Closes the "incoming call" notification on this device once the call is answered or over. */
export function closeCallNotification(call: { id: string; spaceId: string }) {
  void navigator.serviceWorker?.ready
    .then((r) => r.getNotifications({ tag: `call:${call.spaceId}:${call.id}` }))
    .then((list) => list.forEach((n) => n.close()))
    .catch(() => {});
}

function enter(qc: QueryClient, res: ChatCallJoinDto, calling: boolean) {
  upsertCall(qc, res.call);
  closeCallNotification(res.call);
  set({
    callId: res.call.id,
    spaceId: res.call.spaceId,
    video: res.call.video,
    token: res.token,
    calling,
    minimized: false,
  });
}

export const calls = {
  /** Starts a call in a conversation (or joins the one already going on there). */
  async start(qc: QueryClient, spaceId: string, video: boolean) {
    if (session) {
      if (session.spaceId === spaceId) return calls.restore();
      throw new Error('Hang up your current call first.');
    }
    const res = await api.post<ChatCallJoinDto>(`/spaces/${spaceId}/calls`, { video });
    const others = res.call.joinedIds.length > 1;
    enter(qc, res, !others);
  },

  async answer(qc: QueryClient, callId: string) {
    if (session?.callId === callId) return calls.restore();
    if (session) await calls.hangUp();
    enter(qc, await api.post<ChatCallJoinDto>(`/calls/${callId}/join`), false);
  },

  async decline(call: { id: string; spaceId: string }) {
    const callId = call.id;
    closeCallNotification(call);
    await api.post(`/calls/${callId}/decline`);
  },

  /** Leaves the call you're in. */
  async hangUp() {
    const s = session;
    if (!s) return;
    set(null);
    await api.post(`/calls/${s.callId}/leave`).catch(() => {});
  },

  /** The call ended for everyone (or you were moved out): just close it here. */
  closed(callId: string) {
    if (session?.callId === callId) set(null);
  },

  answered() {
    if (session?.calling) set({ ...session, calling: false });
  },

  minimize() {
    if (session) set({ ...session, minimized: true });
  },

  restore() {
    if (session) set({ ...session, minimized: false });
  },
};
