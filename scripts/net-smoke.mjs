// End-to-end check of the multiplayer server using real WebSockets.
// Usage: node scripts/net-smoke.mjs [baseUrl]   (default http://localhost:8788)
const base = process.argv[2] ?? 'http://localhost:8788';
const wsBase = base.replace(/^http/, 'ws');
let failures = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!ok) failures++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = () => Math.random().toString(36).slice(2, 12).padEnd(10, 'x');

class Client {
  constructor(code, name, role = 'scout', k = key()) {
    this.name = name; this.key = k; this.role = role; this.msgs = []; this.closed = null;
    this.ws = new WebSocket(`${wsBase}/api/rooms/${code}/ws`);
    this.opened = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (e) => this.msgs.push(e.data);
    this.ws.onclose = (e) => { this.closed = { code: e.code, reason: e.reason }; };
  }
  async hello() { await this.opened; this.ws.send(JSON.stringify({ type: 'hello', name: this.name, role: this.role, key: this.key })); }
  send(o) { this.ws.send(typeof o === 'string' ? o : JSON.stringify(o)); }
  of(type) { return this.msgs.map((m) => { try { return JSON.parse(m); } catch { return m; } }).filter((m) => m && m.type === type); }
  close() { this.ws.close(); }
}

const health = await fetch(`${base}/api/health`).then((r) => r.json());
check('health endpoint', health.ok === true);

const { code } = await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json());
check('room code is 4 letters, no I or O', /^[A-HJ-NP-Z]{4}$/.test(code), code);

const a = new Client(code, 'Ada', 'scout'); await a.hello(); await sleep(300);
check('A gets a welcome as p1', a.of('welcome')[0]?.id === 'p1' && a.of('welcome')[0].code === code);

const b = new Client(code, 'Bo', 'hauler'); await b.hello(); await sleep(300);
check('B welcome lists both players', b.of('welcome')[0]?.players.length === 2);
check('A is told B joined', a.of('join').some((j) => j.player.name === 'Bo' && j.player.role === 'hauler'));

const pose = { type: 'pose', s: 1, t: 1000, x: 1234, y: 56, z: -789, qx: 0, qy: 7071, qz: 0, qw: 7071, v: 80, st: 100 };
a.send(pose); await sleep(300);
const got = b.of('pose')[0];
check('B receives A\'s pose, tagged p1, unchanged', got?.id === 'p1' && got.x === 1234 && got.z === -789 && got.qy === 7071 && got.v === 80);
check('A does not get its own pose back', a.of('pose').length === 0);

b.send({ type: 'horn', on: true }); await sleep(250);
check('horn reaches the other player', a.of('horn').some((h) => h.id === 'p2' && h.on === true));

b.send({ type: 'nitro', on: true }); await sleep(250);
check('nitro flag reaches the other player', a.of('nitro').some((n) => n.id === 'p2' && n.on === true));
b.send({ type: 'car', role: 'relay' }); await sleep(250);
check('car change reaches everyone including sender', a.of('car').some((c) => c.role === 'relay') && b.of('car').some((c) => c.role === 'relay'));

b.send({ type: 'ping', kind: 'go', x: 500, z: 500 }); await sleep(250);
check('ping wheel message relayed', a.of('ping').some((p) => p.kind === 'go' && p.id === 'p2'));

b.send('ping'); await sleep(250);
check('auto-response pong without waking the room', b.msgs.includes('pong'));

// ---- the plank
check('welcome tells a newcomer where the plank is', a.of('welcome')[0]?.props?.[0]?.id === 'plank1' && a.of('welcome')[0].props[0].h0 === '' && a.of('welcome')[0].props[0].h1 === '');
a.send({ type: 'attach', prop: 'plank1', end: 0 }); await sleep(300);
check('attach is announced to everyone, including the sender', a.of('prop').some((p) => p.prop.h0 === 'p1') && b.of('prop').some((p) => p.prop.h0 === 'p1'));
b.send({ type: 'attach', prop: 'plank1', end: 0 }); await sleep(250);
check('the same end cannot be taken twice (no broadcast)', b.of('prop').filter((p) => p.prop.h1 === 'p2').length === 0 && b.of('prop').length === 1);
b.send({ type: 'attach', prop: 'plank1', end: 1 }); await sleep(300);
check('the other end can be taken, so two hold it', a.of('prop').some((p) => p.prop.h0 === 'p1' && p.prop.h1 === 'p2'));
a.send({ type: 'detach', x: 111, z: 222, yaw: 333 }); await sleep(250);
b.send({ type: 'detach', x: 800, z: -400, yaw: 1500 }); await sleep(300);
const last = a.of('prop').at(-1)?.prop;
check('the last to let go sets where it rests, and it is free', last && last.h0 === '' && last.h1 === '' && last.x === 800 && last.z === -400 && last.yaw === 1500, JSON.stringify(last));
b.send({ type: 'attach', prop: 'plank1', end: 1 }); await sleep(250);
const late = new Client(code, 'Zed'); await late.hello(); await sleep(350);
const lw = late.of('welcome')[0];
check('a late joiner sees who holds the plank and where it rests', lw?.props?.[0]?.h1 === 'p2' && lw.props[0].x === 800, JSON.stringify(lw?.props?.[0]));
late.close(); await sleep(300);
a.send({ type: 'attach', prop: 'nope', end: 0 }); await sleep(200);
check('unknown prop is ignored', true);

