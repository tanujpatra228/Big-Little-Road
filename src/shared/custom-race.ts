import { customRace, type RaceDef } from './races';
import { buildTrack } from './track-build';
import { decodeDrawing } from './track-share';

/** The race on the track a code describes, or null if the code is not a track. The room and every browser build the same race from the same code. */
export function raceFromCode(code: string): RaceDef | null {
  const drawing = decodeDrawing(code);
  if (!drawing) return null;
  const built = buildTrack(drawing);
  return built.ok ? customRace(built.track, drawing.theme === 'moon') : null;
}
