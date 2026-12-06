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
    blurb: 'A lost car went quiet somewhere past the base radio: on an island, in a pit, up the hill, boxed in. Every run it is somewhere new. Run a radio link out to it, find it, and charge its flat battery from the Relay truck.',
    minPlayers: 1,
    parSeconds: 360,
    celebrate: 'dead-car',
    rules: { signal: true },
    stages: [
      {
        id: 'link',
        title: 'Run a radio link',
        objectives: [{ id: 'far-linked', kind: 'flag', text: 'Get radio coverage out to the lost car (follow its red beam): put beacons down (5-9 or 0 pick, E drop) and park a Relay truck as a link' }],
      },
      {
        id: 'reach',
        title: 'Find the lost car',
        objectives: [{ id: 'reach-dead', kind: 'flag', text: 'Drive a car right up to it. You lose control without signal, so keep the link up' }],
      },
      {
        id: 'revive',
        title: 'Charge it',
        objectives: [{ id: 'car-revived', kind: 'flag', text: 'The Relay truck (key 3) parks next to it and charges it (B)' }],
      },
    ],
    solo: {
      blurb: 'A lost car went quiet somewhere past the base radio, somewhere new every run. Lay a chain of beacons out to it, then drive the Relay truck out along it and charge the flat battery.',
      stages: [
        {
          id: 'link',
          title: 'Lay a beacon chain',
          objectives: [{ id: 'far-linked', kind: 'flag', text: 'Get radio coverage out to the lost car (follow its red beam): drop both beacons (5 or 6 to pick, E to drop) in a chain from the base' }],
        },
        {
          id: 'reach',
          title: 'Find the lost car',
          objectives: [{ id: 'reach-dead', kind: 'flag', text: 'Switch to the Relay truck (key 3) and drive out along the beacons. Outside their reach you lose control' }],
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
    blurb: 'A little bot car is stuck deep in the mud, somewhere new every run. Find it, winch it out with the Hauler and tow it to firm ground. The winch spends the team battery, and the deep mud will take your car too.',
    minPlayers: 1,
    parSeconds: 300,
    celebrate: 'mud-shore',
    stages: [
      {
        id: 'find',
        title: 'Find the bot',
        objectives: [{ id: 'bot-found', kind: 'flag', text: 'Look for its amber beam and drive close to it. Stay out of the deep middle of the mud' }],
      },
      {
        id: 'hook',
        title: 'Hook the winch',
        objectives: [{ id: 'bot-hooked', kind: 'flag', text: 'The Hauler (key 2) parks on firm ground within 25 m and hooks the bot (Z)' }],
      },
      {
        id: 'free',
        title: 'Reel it out',
        objectives: [{ id: 'bot-free', kind: 'flag', text: 'Keep reeling until it comes out of the mud. Low on battery? The Relay (key 3) charges it (B)' }],
      },
      {
        id: 'shore',
        title: 'Tow it to firm ground',
        objectives: [{ id: 'bot-ashore', kind: 'flag', text: 'It is on a tow rope now: drive the Hauler to the green flag and park the bot there' }],
      },
    ],
  },
];

export function missionById(id: string): MissionDef | undefined {
  return MISSIONS.find((m) => m.id === id);
}