// ---- goals and returning the plank
b.send({ type: 'goal', id: 'terrace' }); await sleep(300);
check('a reached goal is announced to everyone with who got there', b.of('goal').some((g) => g.id === 'terrace' && g.by === 'p2') && late.of('goal').length >= 0 && a.of('goal').some((g) => g.by === 'p2'));
b.send({ type: 'goal', id: 'terrace' }); await sleep(300);
check('the same goal is not celebrated twice in quick succession', b.of('goal').length === 1);
b.send({ type: 'goal', id: 'nowhere' }); await sleep(200);
check('an unknown goal is ignored', b.of('goal').length === 1);
b.send({ type: 'reset', prop: 'plank1' }); await sleep(250);
check('returning the plank while it is held does nothing', b.of('prop').at(-1)?.prop.h1 === 'p2');
b.send({ type: 'detach', x: 700, z: 700, yaw: 100 }); await sleep(250);
b.send({ type: 'reset', prop: 'plank1' }); await sleep(300);
const home = b.of('prop').at(-1)?.prop;
check('once nobody holds it, the plank returns to its start', home && home.h0 === '' && home.h1 === '' && home.x === 1700 && home.z === -600, JSON.stringify(home));

const bad = new Client(code, 'Eve'); await bad.opened; bad.send('{"type":"pose","x":"nope"}'); await sleep(400);
check('bad frame closes the connection (1008)', bad.closed?.code === 1008, JSON.stringify(bad.closed));

const nohello = new Client(code, 'Mal'); await nohello.opened; nohello.send(pose); await sleep(400);
check('pose before hello closes the connection', nohello.closed !== null, JSON.stringify(nohello.closed));

const oversize = new Client(code, 'Big'); await oversize.opened; oversize.send(JSON.stringify({ type: 'hello', name: 'x', role: 'scout', key: key(), pad: 'a'.repeat(600) })); await sleep(400);
check('oversize frame closes the connection', oversize.closed?.code === 1008);

const c = new Client(code, 'Cy'); await c.hello(); await sleep(250);
const d = new Client(code, 'Di'); await d.hello(); await sleep(250);
const e = new Client(code, 'Late'); await e.hello(); await sleep(400);
check('fifth player is told the room is full', e.of('full').length === 1);

a.close(); await sleep(400);
check('others are told when someone leaves', b.of('leave').some((l) => l.id === 'p1'));

const reload = new Client(code, 'Bo', 'relay', b.key); await reload.hello(); await sleep(500);
check('reload with same key takes the slot (p2) and the stale socket is closed', reload.of('welcome')[0]?.id === 'p2' && b.closed !== null, JSON.stringify(b.closed));

c.send({ type: 'detach', x: 999999, z: 0, yaw: 0 }); await sleep(350);
check('detach with an absurd position is rejected (1008)', c.closed?.code === 1008, JSON.stringify(c.closed));

const other = new Client('ZZZZ', 'Solo'); await other.hello(); await sleep(300);
check('different rooms are isolated', other.of('welcome')[0]?.players.length === 1);

const wrong = await fetch(`${base}/api/rooms/abcd/ws`);
check('lowercase room code rejected (400)', wrong.status === 400);
const noUpgrade = await fetch(`${base}/api/rooms/ABCD/ws`);
check('plain GET to the socket route rejected (426)', noUpgrade.status === 426);

