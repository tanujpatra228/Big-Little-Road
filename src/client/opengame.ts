import { og } from '@opengamehq/sdk';

/**
 * The OpenGame page around the game, when there is one. Only the invite links are used: on OpenGame a link to the
 * game's own address opens a warning page, so rooms and tracks are shared as the game's OpenGame page with ?join=CODE.
 * On our own site the SDK finds no page (at once, outside a frame) and every call answers as if there were no OpenGame.
 */

let started: Promise<void> | null = null;

/** Start the handshake (at most a few seconds in a frame, at once outside one). Never rejects; safe to call often. */
export function openGame(): Promise<void> {
  started ??= og.init().then(
    () => undefined,
    () => undefined,
  );
  return started;
}

/**
 * True when the game is on OpenGame (or its local stand-in, `opengame dev`): the SDK can make invite links, so share
 * links must go through it. Outside OpenGame, or before the handshake, it cannot.
 */
export function onOpenGame(): boolean {
  return og.invite.link('ABCD') !== null;
}

/** The OpenGame link for a code (a room's 4 letters, or a track's 22-character id), or null outside OpenGame. */
export function inviteLink(code: string): string | null {
  return og.invite.link(code);
}

/** The code this player arrived with from an invite, or null. */
export function inviteCode(): string | null {
  return og.invite.code;
}
