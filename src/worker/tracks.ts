import { DurableObject } from 'cloudflare:workers';
import { decodeDrawing } from '../shared/track-share';
import { trackId } from '../shared/track-id';
import type { Env } from './room';

/** Tracks kept at most. At 2.8 KB each at worst that is under 300 MB, well inside the free plan's storage. */
const MAX_TRACKS = 100_000;

/**
 * Drawn tracks shared by a short id, for pages that cannot put a whole track in a link (OpenGame's invite links carry
 * 22 characters). One instance for the whole game. Each share and each open is one request; nothing runs on a timer.
 */
export class Tracks extends DurableObject<Env> {
  /** Keep a track and return its id; null when the code is not a track or the store is full. */
  async put(code: string): Promise<string | null> {
    if (!decodeDrawing(code)) return null;
    const id = await trackId(code);
    if ((await this.ctx.storage.get<string>(`t:${id}`)) !== undefined) return id;
    const n = (await this.ctx.storage.get<number>('count')) ?? 0;
    if (n >= MAX_TRACKS) return null;
    await this.ctx.storage.put({ [`t:${id}`]: code, count: n + 1 });
    return id;
  }

  async get(id: string): Promise<string | null> {
    return (await this.ctx.storage.get<string>(`t:${id}`)) ?? null;
  }
}