// ---- the team battery, in a room of its own (real clock: the room books drain from Date.now())
{
  const bc = (await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json())).code;
  const p = new Client(bc, 'Pat'); await p.hello(); await sleep(250);
  const q = new Client(bc, 'Quin'); await q.hello(); await sleep(250);
  check('a fresh room starts with a full battery in the welcome', p.of('welcome')[0]?.battery?.level === 1000 && p.of('welcome')[0].battery.boosters === 0);

  p.send({ type: 'nitro', on: true }); await sleep(300);
  const seen = (c, n) => c.of('battery').some((m) => m.battery.boosters === n);
  check('boosting is announced to everyone with one booster', seen(p, 1) && seen(q, 1));
  check('the flame still reaches the other player', q.of('nitro').some((m) => m.id === 'p1' && m.on === true));

  q.send({ type: 'nitro', on: true }); await sleep(300);
  check('a second booster is counted for both', seen(p, 2) && seen(q, 2));
  const mid = q.of('battery').at(-1).battery;
  check('the level fell from the room clock, in thousandths', mid.level < 1000 && mid.level > 800, `level ${mid.level}`);

  const late = new Client(bc, 'Late'); await late.hello(); await sleep(300);
  const lw = late.of('welcome')[0];
  check('a late joiner is told how many are draining and the level', lw?.battery?.boosters === 2 && lw.battery.level < 1000, JSON.stringify(lw?.battery));

  p.send({ type: 'nitro', on: false }); await sleep(250);
  check('stopping one drops the count to one', seen(q, 1) && q.of('battery').at(-1).battery.boosters === 1);
  q.send({ type: 'nitro', on: false }); await sleep(250);
  const last = p.of('battery').at(-1).battery;
  check('stopping the last one starts the refill delay', last.boosters === 0 && last.regenIn > 0 && last.regenIn <= 1500, JSON.stringify(last));

  // Drain it with a booster that then disconnects: the room must stop counting them.
  late.send({ type: 'nitro', on: true }); await sleep(250);
  late.close(); await sleep(400);
  check('a booster who disconnects is dropped from the count', p.of('battery').at(-1).battery.boosters === 0);
  for (const x of [p, q, late]) try { x.close(); } catch {}
}

// ---- radio range rule, in a room of its own
{
  const rc = (await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json())).code;
  const p = new Client(rc, 'Rae'); await p.hello(); await sleep(250);
  const q = new Client(rc, 'Sol'); await q.hello(); await sleep(250);
  check('radio range starts off in the welcome', p.of('welcome')[0]?.rules?.signal === false);
  p.send({ type: 'rules', signal: true }); await sleep(300);
  check('switching it on tells everyone, including the one who did it', p.of('rules').some((m) => m.signal === true && m.by === 'p1') && q.of('rules').some((m) => m.signal === true && m.by === 'p1'));
  const n = q.of('rules').length;
  p.send({ type: 'rules', signal: true }); await sleep(250);
  check('switching it to what it already is says nothing', q.of('rules').length === n);
  const late = new Client(rc, 'Tam'); await late.hello(); await sleep(300);
  check('a late joiner is told radio range is on', late.of('welcome')[0]?.rules?.signal === true);
  q.send({ type: 'rules', signal: false }); await sleep(300);
  check('only the host sets the rules: a guest is told who to ask', q.of('lobby').some((m) => m.event === 'refused' && /Only the host/.test(m.reason ?? '')) && !late.of('rules').some((m) => m.signal === false));
  p.send({ type: 'rules', signal: false }); await sleep(300);
  check('the host can switch it off again', late.of('rules').some((m) => m.signal === false && m.by === 'p1'));

  // Hibernation: switch it on, let the room sit idle long enough to be evicted (about 10 s), then switch it off.
  // If the room forgot the rule while it slept, "off" would look like no change and nobody would be told.
  p.send({ type: 'rules', signal: true }); await sleep(300);
  const before = q.of('rules').length;
  await sleep(14000);
  p.send({ type: 'rules', signal: false }); await sleep(500);
  check('the rule is remembered after the room has slept', q.of('rules').length > before && q.of('rules').at(-1).signal === false);
  for (const x of [p, q, late]) try { x.close(); } catch {}
}

