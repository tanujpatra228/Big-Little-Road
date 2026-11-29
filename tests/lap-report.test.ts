/**
 * Prints the lap simulator's report: lap times per car and per policy on each course. Slow (minutes),
 * so it only runs on request:  LAPSIM=1 npx vitest run tests/lap-report.test.ts
 * The results are written up in docs/features/lap-simulator.md.
 */
import { beforeAll, describe, it } from 'vitest';
import { CAR_ORDER } from '../src/shared/cars';
import { initRapier } from '../src/client/physics/world';
import { bestLap, type Policy } from './lap-sim';
import { dirtTrack, provingLoop, rallyTrack, referenceCircuit, speedwayTrack } from './lap-tracks';

beforeAll(initRapier);

const POLICIES: Policy[] = ['plain', 'boost', 'drift', 'skilled'];

const requested = !!(globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.LAPSIM;

describe.skipIf(!requested)('lap report', () => {
  for (const [name, make] of [['reference', referenceCircuit], ['proving', provingLoop], ['speedway', speedwayTrack], ['dirt', dirtTrack], ['rally', rallyTrack]] as const) {
    it(`${name}: lap time per car and policy`, () => {
      const rows: string[] = [];
      for (const role of CAR_ORDER) {
        const track = make(role);
        const line: string[] = [role.padEnd(7)];
        let plain = 0;
        for (const policy of POLICIES) {
          const r = bestLap(track, role, { policy, driftStyle: 'slip', driftSteer: 1.5, maxSeconds: 400 });
          if (policy === 'plain' && r.time) plain = r.time;
          const gain = plain && r.time ? ` (${(((plain - r.time) / plain) * 100).toFixed(1)}%)` : '';
          line.push(`${policy} ${r.time?.toFixed(1) ?? 'DNF'}s${gain} a${r.aLat.toFixed(1)} off${r.maxOff.toFixed(1)} b${r.boostSeconds.toFixed(1)} d${r.driftSeconds.toFixed(1)}`);
        }
        rows.push(line.join(' | '));
      }
      console.log(`\n${track0(make)}\n${rows.join('\n')}`);
    }, 3_600_000);
  }
});

function track0(make: typeof referenceCircuit): string {
  const t = make('scout');
  return `${t.name}: ${t.path.length.toFixed(0)} m, boost zones ${t.boostZones.length}, corner zones ${t.driftZones.length}`;
}
