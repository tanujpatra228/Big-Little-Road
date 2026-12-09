/**
 * Where the room server is. On our own site the game and the server share an origin. A copy of the game hosted
 * somewhere else (the OpenGame jam build: static files only, served from their domain) names the server at build
 * time with VITE_SERVER_ORIGIN, and the Worker answers cross-origin calls.
 */
const configured = (import.meta.env.VITE_SERVER_ORIGIN as string | undefined)?.replace(/\/+$/, '');

export function serverOrigin(): string {
  return configured || location.origin;
}

/** An HTTP address on the room server. */
export function apiUrl(path: string): string {
  return `${serverOrigin()}${path}`;
}

/** A websocket address on the room server. */
export function wsUrl(path: string): string {
  return `${serverOrigin().replace(/^http/, 'ws')}${path}`;
}