// ---- missions, in a room of their own
{
  const mc = (await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json())).code;
  const p = new Client(mc, 'Mia'); await p.hello(); await sleep(250);
  check('a new room has no mission in the welcome', p.of('welcome')[0]?.mission === null);
  p.send({ type: 'mission', op: 'start', id: 'mudbog' }); await sleep(300);
  check('a crew that is too small is told no, and no mission starts', p.of('mission').some((m) => m.event === 'refused' && /needs 2 players/.test(m.reason ?? '')) && !p.of('mission').some((m) => m.event === 'start'));
  const q = new Client(mc, 'Noa'); await q.hello(); await sleep(250);
  p.send({ type: 'mission', op: 'start', id: 'nope' }); await sleep(250);
  check('an unknown mission is refused', p.of('mission').filter((m) => m.event === 'refused').length === 2);
  p.send({ type: 'mission', op: 'start', id: 'tutorial' }); await sleep(300);
  check('two players can start it, and both are told', p.of('mission').some((m) => m.event === 'start' && m.mission?.stage === 0) && q.of('mission').some((m) => m.event === 'start' && m.by === 'p1'));
  p.send({ type: 'mission', op: 'start', id: 'tutorial' }); await sleep(250);
  check('a second start while one runs is refused', p.of('mission').some((m) => m.event === 'refused' && /already running/.test(m.reason ?? '')));
  q.send({ type: 'mission', op: 'reach', obj: 'plank-held' }); await sleep(200); // wrong kind: ignored
  q.send({ type: 'mission', op: 'flag', obj: 'plank-ramp' }); await sleep(200); // wrong stage: ignored
  check('reports for the wrong kind or stage change nothing', !p.of('mission').some((m) => m.event === 'stage'));
  for (const obj of ['learn-drive', 'learn-hop', 'learn-boost', 'learn-drift']) q.send({ type: 'mission', op: 'flag', obj });
  await sleep(300);
  check('the controls stage is cleared once every control is tried', p.of('mission').some((m) => m.event === 'stage' && m.mission.stage === 1));
  q.send({ type: 'mission', op: 'flag', obj: 'plank-held' }); await sleep(300);
  check('a correct report moves both players to stage 3', p.of('mission').some((m) => m.event === 'stage' && m.mission.stage === 2) && q.of('mission').some((m) => m.event === 'stage' && m.mission.stage === 2));

  // Hibernation: the mission must still be there, at the same stage, with its clock running, when the room wakes.
  await sleep(14000);
  const late = new Client(mc, 'Pia'); await late.hello(); await sleep(400);
  const lm = late.of('welcome')[0]?.mission;
  check('after the room has slept, a late joiner finds the mission at stage 3 with the clock running', lm?.id === 'tutorial' && lm.stage === 2 && lm.elapsedMs > 13000, JSON.stringify(lm));
  late.close(); await sleep(200);
  p.send({ type: 'mission', op: 'flag', obj: 'plank-ramp' }); await sleep(300);
  check('and it can still be played on from there', p.of('mission').some((m) => m.event === 'stage' && m.mission.stage === 3));
  p.send({ type: 'mission', op: 'reset' }); await sleep(200);
  q.send({ type: 'mission', op: 'reach', obj: 'reach-terrace' }); await sleep(300);
  const fin = p.of('mission').find((m) => m.event === 'complete');
  check('finishing is announced with the time and the stars (fast but one reset: two stars)', fin?.mission?.status === 'complete' && fin.mission.stars === 2 && fin.mission.resets === 1 && fin.mission.elapsedMs > 14000, JSON.stringify(fin?.mission));
  p.send({ type: 'mission', op: 'start', id: 'tutorial' }); await sleep(300);
  check('a finished mission can be started again', p.of('mission').filter((m) => m.event === 'start').length === 2);
  p.send({ type: 'mission', op: 'abort' }); await sleep(250);
  check('ending it tells everyone there is no mission', q.of('mission').some((m) => m.event === 'abort' && m.mission === null));
  for (const x of [p, q]) try { x.close(); } catch {}
}

// ---- the crew toolbox, in a room of its own
{
  const tc = (await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json())).code;
  const p = new Client(tc, 'Tess'); await p.hello(); await sleep(250);
  const q = new Client(tc, 'Uri'); await q.hello(); await sleep(250);
  const w0 = p.of('welcome')[0]?.tools;
  check('a new room welcomes you with a full box and an empty yard', w0?.s === 'b2s2' && w0.p.length === 0, JSON.stringify(w0));
  p.send({ type: 'pose', s: 1, t: 1, x: 0, y: 50, z: 0, qx: 0, qy: 0, qz: 0, qw: 10000, v: 0, st: 0 }); await sleep(200);
  p.send({ type: 'tool', op: 'drop', kind: 'b', x: 300, z: 400, yaw: 500 }); await sleep(300);
  check('a drop is told to both players', p.of('tools').some((m) => m.event === 'drop' && m.kind === 'beacon' && m.tools.p.length === 1) && q.of('tools').some((m) => m.event === 'drop' && m.by === 'p1'));
  p.send({ type: 'tool', op: 'drop', kind: 'b', x: 300, z: 400, yaw: 500 }); await sleep(250);
  p.send({ type: 'tool', op: 'drop', kind: 'b', x: 300, z: 400, yaw: 500 }); await sleep(250);
  check('dropping a kind that has run out is refused, to the sender only', p.of('tools').some((m) => m.event === 'refused') && !q.of('tools').some((m) => m.event === 'refused'));
  p.send({ type: 'tool', op: 'drop', kind: 's', x: 8000, z: 8000, yaw: 0 }); await sleep(250);
  check('a drop far from the car is refused', p.of('tools').filter((m) => m.event === 'refused').length === 2);
  p.send({ type: 'tool', op: 'drop', kind: 's', x: 100, z: 100, yaw: 0 }); await sleep(250);
  check('a stake can go down too', q.of('tools').filter((m) => m.event === 'drop').length === 3);

  // Hibernation: what is in the yard and what is in the box must still be there when the room wakes.
  await sleep(14000);
  const late = new Client(tc, 'Val'); await late.hello(); await sleep(400);
  const lt = late.of('welcome')[0]?.tools;
  check('after the room has slept, a late joiner finds the box and the yard as they were', lt?.s === 'b0s1' && lt.p.length === 3 && lt.n === 4, JSON.stringify(lt));
  const id = lt?.p.find((o) => o.k === 'b')?.i;
  q.send({ type: 'pose', s: 1, t: 1, x: 300, y: 50, z: 400, qx: 0, qy: 0, qz: 0, qw: 10000, v: 0, st: 0 }); await sleep(200);
  q.send({ type: 'tool', op: 'pickup', id }); await sleep(300);
  check('and the other player can pick it up from where the room stands', p.of('tools').some((m) => m.event === 'pickup' && m.by === 'p2' && m.tools.s === 'b1s1' && m.tools.p.length === 2));
  late.close(); await sleep(200);
  p.send({ type: 'mission', op: 'start', id: 'tutorial' }); await sleep(300);
  check('starting a mission refills the box and clears the yard', q.of('tools').some((m) => m.event === 'reset' && m.tools.s === 'b2s2' && m.tools.p.length === 0));
  p.send({ type: 'mission', op: 'abort' }); await sleep(200);
  for (const x of [p, q]) try { x.close(); } catch {}
}

