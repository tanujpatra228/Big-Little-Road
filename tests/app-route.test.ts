import { describe, expect, it } from 'vitest';
import { continueLabel, parseCar, parseLast, parseMode, playQuery, roomFromInput, routeOf } from '../src/client/app-route';

const r = (q: string): string => routeOf(new URLSearchParams(q));

describe('where a page load lands', () => {
  it('opens the Title on a bare address', () => {
    expect(r('')).toBe('title');
    expect(r('?quality=low')).toBe('title');
  });

  it('keeps every old link working', () => {
    expect(r('?room=ABCD')).toBe('game');
    expect(r('?map=speedway')).toBe('game');
    expect(r('?host=1&map=backyard')).toBe('game');
    expect(r('?editor')).toBe('editor');
    expect(r('?track=AAAA')).toBe('track');
    expect(r('?showcase')).toBe('showcase');
    expect(r('?debug')).toBe('game');
  });
});

describe('Continue', () => {
  it('reads what it wrote and refuses anything else', () => {
    expect(parseLast(JSON.stringify({ map: 'speedway', name: 'Speedway' }))).toEqual({ map: 'speedway', name: 'Speedway' });
    expect(parseLast(JSON.stringify({ map: 'custom', src: 'shared', name: 'Loop' }))).toEqual({ map: 'custom', src: 'shared', name: 'Loop' });
    for (const bad of [null, '', '{', '[]', '{"map":1,"name":"x"}', '{"map":"../x","name":"x"}', '{"map":"backyard"}']) expect(parseLast(bad)).toBeNull();
  });

  it('builds the query that plays a map', () => {
    expect(playQuery('backyard')).toBe('?map=backyard');
    expect(playQuery('custom', { src: 'shared' })).toBe('?map=custom&src=shared');
    expect(playQuery('speedway', { src: 'shared' })).toBe('?map=speedway');
    expect(playQuery('moon', { host: true })).toBe('?map=moon&host=1');
    expect(playQuery('speedway', { mode: 'trial', car: 'f1' })).toBe('?map=speedway&mode=trial&car=f1');
    expect(playQuery('speedway', { mode: 'free', car: 'scout' })).toBe('?map=speedway&car=scout');
  });

  it('remembers the mode and the car, and says so', () => {
    const last = parseLast(JSON.stringify({ map: 'speedway', name: 'Speedway', mode: 'trial', car: 'f1' }))!;
    expect(last).toEqual({ map: 'speedway', name: 'Speedway', mode: 'trial', car: 'f1' });
    expect(continueLabel(last, (r) => r.toUpperCase())).toBe('Speedway, time trial, F1');
    expect(continueLabel({ map: 'backyard', name: 'The Backyard' }, (r) => r)).toBe('The Backyard');
    expect(parseLast(JSON.stringify({ map: 'moon', name: 'Moon', mode: 'rally', car: 'tank' }))).toEqual({ map: 'moon', name: 'Moon' });
  });

  it('reads a car and a mode from the address, and ignores anything else', () => {
    expect(parseCar('hauler')).toBe('hauler');
    expect(parseCar('tank')).toBeUndefined();
    expect(parseCar(null)).toBeUndefined();
    expect(parseMode('trial')).toBe('trial');
    expect(parseMode('race')).toBe('race');
    expect(parseMode('rally')).toBe('free');
  });
});

describe('joining by code or link', () => {
  it('takes four letters or a pasted link', () => {
    expect(roomFromInput(' abcd ')).toBe('ABCD');
    expect(roomFromInput('https://example.com/?room=WXYZ')).toBe('WXYZ');
    expect(roomFromInput('https://example.com/?map=moon&room=kmnp')).toBe('KMNP');
  });

  it('refuses what cannot be a room', () => {
    for (const bad of ['', 'abc', 'abcde', 'IOIO', '12AB', 'https://example.com/?map=moon']) expect(roomFromInput(bad)).toBeNull();
  });
});
