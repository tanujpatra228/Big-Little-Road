import { describe, expect, it } from 'vitest';
import { MAX_TRACKS, addShared, copyName, parseLibrary, parseShared, putTrack, removeTrack, serializeLibrary, type Library } from '../src/client/game/track-library';
import { emptyDrawing, serializeDrawing, type Drawing } from '../src/shared/track-build';
import { encodeDrawing } from '../src/shared/track-share';

const drawing = (name: string, n = 3): Drawing => ({ ...emptyDrawing(), name, stroke: Array.from({ length: n }, (_, i) => [i * 10, 0] as [number, number]) });
let next = 0;
const ids = (): string => `t${++next}`;

describe('the track library', () => {
  it('starts empty, and broken storage is empty too', () => {
    for (const raw of [null, '', 'x', '[]', '{"tracks":5}']) expect(parseLibrary(raw)).toEqual({ tracks: [], open: null });
  });

  it('moves the one drawing from before the library in as the first track, open', () => {
    const lib = parseLibrary(null, serializeDrawing(drawing('Old ring')), 1000, () => 'legacy1');
    expect(lib.open).toBe('legacy1');
    expect(lib.tracks).toHaveLength(1);
    expect(lib.tracks[0]!.d.name).toBe('Old ring');
    // An empty old drawing is not worth keeping, and a library that has tracks is not touched.
    expect(parseLibrary(null, serializeDrawing(emptyDrawing()), 0, ids).tracks).toHaveLength(0);
    const had = serializeLibrary({ tracks: [{ id: 'a', at: 5, d: drawing('A') }], open: 'a' });
    expect(parseLibrary(had, serializeDrawing(drawing('Old')), 0, ids).tracks.map((t) => t.d.name)).toEqual(['A']);
  });

  it('round-trips, newest first, and drops bad entries', () => {
    let lib: Library = { tracks: [], open: null };
    lib = putTrack(lib, 'a', drawing('A'), 1);
    lib = putTrack(lib, 'b', drawing('B'), 2);
    lib = putTrack(lib, 'a', drawing('A2'), 3); // an edit moves it to the top
    lib = { ...lib, open: 'b' };
    const raw = JSON.parse(serializeLibrary(lib)) as { tracks: unknown[] };
    raw.tracks.push({ id: 'BAD ID', at: 1, d: {} }, { id: 'c', at: 1, d: { nope: 1 } }, { id: 'a', at: 9, d: JSON.parse(serializeDrawing(drawing('dup'))) });
    const back = parseLibrary(JSON.stringify(raw));
    expect(back.tracks.map((t) => [t.id, t.d.name])).toEqual([['a', 'A2'], ['b', 'B']]);
    expect(back.open).toBe('b');
  });

  it('keeps at most 40 tracks, dropping the oldest', () => {
    let lib: Library = { tracks: [], open: null };
    for (let i = 0; i < MAX_TRACKS + 5; i++) lib = putTrack(lib, `t${i}`, drawing(`T${i}`), i);
    expect(lib.tracks).toHaveLength(MAX_TRACKS);
    expect(lib.tracks.at(-1)!.id).toBe('t5');
  });

  it('deleting the open track leaves nothing open', () => {
    const lib = { ...putTrack(putTrack({ tracks: [], open: null }, 'a', drawing('A'), 1), 'b', drawing('B'), 2), open: 'a' };
    expect(removeTrack(lib, 'a')).toEqual({ tracks: [lib.tracks[0]], open: null });
    expect(removeTrack(lib, 'b').open).toBe('a');
  });

  it('names a copy', () => {
    expect(copyName('Ring')).toBe('Copy of Ring');
    expect(copyName('  ')).toBe('Copy of a track');
    expect(copyName('x'.repeat(60)).length).toBe(40);
  });
});

describe('tracks shared with me', () => {
  const code = encodeDrawing(drawing('Bo\'s loop', 12));
  it('keeps real tracks only, once each, newest first', () => {
    let list = addShared([], code, 1);
    list = addShared(list, 'not a track', 2);
    list = addShared(list, code, 3);
    expect(list).toEqual([{ code, name: 'Bo\'s loop', at: 3 }]);
    expect(parseShared(JSON.stringify(list))).toEqual(list);
    for (const raw of [null, '{}', 'x', '[1,{"code":5}]']) expect(parseShared(raw)).toEqual([]);
  });
});
