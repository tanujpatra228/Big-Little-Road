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
    minPlayers: 2,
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
  },
  {
    id: 'deadsignal',
    name: 'Dead Signal',
    blurb: 'A lost car went quiet somewhere past the base radio: on an island, in a pit, up the hill, boxed in. Every run it is somewhere new. Run a radio link out to it, find it, and charge its flat battery from the Relay truck.',
    minPlayers: 2,
    parSeconds: 360,
    celebrate: 'dead-car',
    rules: { signal: true },
    tools: ['beacon'],
    stages: [
      {
        id: 'link',
        title: 'Run a radio link',
        objectives: [{ id: 'far-linked', kind: 'flag', text: 'Get radio coverage out to the lost car (follow its red beam): press E to drop a beacon (you have two, X picks one back up) and park a Relay truck as a link' }],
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
  },
  {
    id: 'mudbog',
    name: 'Mud Bog Rescue',
    blurb: 'A little bot car is stuck deep in the mud, somewhere new every run. Find it, winch it out with the Hauler and tow it to the green flag. The winch spends the team battery, and the deep mud will take your car too.',
    minPlayers: 2,
    parSeconds: 300,
    celebrate: 'mud-shore',
    tools: ['stake'],
    stages: [
      {
        id: 'find',
        title: 'Find the bot',
        objectives: [{ id: 'bot-found', kind: 'flag', text: 'Look for its amber beam and drive close to it. Stay out of the deep middle of the mud. Stuck yourself? E drops a stake on firm ground for the Hauler to winch to (Z)' }],
      },
      {
        id: 'hook',
        title: 'Hook the winch',
        objectives: [{ id: 'bot-hooked', kind: 'flag', text: 'The Hauler (key 2) parks on firm ground within 25 m and hooks the bot (Z)' }],
      },
      {
        id: 'free',
        title: 'Reel it out',
        objectives: [
          { id: 'bot-free', kind: 'flag', text: 'Keep reeling until it comes out of the mud. It takes more than one battery' },
          { id: 'relay-charged', kind: 'flag', text: 'The Relay (key 3) tops the team battery up while the winch is running (B)' },
        ],
      },
      {
        id: 'shore',
        title: 'Tow it to the flag',
        objectives: [{ id: 'bot-ashore', kind: 'flag', text: 'It is on a tow rope now: drive the Hauler to the green flag and park the bot there' }],
      },
    ],
  },
];

export function missionById(id: string): MissionDef | undefined {
  return MISSIONS.find((m) => m.id === id);
}