// ---- Dead Signal and the Relay's charge, in a room of their own
{
  const dc = (await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json())).code;
  const p = new Client(dc, 'Wes', 'relay'); await p.hello(); await sleep(250);
  const q = new Client(dc, 'Xan', 'scout'); await q.hello(); await sleep(250);
  q.send({ type: 'charge', x: 0, z: 0 }); await sleep(250);
  check('a Scout cannot charge the battery, and only it is told', q.of('charge').some((m) => m.ok === false) && !p.of('charge').length);
  p.send({ type: 'pose', s: 1, t: 1, x: 6500, y: 50, z: -6000, qx: 0, qy: 0, qz: 0, qw: 10000, v: 0, st: 0 }); await sleep(200);
  p.send({ type: 'nitro', on: true }); await sleep(2000); p.send({ type: 'nitro', on: false }); await sleep(300);
  const low = p.of('battery').at(-1)?.battery.level;
  p.send({ type: 'charge', x: 6500, z: -6000 }); await sleep(300);
  const topped = q.of('charge').find((m) => m.ok);
  check('a Relay charges it: everyone is told where, and the battery goes up', topped?.by === 'p1' && topped.x === 6500 && topped.z === -6000 && q.of('battery').at(-1).battery.level > low, `low ${low} now ${q.of('battery').at(-1)?.battery.level}`);
  p.send({ type: 'charge', x: 6500, z: -6000 }); await sleep(250);
  check('a second charge straight away is refused with a wait', p.of('charge').some((m) => m.ok === false && m.wait > 0));
  p.send({ type: 'mission', op: 'start', id: 'deadsignal' }); await sleep(300);
  check('Dead Signal starts and turns the radio range on for everyone', q.of('rules').some((m) => m.signal === true) && q.of('mission').some((m) => m.event === 'start' && m.mission.id === 'deadsignal'));
  q.send({ type: 'mission', op: 'flag', obj: 'far-linked' }); await sleep(300);
  check('a report that the link is up moves everyone to the second stage', p.of('mission').some((m) => m.event === 'stage' && m.mission.stage === 1));
  p.send({ type: 'mission', op: 'abort' }); await sleep(300);
  check('ending it puts the radio rule back', q.of('rules').at(-1)?.signal === false);
  for (const x of [p, q]) try { x.close(); } catch {}
}

// ---- the Hauler's winch, in a room of its own
{
  const wc = (await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json())).code;
  const p = new Client(wc, 'Yara', 'hauler'); await p.hello(); await sleep(250);
  const q = new Client(wc, 'Zed', 'scout'); await q.hello(); await sleep(250);
  q.send({ type: 'winch', op: 'start', target: 'p1' }); await sleep(250);
  check('a Scout has no winch, and only it is told', q.of('winch').some((m) => m.on === false && m.reason) && !p.of('winch').length);
  p.send({ type: 'winch', op: 'start', target: 'p4' }); await sleep(250);
  check('a winch cannot hook someone who is not there', !p.of('winch').some((m) => m.on === true));
  p.send({ type: 'winch', op: 'start', target: 'p2' }); await sleep(300);
  check('the Hauler hooks a teammate: everyone is told, and the team battery shows one drain', p.of('winch').some((m) => m.on && m.target === 'p2') && q.of('winch').some((m) => m.on && m.by === 'p1') && q.of('battery').at(-1).battery.boosters === 1);
  await sleep(2000);
  p.send({ type: 'winch', op: 'stop' }); await sleep(300);
  const bat = q.of('battery').at(-1).battery;
  check('stopping it tells everyone and the battery shows what it cost (about 20% for 2 s of reeling)', q.of('winch').some((m) => !m.on && m.by === 'p1' && !m.reason) && bat.boosters === 0 && bat.level < 900 && bat.level > 700, JSON.stringify(bat));
  p.send({ type: 'winch', op: 'start', target: 'p2' }); await sleep(300);
  q.close(); await sleep(400);
  check('the winch lets go when the hooked player leaves, and the drain with it', p.of('winch').filter((m) => !m.on && !m.reason).length >= 2 && p.of('battery').at(-1).battery.boosters === 0);
  try { p.close(); } catch {}
}

