import { describe, expect, it } from 'vitest';
import { TRACK_ID, trackId } from '../src/shared/track-id';

describe('track ids', () => {
  it('are 22 URL-safe characters, the same for the same track and different for another', async () => {
    const a = await trackId('AQAFU21va2Ud');
    expect(a).toMatch(TRACK_ID);
    expect(await trackId('AQAFU21va2Ud')).toBe(a);
    expect(await trackId('AQAFU21va2Ue')).not.toBe(a);
  });
});
