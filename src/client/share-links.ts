import { ROOM_CODE } from '../shared/net/protocol';
import { TRACK_ID } from '../shared/track-id';
import { keepSharedTrack } from './game/custom-track';
import { apiUrl } from './net/server';
import { inviteCode, inviteLink, onOpenGame, openGame } from './opengame';

/**
 * Links to a room or a track that work wherever the game is played. On our own site they carry the code
 * (?room=ABCD, ?track=<the whole track>). On OpenGame they are the game's OpenGame page with ?join=: the room code,
 * or a short id for the track, kept on our server, since a whole track does not fit an invite.
 */

export function roomLink(code: string): string {
  return inviteLink(code) ?? `${location.origin}${location.pathname}?room=${code}`;
}

/** The link that opens a track. On OpenGame this stores the track first; it fails only when that cannot be done. */
export async function trackShareLink(code: string): Promise<string> {
  if (!onOpenGame()) return `${location.origin}${location.pathname}?track=${code}`;
  const res = await fetch(apiUrl('/api/tracks'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  if (!res.ok) throw new Error(`The track could not be stored (${res.status})`);
  const { id } = (await res.json()) as { id?: unknown };
  const link = typeof id === 'string' ? inviteLink(id) : null;
  if (!link) throw new Error('No link for this track');
  return link;
}

const DONE = 'blr-invite-done';

/**
 * A player who opened an invite on OpenGame lands on the title page with the code from the link. Send them on to the
 * room, or fetch the track and drive it. Each invite is followed once per tab, so leaving the room back to the title
 * does not pull them straight back in. Returns true when it is taking the page somewhere else.
 */
export async function followInvite(go: (query: string) => void): Promise<boolean> {
  await openGame();
  const code = inviteCode();
  if (!code) return false;
  try {
    if (sessionStorage.getItem(DONE) === code) return false;
    sessionStorage.setItem(DONE, code);
  } catch {
    return false; // no way to remember it: better no auto-join than a loop
  }
  if (ROOM_CODE.test(code)) {
    go(`?room=${code}`);
    return true;
  }
  if (TRACK_ID.test(code)) {
    try {
      const res = await fetch(apiUrl(`/api/tracks/${code}`));
      const { code: track } = (await res.json()) as { code?: unknown };
      if (typeof track === 'string' && keepSharedTrack(track)) {
        go('?map=custom&src=shared');
        return true;
      }
    } catch {
      /* the server is down or the track is gone: the title opens as usual */
    }
  }
  return false;
}