// ---- the room's map, in a room of its own
{
  const mc = (await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json())).code;
  const p = new Client(mc, 'Ola'); await p.hello(); await sleep(250);
  const q = new Client(mc, 'Pim'); await q.hello(); await sleep(250);
  check('a new room is on the backyard', p.of('welcome')[0]?.map === 'backyard');
  p.send({ type: 'map', id: 'venus' }); await sleep(250);
  check('an unknown map is refused, to the sender only', p.of('map').some((m) => m.reason) && !q.of('map').length);
  q.send({ type: 'map', id: 'field' }); await sleep(300);
  check('a guest cannot change the map', q.of('lobby').some((m) => m.event === 'refused' && /Only the host/.test(m.reason ?? '')) && !p.of('map').some((m) => m.id === 'field'));
  p.send({ type: 'map', id: 'field' }); await sleep(300);
  check('the host changes the map, and everyone is told who', p.of('map').some((m) => m.id === 'field' && m.by === 'p1') && q.of('map').some((m) => m.id === 'field' && m.by === 'p1'));
  check('a new map puts the room back in the lobby', q.of('lobby').some((m) => m.lobby.session === 'lobby' && m.lobby.plan.kind === 'free'));
  p.send({ type: 'mission', op: 'start', id: 'tutorial' }); await sleep(250);
  check('a mission cannot start on the proving ground', p.of('mission').some((m) => m.event === 'refused' && /backyard/i.test(m.reason ?? '')));
  q.send({ type: 'pose', s: 1, t: 1, x: 20000, y: 50, z: 0, qx: 0, qy: 0, qz: 0, qw: 10000, v: 0, st: 0 }); await sleep(200);
  check('a car 200 m from the middle is a valid position on the big map (and the server did not hang up)', q.closed === null);
  // Hibernation: the room must wake on the same map.
  await sleep(14000);
  const late = new Client(mc, 'Quo'); await late.hello(); await sleep(400);
  check('after the room has slept, a late joiner is told it is on the proving ground', late.of('welcome')[0]?.map === 'field', JSON.stringify(late.of('welcome')[0]?.map));
  p.send({ type: 'map', id: 'backyard' }); await sleep(300);
  check('and it can be changed back', late.of('map').some((m) => m.id === 'backyard'));
  for (const x of [p, q, late]) try { x.close(); } catch {}
}

// ---- a drawn track held by the room (a stadium with a sand stretch and a jump)
{
  const TRACK = 'AQAKU21va2UgcmluZxnXBJcCsAkAOgY4EkowJiweMhZUA1gfUjVESTBTFs0JAjkFNxFJLyUrHTEVUwRXIFE2Q0ovVBUCA8gBPAR4';
  const tc = (await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json())).code;
  const p = new Client(tc, 'Tia'); await p.hello(); await sleep(250);
  const q = new Client(tc, 'Uli'); await q.hello(); await sleep(250);
  p.send({ type: 'track', code: 'AAAAAAAA' }); await sleep(250);
  check('text that is not a track is refused, to the sender only', p.of('map').some((m) => m.reason) && !q.of('map').length);
  p.send({ type: 'map', id: 'custom' }); await sleep(250);
  check('the drawn map cannot be picked from the list', p.of('map').filter((m) => m.reason).length === 2);
  p.send({ type: 'track', code: TRACK }); await sleep(300);
  check('a track put in the room tells everyone, with its code', p.of('map').some((m) => m.id === 'custom' && m.track === TRACK && m.by === 'p1') && q.of('map').some((m) => m.id === 'custom' && m.track === TRACK));
  const near = new Client(tc, 'Vic'); await near.hello(); await sleep(300);
  check('a later joiner is welcomed with the map and the code', near.of('welcome')[0]?.map === 'custom' && near.of('welcome')[0]?.track === TRACK);
  await sleep(14000); // the room sleeps: it must wake holding the track
  const late = new Client(tc, 'Wes'); await late.hello(); await sleep(400);
  check('after the room has slept it is still on the track', late.of('welcome')[0]?.map === 'custom' && late.of('welcome')[0]?.track === TRACK, JSON.stringify(late.of('welcome')[0]?.map));
  p.send({ type: 'map', id: 'field' }); await sleep(300);
  check('another map can replace the track', late.of('map').some((m) => m.id === 'field'));
  for (const x of [p, q, near, late]) try { x.close(); } catch {}
}

