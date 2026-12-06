import type { MissionDef } from './mission-logic';

/**
 * Every mission, as data. The runtime (mission-logic.ts) knows nothing about any one of them, so
 * adding a mission means adding an entry here and teaching the game when its objectives are met.
 */
export const MISSIONS: readonly MissionDef[] = [
  {
    id: 'tutorial',
    name: 'Tutorial: The Terrace',
    blurb: 'Learn the controls, then get up onto the walled Terrace. The only way up is a plank: drag it over and lean it on the wall.',
    minPlayers: 1,
    parSeconds: 300,
    celebrate: 'terrace',
    stages: [
      {
        id: 'basics',
        title: 'Learn to drive',
        objectives: [
          { id: 'learn-drive', kind: 'flag', text: 'Drive off the patio (W, A, S, D)' },
          { id: 'learn-hop', kind: 'flag', text: 'Jump (Space)' },
          { id: 'learn-boost', kind: 'flag', text: 'Nitro boost (Shift)' },
          { id: 'learn-drift', kind: 'flag', text: 'Drift: hold the handbrake (C) in a turn' },
        ],
      },
      {
        id: 'hook',
        title: 'Hook the plank',
        objectives: [{ id: 'plank-held', kind: 'flag', text: 'Hook both ends of the plank, one car on each end (F)' }],
      },
      {
        id: 'ramp',
        title: 'Make a ramp',
        objectives: [{ id: 'plank-ramp', kind: 'flag', text: 'Carry it to the Terrace wall and set it down as a ramp (F, both)' }],
      },
      {
        id: 'climb',
        title: 'Climb up',
        objectives: [{ id: 'reach-terrace', kind: 'reach', goal: 'terrace', who: 'any', text: 'Drive a car up the ramp onto the Terrace' }],
      },
    ],
    solo: {
      blurb: 'Learn the controls, then get up onto the walled Terrace: drag the plank over on your own and lean it on the wall.',
      stages: [
        {
          id: 'basics',
          title: 'Learn to drive',
          objectives: [
            { id: 'learn-drive', kind: 'flag', text: 'Drive off the patio (W, A, S, D)' },
            { id: 'learn-hop', kind: 'flag', text: 'Jump (Space)' },
            { id: 'learn-boost', kind: 'flag', text: 'Nitro boost (Shift)' },
            { id: 'learn-drift', kind: 'flag', text: 'Drift: hold the handbrake (C) in a turn' },
          ],
        },
        {
          id: 'hook',
          title: 'Hook the plank',
          objectives: [{ id: 'plank-hooked', kind: 'flag', text: 'Back up to one end of the plank and hook it (F). It drags behind you' }],
        },
        {
          id: 'ramp',
          title: 'Make a ramp',
          objectives: [{ id: 'plank-ramp', kind: 'flag', text: 'Drag it to the Terrace wall, plank pointing at the wall, and let go (F)' }],
        },
        {
          id: 'climb',
          title: 'Climb up',
          objectives: [{ id: 'reach-terrace', kind: 'reach', goal: 'terrace', who: 'any', text: 'Drive up the ramp onto the Terrace' }],
        },
      ],
    },
  },
  {
    id: 'deadsignal',
    name: 'Dead Signal',
    blurb: 'A lost car sits far out on the lawn, past the base radio. Run a radio link out to it, drive out, and charge its flat battery from the Relay truck.',
    minPlayers: 1,
    parSeconds: 360,
    celebrate: 'dead-car',
    rules: { signal: true },
    stages: [
      {
        id: 'link',
        title: 'Run a radio link',
        objectives: [{ id: 'far-linked', kind: 'flag', text: 'Get radio coverage to the lost car, far out to the north east: put beacons down (5-9 or 0 pick, E drop) and park a Relay truck as a link' }],
      },
      {
        id: 'reach',
        title: 'Find the lost car',
        objectives: [{ id: 'reach-dead', kind: 'reach', goal: 'dead-car', who: 'any', text: 'Drive a car out to it. You will lose control without signal, so keep the link up' }],
      },
      {
        id: 'revive',
        title: 'Charge it',
        objectives: [{ id: 'car-revived', kind: 'flag', text: 'The Relay truck (key 3) parks next to it and charges it (B)' }],
      },
    ],
    solo: {
      blurb: 'A lost car sits far out on the lawn, past the base radio. Lay a chain of beacons out to it, then drive the Relay truck out along it and charge the flat battery.',
      stages: [
        {
          id: 'link',
          title: 'Lay a beacon chain',
          objectives: [{ id: 'far-linked', kind: 'flag', text: 'Get radio coverage to the lost car, far out to the north east: drop both beacons (5 or 6 to pick, E to drop) in a chain from the base' }],
        },
        {
          id: 'reach',
          title: 'Find the lost car',
          objectives: [{ id: 'reach-dead', kind: 'reach', goal: 'dead-car', who: 'any', text: 'Switch to the Relay truck (key 3) and drive out along the beacons. Outside their reach you lose control' }],
        },
        {
          id: 'revive',
          title: 'Charge it',
          objectives: [{ id: 'car-revived', kind: 'flag', text: 'Park the Relay next to it and charge it (B)' }],
        },
      ],
    },
  },
  {
    id: 'mudbog',
    name: 'Mud Bog Rescue',
    blurb: 'The middle of the bog is a trap. Get a car stuck in it on purpose, then the Hauler winches it out and hauls it to the shore. The winch spends the team battery.',
    minPlayers: 2,
    parSeconds: 300,
    celebrate: 'mud-shore',
    stages: [
      {
        id: 'sink',
        title: 'Get stuck',
        objectives: [{ id: 'car-stuck', kind: 'flag', text: 'A car drives into the middle of the mud bog (west of the house) and sinks. Stay put until it is stuck' }],
      },
      {
        id: 'hook',
        title: 'Hook the winch',
        objectives: [{ id: 'winch-on', kind: 'flag', text: 'The Hauler (key 2) parks on firm ground within 25 m and hooks the stuck car (Z)' }],
      },
      {
        id: 'free',
        title: 'Reel it out',
        objectives: [{ id: 'freed-by-winch', kind: 'flag', text: 'Keep reeling until the car comes free. The winch drains the team battery, so the Relay (B) may need to top it up' }],
      },
      {
        id: 'shore',
        title: 'Haul it to the shore',
        objectives: [{ id: 'reach-shore', kind: 'reach', goal: 'mud-shore', who: 'all', text: 'Both cars on firm ground at the shore, on the house side of the bog' }],
      },
    ],
  },
];

export function missionById(id: string): MissionDef | undefined {
  return MISSIONS.find((m) => m.id === id);
}
