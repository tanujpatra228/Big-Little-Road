/**
 * A short, fixed-length name for a track: 22 characters of A-Z a-z 0-9 _ -, the first 16 bytes of its SHA-256.
 * The same track always gets the same id, so sharing it twice stores it once. 22 characters is also exactly what an
 * OpenGame invite link carries (`?join=`), which a whole track code (up to 2,800 characters) cannot.
 */
export const TRACK_ID = /^[A-Za-z0-9_-]{22}$/;

export async function trackId(code: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)));
  let s = '';
  for (const b of digest.subarray(0, 16)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