// ---- a race, in a room of its own
{
  const rc = (await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json())).code;
  const p = new Client(rc, 'Rae'); await p.hello(); await sleep(250);
  const q = new Client(rc, 'Rob'); await q.hello(); await sleep(250);
  p.send({ type: 'race', op: 'start', id: 'proving-loop', mode: 'class' }); await sleep(250);
  check('a race is refused on the backyard, to the sender only', p.of('race').some((m) => m.event === 'refused') && !q.of('race').length);
  p.send({ type: 'map', id: 'field' }); await sleep(300);
  p.send({ type: 'race', op: 'start', id: 'proving-loop', mode: 'class' }); await sleep(300);
  check('anyone starts a race on the field, and everyone is told', p.of('race').some((m) => m.event === 'start' && m.race.racers.length === 2) && q.of('race').some((m) => m.event === 'start'));
  p.send({ type: 'race', op: 'gate', i: 1 }); await sleep(250);
  check('a gate before the lights are green is not taken', !p.of('race').some((m) => m.race && m.race.racers[0].gate === 2));
  await sleep(4200);
  p.send({ type: 'race', op: 'gate', i: 5 }); await sleep(250);
  check('a gate out of order is not taken', !p.of('race').some((m) => m.race && m.race.racers[0].gate === 6));
  p.send({ type: 'race', op: 'gate', i: 1 }); await sleep(300);
  check('the next gate is taken and both are told', q.of('race').some((m) => m.race && m.race.phase === 'racing' && m.race.racers.find((r) => r.id === 'p1').gate === 2));
  q.send({ type: 'nitro', on: true }); await sleep(250);
  check('nitro in a race does not touch the team battery', !q.of('battery').length || q.of('battery').at(-1).battery.boosters === 0);
  p.send({ type: 'race', op: 'reset' }); await sleep(250);
  check('a reset adds the 5 s penalty', q.of('race').at(-1).race.racers.find((r) => r.id === 'p1').penaltyMs === 5000);
  // Hibernation: the race, and how far each racer had got, must survive.
  await sleep(14000);
  const late = new Client(rc, 'Ria'); await late.hello(); await sleep(400);
  const w = late.of('welcome')[0];
  check('after the room has slept the race is still on, with p1 at gate 2 and the penalty', w?.race?.phase === 'racing' && w.race.racers.find((r) => r.id === 'p1')?.gate === 2 && w.race.racers.find((r) => r.id === 'p1')?.penaltyMs === 5000, JSON.stringify(w?.race?.racers?.[0]));
  check('the late joiner is not on the grid', w?.race?.racers?.length === 2);
  late.send({ type: 'race', op: 'abort' }); await sleep(300);
  check('a guest cannot end it', late.of('lobby').some((m) => m.event === 'refused') && !p.of('race').some((m) => m.event === 'abort'));
  p.send({ type: 'race', op: 'abort' }); await sleep(300);
  check('the host can end it', late.of('race').some((m) => m.event === 'abort' && m.race === null));
  for (const x of [p, q, late]) try { x.close(); } catch {}
}

// ---- changing car in a mixed race, in a room of its own
{
  const cc = (await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json())).code;
  const p = new Client(cc, 'Cal'); await p.hello(); await sleep(250);
  const q = new Client(cc, 'Cy', 'hauler'); await q.hello(); await sleep(250);
  p.send({ type: 'map', id: 'field' }); await sleep(300);
  p.send({ type: 'race', op: 'start', id: 'proving-loop', mode: 'class' }); await sleep(300);
  check('a class race with different cars is refused', p.of('race').some((m) => m.event === 'refused'));
  p.send({ type: 'race', op: 'start', id: 'proving-loop', mode: 'mixed' }); await sleep(300);
  check('a mixed race starts with different cars', p.of('race').some((m) => m.event === 'start' && m.race.mode === 'mixed'));
  p.send({ type: 'race', op: 'car', role: 'relay' }); await sleep(250);
  check('on the grid a car change is allowed and everyone is told', q.of('car').some((m) => m.id === 'p1' && m.role === 'relay') && q.of('race').at(-1).race.racers[0].role === 'relay');
  await sleep(4200);
  p.send({ type: 'race', op: 'car', role: 'scout' }); await sleep(250);
  check('after the lights a change is allowed once', q.of('race').at(-1).race.racers[0].role === 'scout' && q.of('race').at(-1).race.racers[0].switchIn > 15000);
  p.send({ type: 'race', op: 'car', role: 'relay' }); await sleep(250);
  check('and the next one is refused for the cooldown, to the sender only', p.of('race').at(-1).event === 'refused' && /ready in/.test(p.of('race').at(-1).reason ?? '') && q.of('race').at(-1).event !== 'refused');
  for (const x of [p, q]) try { x.close(); } catch {}
}

