import { ROOM_CODE } from '../shared/net/protocol';
import { MAX_CODE } from '../shared/track-share';
import { TRACK_ID } from '../shared/track-id';
import { Room, type Env } from './room';
import { Tracks } from './tracks';

export { Room, Tracks };

// Letters that read clearly aloud and on screen: no I or O.
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
}

/**
 * Pages allowed to use the room server from another origin: the OpenGame jam build (its exact https://<label>.opengame.gg,
 * listed in ALLOWED_ORIGINS in wrangler.toml) and local development. Never a wildcard. Our own site is same-origin.
 */
function originAllowed(origin: string | null, self: string, env: Env): boolean {
  if (!origin) return true; // not a browser (the end-to-end scripts)
  if (origin === self) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  const list = (env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  return list.includes(origin);
}

function cors(origin: string | null): Record<string, string> {
  if (!origin) return {};
  return { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}

/** Runs only for /api/*. Game files are static assets and never touch this. */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean); // ['api', 'rooms', CODE, 'ws']

    // The jam build is served from another domain and calls these across origins, from an allow-list only.
    const origin = request.headers.get('Origin');
    if (!originAllowed(origin, url.origin, env)) return new Response('Origin not allowed', { status: 403 });
    const headers = cors(origin);
    if (request.method === 'OPTIONS' && (url.pathname === '/api/rooms' || url.pathname === '/api/health' || url.pathname.startsWith('/api/tracks'))) return new Response(null, { status: 204, headers });
    if (url.pathname === '/api/health') return Response.json({ ok: true, game: 'big-little-road' }, { headers });

    if (request.method === 'POST' && url.pathname === '/api/rooms') return Response.json({ code: newCode() }, { headers });

    // Shared tracks by id: POST the code, get the id; GET the id, get the code.
    if (parts[0] === 'api' && parts[1] === 'tracks') {
      const store = env.TRACKS.get(env.TRACKS.idFromName('tracks'));
      if (request.method === 'POST' && parts.length === 2) {
        const body = await request.text();
        if (body.length > MAX_CODE + 64) return new Response('Too big', { status: 413, headers });
        let code: unknown;
        try {
          code = (JSON.parse(body) as { code?: unknown }).code;
        } catch {
          return new Response('Bad JSON', { status: 400, headers });
        }
        if (typeof code !== 'string') return new Response('No track', { status: 400, headers });
        const id = await store.put(code);
        return id ? Response.json({ id }, { headers }) : new Response('Not a track, or the store is full', { status: 422, headers });
      }
      if (request.method === 'GET' && parts.length === 3 && TRACK_ID.test(parts[2] ?? '')) {
        const code = await store.get(parts[2]!);
        return code ? Response.json({ code }, { headers: { ...headers, 'Cache-Control': 'public, max-age=86400' } }) : new Response('No such track', { status: 404, headers });
      }
      return new Response('Not found', { status: 404, headers });
    }

    if (parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'ws' && parts.length === 4) {
      const code = parts[2] ?? '';
      if (!ROOM_CODE.test(code)) return new Response('Bad room code', { status: 400 });
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