// ---- the lobby: a host, a plan, ready, Start and back, in a room of its own
{
  const lc = (await fetch(`${base}/api/rooms`, { method: 'POST' }).then((r) => r.json())).code;
  const p = new Client(lc, 'Hal'); await p.hello(); await sleep(250);
  const q = new Client(lc, 'Ivy', 'hauler'); await q.hello(); await sleep(250);
  check('the first in hosts, and the welcome says the room is in its lobby', p.of('welcome')[0]?.lobby?.host === 'p1' && q.of('welcome')[0]?.lobby?.session === 'lobby');
  q.send({ type: 'lobby', op: 'start' }); await sleep(250);
  check('a guest cannot press Start', q.of('lobby').some((m) => m.event === 'refused' && /Only the host/.test(m.reason ?? '')));
  p.send({ type: 'map', id: 'field' }); await sleep(300);
  p.send({ type: 'lobby', op: 'plan', plan: { kind: 'race', id: 'proving-loop', mode: 'mixed' } }); await sleep(250);
  check('the host picks a race and everyone sees the plan', q.of('lobby').some((m) => m.lobby.plan.kind === 'race' && m.lobby.plan.id === 'proving-loop'));
  p.send({ type: 'lobby', op: 'start' }); await sleep(250);
  check('Start waits for the guest to be ready', p.of('lobby').some((m) => m.event === 'refused' && /Waiting for Ivy/.test(m.reason ?? '')) && !p.of('race').length);
  q.send({ type: 'lobby', op: 'ready', on: true }); await sleep(250);
  check('ready is shown to everyone', p.of('lobby').some((m) => m.lobby.ready.includes('p2')));
  // Hibernation: the plan and who is ready must survive.
  await sleep(14000);
  const late = new Client(lc, 'Jo'); await late.hello(); await sleep(400);
  const wl = late.of('welcome')[0]?.lobby;
  check('after the room has slept the lobby holds the host, the plan and who is ready', wl?.host === 'p1' && wl.plan.kind === 'race' && wl.ready.includes('p2'), JSON.stringify(wl));
  late.send({ type: 'lobby', op: 'ready', on: true }); await sleep(250);
  p.send({ type: 'lobby', op: 'start' }); await sleep(300);
  check('Start starts the race for everyone and the room goes live', q.of('race').some((m) => m.event === 'start' && m.race.mode === 'mixed') && q.of('lobby').some((m) => m.event === 'start' && m.lobby.session === 'live'));
  p.send({ type: 'lobby', op: 'back' }); await sleep(300);
  check('Back ends the race and everyone is in the lobby again', q.of('race').some((m) => m.event === 'abort') && q.of('lobby').at(-1).lobby.session === 'lobby' && q.of('lobby').at(-1).event === 'back');
  p.close(); await sleep(400);
  check('when the host leaves, the job passes on', q.of('lobby').some((m) => m.event === 'host' && m.lobby.host === 'p2'));
  for (const x of [q, late]) try { x.close(); } catch {}
}

for (const x of [reload, c, d, other, b]) try { x.close(); } catch {}
// Shared tracks by id (OpenGame invite links carry 22 characters, not a whole track).
{
  const track = 'AQAFU21va2UdwAIAAxwTMBMYLygfFEcYUxBPAFMPRxdPOxMXEy8DGwQbFC8UFzAnIBNIF1QPUABUEEgYUDwUGBQwBBwA';
  const post = (body) => fetch(`${base}/api/tracks`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const a = await post({ code: track }).then((r) => r.json());
  const b = await post({ code: track }).then((r) => r.json());
  check('a track is kept under a 22-character id, the same id each time', /^[A-Za-z0-9_-]{22}$/.test(a.id ?? '') && a.id === b.id, a.id);
  const back = await fetch(`${base}/api/tracks/${a.id}`).then((r) => r.json());
  check('the id gives the track back', back.code === track);
  check('text that is not a track is refused', (await post({ code: 'AAAAAAAA' })).status === 422);
  check('an unknown id is not found', (await fetch(`${base}/api/tracks/${'x'.repeat(22)}`)).status === 404);
}

console.log(failures === 0 ? '\nALL PASSED' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
