import * as THREE from 'three';
import { CARS, CAR_ORDER, cloneSpec, type CarRole, type CarSpec } from '../shared/cars';
import { fleetCars, fleetOf } from '../shared/fleets';
import { buildArenaDecor } from './render/arena-decor';
import { CrushController } from './game/crush';
import { Surface } from '../shared/surfaces';
import { generateTerrain } from '../shared/terrain';
import { MAPS, mapById, parseMapId, type MapDef } from '../shared/maps';
import { keyFor } from './keymap-store';
import { openGame } from './opengame';
import { followInvite, roomLink } from './share-links';
import { GhostCar, loadGhost, saveGhost } from './game/ghost';
import { GhostRecorder, fmtDelta, splitDelta } from '../shared/ghost';
import { bestTime, keepSharedTrack, loadDrawing, resolveOwnMap, resolveSharedMap, saveBest, type CustomMap } from './game/custom-track';
import { decodeDrawing, prepareShare } from '../shared/track-share';
import { TrackEditor } from './ui/track-editor';
import { generateBoulders } from '../shared/boulders';
import { sceneryFor } from '../shared/scenery';
import { obstaclesOf } from '../shared/rival-driver';
import { SceneryView } from './render/scenery';
import { createYardBodies } from './physics/yard-bodies';
import { createPhysicsWorld, FIXED_DT, initRapier, type PhysicsWorld } from './physics/world';
import { Vehicle } from './physics/vehicle';
import { RespawnHold, canRespawn, resetAction } from '../shared/reset';
import { buildBoulderMesh, buildTerrainMesh } from './render/terrain-mesh';
import { buildGrass } from './render/grass';
import { CarTransformer } from './render/car-transformer';
import { ChaseCam } from './render/chase-cam';
import { OrbitCam } from './render/orbit-cam';
import { BatteryView } from '../shared/battery';
import { RescueController } from './game/rescue';
import { MissionController } from './game/missions';
import { RaceController } from './game/race';
import { RivalPack, rivalLevel, setRivalLevel, RIVAL_LEVELS, type RivalLevel } from './game/rivals';
import { CarBar } from './game/car-bar';
import { renderCarThumbs } from './render/car-thumbs';
import { slotLabel } from '../shared/car-slots';
import { RacePanel } from './ui/race-panel';
import { RaceGates } from './render/race-gates';
import { TeamMarkers } from './ui/team-markers';
import { buildTrackDecor } from './render/track-decor';
import { trackById } from '../shared/tracks';
import { racesOn, raceById, registerRace, gridSlot, type RaceDef } from '../shared/races';
import { TestRun, clock } from '../shared/test-run';
import { ValidatedPrompt } from './ui/validated-prompt';
import { TestRunPanel } from './ui/test-run-panel';
import { FinishCard } from './ui/finish-card';
import { raceFromCode } from '../shared/custom-race';
import { NO_INPUT } from '../shared/driving';
import { MissionPanel } from './ui/mission-panel';
import { MISSIONS } from '../shared/missions';
import { isRampPose } from '../shared/tether';
import { SignalController } from './game/signal';
import { PerfPanel } from './ui/perf-panel';
import { AutoQualityController } from './game/auto-quality';
import { InputDevices } from './game/input';
import { createStage } from './render/stage';
import { runShowcase } from './game/showcase';
import { GameAudio } from './audio/game-audio';
import { AudioPanel } from './ui/audio-panel';
import { Hud } from './ui/hud';
import { CoopPanel, type PanelPlayer } from './ui/coop-panel';
import { RoomClient } from './net/room-client';
import { RemoteCar } from './net/remote-car';
import { TetherController } from './game/tether-controller';
import { PingController } from './game/pings';
import { buildTerrace } from './render/terrace';
import { Fireworks } from './render/fireworks';
import { GOALS, GOAL_COOLDOWN_MS, goalById, reached } from '../shared/goals';
import { ToolsController } from './game/tools';
import { DeadSignalController } from './game/deadsignal';
import { ScenarioWorld } from './game/scenario-world';
import { DrownController } from './game/drown';
import { deepPits } from '../shared/scenario';
import { WinchController } from './game/winch';
import { BotController } from './game/bot';
import { EffectsController } from './game/effects';
import { MudController } from './game/mud';
import { PlacedObjects } from './render/placed-objects';
import { ToolTiles } from './ui/tool-tiles';
import { hasLowRange } from '../shared/gear';
import { TOOL_KEYS } from '../shared/toolbox';
import { dequantizePose, nextPoseDelay, quantizePose } from '../shared/net/pose';
import { ROOM_CODE, type LobbyInfo, type PlayerInfo } from '../shared/net/protocol';
import { TunePanel } from './ui/tune-panel';
import { LAST_KEY, parseCar, parseMode, routeOf, type LastPlayed } from './app-route';
import { runTitleScene } from './game/title-scene';
import { TitleScreen } from './ui/title-screen';
import { LoadingScreen } from './ui/loading-screen';
import { PauseMenu } from './ui/pause-menu';
import { KeyHints } from './ui/key-hints';
import { LocalRoom } from './net/local-room';
import { crewRoles, crewSlot, parkedPose, reelStep, yawOfPose, CREW_NAMES, CREW_TIPS } from './game/crew';
import { CreateScreen } from './ui/create-screen';
import { addTrack, copyName } from './game/track-library';
import { CAM_DISTANCE, applyPageSettings, onSettings, settings as appSettings } from './settings';

const params = new URLSearchParams(location.search);

async function boot(): Promise<void> {
  onSettings(applyPageSettings); // larger text, on every screen
  const route = routeOf(params);
  // The front door: the live scene and the menu. Every choice there is a page load into the game.
  void openGame(); // on OpenGame: the page around the game, for invite links (nothing outside a frame)
  if (route === 'title') {
    const stage = createStage(params);
    const titleScene = runTitleScene(stage);
    new TitleScreen((query) => location.assign(`${location.pathname}${query}`), titleScene);
    // Opened from an OpenGame invite: on to the room, or the shared track.
    void followInvite((query) => location.replace(`${location.pathname}${query}`));
    return;
  }
  // Create: the player's tracks over the title scene (?editor), and the editor itself (?editor&edit), a page of its
  // own that needs neither the physics nor the 3D world.
  if (route === 'editor') {
    if (params.has('edit')) new TrackEditor().open();
    else {
      runTitleScene(createStage(params));
      new CreateScreen((query) => location.assign(`${location.pathname}${query}`)).focus();
    }
    return;
  }
  // A link to a track: keep the track for this tab and open it as the map.
  if (route === 'track') {
    const url = new URL(location.href);
    const ok = keepSharedTrack(params.get('track') ?? '');
    url.searchParams.delete('track');
    if (ok) {
      url.searchParams.set('map', 'custom');
      url.searchParams.set('src', 'shared');
    }
    location.replace(url);
    return;
  }
  if (route === 'showcase') {
    await initRapier();
    runShowcase(createStage(params), params);
    return;
  }
  const loading = new LoadingScreen();
  await loading.progress('Starting the physics', 0.08);
  await initRapier();
  const stage = createStage(params);
  const { scene, camera } = stage;
  // Which map this is. The room has the last word: joining a room on another map reloads into that map.
  let map: MapDef;
  let custom: CustomMap | null = null;
  /** The race on the drawn track, which the test run uses the gates of. */
  let customDef: RaceDef | null = null;
  if (params.get('map') === 'custom') {
    // A drawn track: the one a room or a link gave this tab, or else the player's own from their browser. With none
    // there is nothing to drive: back to the game for a shared one, to the editor for the player's own.
    const shared = params.get('src') === 'shared';
    custom = shared ? resolveSharedMap() : resolveOwnMap();
    if (!custom) {
      const url = new URL(location.href);
      url.searchParams.delete('map');
      url.searchParams.delete('src');
      location.replace(shared ? url : `${location.pathname}?editor`);
      return;
    }
    map = custom.map;
    // The race on this track, made from its code just as the room makes it: so the gates and pars are the same everywhere.
    customDef = raceFromCode(custom.code);
    if (customDef) registerRace(customDef);
  } else map = mapById(parseMapId(params.get('map')))!;
  /** The player's own drawing as a track others can drive too, if there is one (so the room can be offered it). */
  const ownDrawing = params.get('src') === 'shared' || !custom ? loadDrawing() : null;
  const own = custom && !ownDrawing && params.get('src') !== 'shared' ? { ok: true as const, code: custom.code } : ownDrawing ? prepareShare(ownDrawing) : null;
  loading.setMap(map.name);
  /** Free drive, or one lap against the clock. A drawn track always has its clock (the test run). */
  const mode = parseMode(params.get('mode'));
  /** A race against three rivals in a room in this tab (see game/rivals.ts). */
  const soloRace = mode === 'race';
  /** Remember this game for the Title's Continue: the map, the mode, the car. */
  const saveLast = (car: CarRole): void => {
    try {
      const last: LastPlayed = {
        map: map.id,
        name: map.name,
        ...(custom && params.get('src') === 'shared' ? { src: 'shared' as const } : {}),
        ...(mode === 'race' ? { mode: 'race' as const } : mode === 'trial' && !custom ? { mode: 'trial' as const } : {}),
        car,
      };
      localStorage.setItem(LAST_KEY, JSON.stringify(last));
    } catch {
      /* a private window: no Continue next time */
    }
  };
  await loading.progress('Shaping the ground', 0.25);
  const lunar = !!map.lunar;
  stage.setAtmosphere(lunar ? 'moon' : 'earth');
  const SPAWN = map.spawn;
  const SPAWN_YAW = map.spawn.yaw ?? 0;
  const terrain = generateTerrain(map.seed, map);
  camera.far = Math.max(400, map.size * 1.2);
  camera.updateProjectionMatrix();
  const boulders = map.features.boulders ? generateBoulders(terrain) : [];
  /** Reload into another map, keeping the room. */
  const loadMap = (id: string, src: 'shared' | 'own' = 'shared'): void => {
    const url = new URL(location.href);
    url.searchParams.set('map', id);
    if (id === 'custom' && src === 'shared') url.searchParams.set('src', 'shared');
    else url.searchParams.delete('src');
    location.assign(url);
  };
  /** A room or a friend put a drawn track in the room: keep it for this tab and reload into it. */
  const joinTrack = (code: string, who: string | null): boolean => {
    if (!keepSharedTrack(code)) return false;
    hud.toast('Loading the drawn track...', who ? `${who} changed the map` : 'The room is on a drawn track', 4000);
    window.setTimeout(() => loadMap('custom', 'shared'), who ? 600 : 0);
    return true;
  };
  await loading.progress('Building the world', 0.5);
  const trackDef = map.track ? trackById(map.track) : undefined;
  const scenery = sceneryFor(map, terrain, trackDef);
  const pw: PhysicsWorld = createPhysicsWorld(terrain, boulders, scenery.shapes);
  const yardBodies = map.id === 'backyard' ? createYardBodies(pw, terrain) : null;
  let terrainGroup = buildTerrainMesh(terrain, stage.renderer, params.get('terrain') !== 'live');
  const sceneryView = new SceneryView(scenery, terrain, yardBodies);
  scene.add(terrainGroup, buildBoulderMesh(boulders), sceneryView.group);
  if (trackDef) scene.add(buildTrackDecor(trackDef, terrain)); // the paint: edge lines, kerbs, the start line, the pit box
  const arenaDecor = map.monster ? buildArenaDecor(map.seed) : null; // the wall, the seats, the crowd, the big screen
  if (arenaDecor) scene.add(arenaDecor.group);
  await loading.progress('Growing the grass', 0.8);
  const grass = buildGrass(terrain, scenery.clearings);
  scene.add(grass.group);
  const terrace = buildTerrace();
  terrace.group.visible = map.features.terrace;
  scene.add(terrace.group);
  const fireworks = new Fireworks(scene);
  let celebrateUntil = 0;

  const chase = new ChaseCam(camera, terrain);
  const orbit = new OrbitCam(camera, terrain, stage.renderer.domElement);
  const autoQ = new AutoQualityController(stage, grass);
  const perf = new PerfPanel(stage, grass, autoQ, params.has('perf'));
  const input = new InputDevices();

  // Browsers only start audio after a gesture, so unlock on the first key, click or touch.
  const audio = new GameAudio();
  audio.setVacuum(lunar);
  audio.setCrowd(!!map.monster);
  let audioPanel!: AudioPanel; // its sliders live in the pause menu, made with it below
  const unlock = (): void => audio.unlock();
  for (const ev of ['keydown', 'pointerdown', 'touchstart'] as const) addEventListener(ev, unlock, { passive: true });

  const specs: Record<CarRole, CarSpec> = {
    // On the Moon the cars are the lunar rovers, in the arena the monster trucks: always the same four roles.
    scout: cloneSpec(fleetCars(fleetOf(map)).scout),
    hauler: cloneSpec(fleetCars(fleetOf(map)).hauler),
    relay: cloneSpec(fleetCars(fleetOf(map)).relay),
    f1: cloneSpec(fleetCars(fleetOf(map)).f1),
  };
  let role: CarRole = 'scout';
  let vehicle: Vehicle;
  let xform: CarTransformer;
  let gravity = terrain.gravity ?? 9.81;
  /** The team battery as this player sees it. Only used in a room; alone, nitro uses a personal tank. */
  const battery = new BatteryView();
  const nitroSource = (): { level: number; locked: boolean } | null => {
    if (net.status !== 'on' || !battery.known) return null;
    if (raceCtl.active) return null; // a race: everyone has their own tank
    const b = battery.at(performance.now());
    return { level: b.level, locked: b.locked };
  };

  /** Put a fresh car at a spot, upright and still. Used for the first spawn, resets and teleports. */
  const spawn = (r: CarRole, x: number, z: number, yaw: number): void => {
    if (vehicle) vehicle.dispose();
    const changed = role !== r;
    role = r;
    if (changed) net.sendCar(r);
    vehicle = new Vehicle(pw, specs[r], x, z, yaw);
    vehicle.nitroSource = nitroSource;
    signal?.reset(); // a teleport or reset: forget old inputs
    rescue?.reset();
    drown?.reset();
    if (xform) xform.reset(specs[r]);
    else {
      xform = new CarTransformer(scene, specs[r]);
      xform.onStart = () => audio.transform();
    }
    chase.snap();
    tune?.show(specs[r]);
  };

  /** A new crew room: park the rest of the crew on the patio beside us. */
  const setupCrew = (): void => {
    const room = net.localRoom;
    if (!room || room.crewList().length) return;
    const me = vehicle.body.translation();
    crewRoles(role).forEach((r, i) => {
      const at = crewSlot(me, SPAWN_YAW, i);
      room.addCrew(CREW_NAMES[r], r, quantizePose(parkedPose(r, at.x, terrain.heightAt(at.x, at.z), at.z, SPAWN_YAW), 0, performance.now()));
    });
  };
  /** With a crew: take the seat of the crew car of this kind, where it is parked. False when there is none. */
  const hopToRole = (r: CarRole): boolean => {
    const room = net.localRoom;
    const c = room?.crewList().find((m) => m.role === r);
    const f = c ? room!.frameOf(c.id) : null;
    if (!c || !f) return false;
    const to = dequantizePose(f);
    const t = vehicle.body.translation();
    const q = vehicle.body.rotation();
    if (!net.hop(c.id, { x: t.x, y: t.y, z: t.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w, v: 0, steer: 0 })) return false;
    spawn(r, to.x, to.z, yawOfPose(to));
    forcePose = true;
    hud.toast(`In the ${CREW_NAMES[r]}`, 'Your last car stays parked where you left it. 1, 2, 3 hop between the crew.', 2600);
    return true;
  };

  /** Change car where you are: same speed, spin and steering, with the transformation animation. */
  const switchCar = (r: CarRole): void => {
    if (r === role) return;
    if (hopToRole(r)) return; // with a crew, the number keys take you to that crew car
    if (raceCtl.active && raceCtl.isRacer) {
      // A class race is one kind of car; a mixed race allows a change, with a cooldown the room also checks.
      const c = raceCtl.checkSwitch(r, performance.now());
      if (!c.ok) {
        hud.toast('No car change', c.reason, 2400);
        return;
      }
      raceCtl.requestCar(r);
    }
    doSwitchCar(r);
    // A time trial's best is kept per car, so a lap must be driven in one car: a change starts the lap again.
    if (builtInTrial && testRun && testRun.startedAt !== null && !testRun.finished) {
      restartTrial();
      hud.toast('Time trial restarted', 'A lap counts for the car that drives all of it.', 2600);
    }
    trackBest = recordKey() ? bestTime(recordKey()!) : null;
  };
  const doSwitchCar = (r: CarRole): void => {
    const v = vehicle.body.linvel();
    vehicle = Vehicle.transformFrom(pw, vehicle, specs[r]);
    role = r;
    net.sendCar(r);
    xform.transformTo(specs[r], { x: v.x, z: v.z });
    tune?.show(specs[r]);
    saveLast(r);
  };

  const respawnInPlace = (): void => {
    const t = vehicle.body.translation();
    const q = vehicle.body.rotation();
    const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
    spawn(role, t.x, t.z, yaw);
  };

  const tune = params.has('tune')
    ? new TunePanel(
        (spec) => {
          specs[role] = spec;
          respawnInPlace();
        },
        () => gravity,
        (g) => {
          gravity = g;
          pw.world.gravity = { x: 0, y: -g, z: 0 };
        },
      )
    : null;

  const hud = new Hud(fleetOf(map) !== 'earth' ? { scout: specs.scout.label, hauler: specs.hauler.label, relay: specs.relay.label, f1: specs.f1.label } : undefined);

  // ---- Multiplayer: every browser drives its own car; the room just relays poses.
  const remotes = new Map<string, RemoteCar>();
  const roster = new Map<string, PlayerInfo>();
  let forcePose = false; // re-announce ourselves when someone joins, so parked cars appear
  let lastPoseAt = 0;
  let stillForMs = 0;
  let hornSent = false;
  let nitroSent = false;
  let wasBoosting = false;

  /** Radio range: shared by the whole room, local when playing alone. */
  let signalRule = false;
  /** How the room stands (host, lobby or playing, plan, ready), or null when not in a room. */
  let lobbyInfo: LobbyInfo | null = null;
  /** "Proving Loop: Ada won", shown in the lobby after a race. */
  let lastRace: string | undefined;
  const isHost = (): boolean => net.status === 'on' && !!lobbyInfo && lobbyInfo.host === net.selfId;
  const refreshPanel = (): void => {
    const players: PanelPlayer[] = [...roster.values()].map((p) => ({ ...p, self: p.id === net.selfId, rtt: p.id === net.selfId ? net.rttMs : 0 }));
    panel.render({
      status: net.status,
      code: net.code,
      max: 4,
      players,
      lag: net.lagMs,
      signal: signalRule,
      crew: net.isLocal,
      ...(soloRace ? { solo: 'Race vs 3 rivals' } : {}),
      map: { list: [...MAPS.map((m) => ({ id: m.id, name: m.name })), ...(custom ? [{ id: 'custom', name: map.name }] : [])], current: map.id, ownTrack: !!own?.ok && own.code !== custom?.code, copyable: !!custom && !ownTrack },
      races: racesOn(map.id).length ? { list: racesOn(map.id).map((r) => ({ id: r.id, name: r.name, laps: r.laps })) } : undefined,
      missions: !map.features.missions ? undefined : { list: MISSIONS.map((m) => ({ id: m.id, name: m.name, minPlayers: m.minPlayers })) },
      lobby: lobbyInfo ?? undefined,
      lastRace,
    });
  };
  const addRemote = (p: PlayerInfo): void => {
    roster.set(p.id, p);
    if (p.id === net.selfId) return;
    const existing = remotes.get(p.id);
    if (existing) existing.setRole(p.role);
    else {
      const rc = new RemoteCar(scene, pw, p, specs);
      rc.onTransform = () => {
        const to = rc.position.clone().sub(camera.position);
        const d = to.length();
        const dir = new THREE.Vector3();
        camera.getWorldDirection(dir);
        const right = new THREE.Vector3().crossVectors(dir, camera.up).normalize();
        audio.transform(1 / (1 + d / 16), d > 0.01 ? to.normalize().dot(right) : 0);
      };
      remotes.set(p.id, rc);
    }
  };
  const net: RoomClient = new RoomClient(
    {
      welcome(id, code, list, props, bat, rules, mission, toolsInfo, roomMap, race, roomTrack) {
        tether.onWelcome(props);
        toolsCtl.receive(toolsInfo);
        // The room decides the map. Alone in a new room we set it to ours; otherwise we load the room's.
        // A drawn track is told apart by its code: two players' tracks are both the 'custom' map.
        const elsewhere = roomMap === 'custom' ? !!roomTrack && roomTrack !== custom?.code : !!roomMap && roomMap !== map.id;
        if (elsewhere) {
          if (list.length <= 1) {
            if (custom && (!ownTrack || bestTime(custom.code) !== null)) net.sendTrack(custom.code);
            else if (custom) {
              // Your own track that has not been driven to the end does not go in a room: the room's map stays, so go to it.
              hud.toast('Drive your track to the end first', 'A track goes in a room once you have finished a lap of it.', 5000);
              loadMap(roomMap ?? 'backyard');
            } else net.sendMap(map.id);
          } else if (roomMap === 'custom') {
            if (!joinTrack(roomTrack!, null)) hud.toast('Cannot load the room\'s track', 'It is not a track this game can read.', 4000);
          } else {
            hud.toast(`Loading ${mapById(roomMap)?.name ?? roomMap}...`, 'The room is on another map', 4000);
            loadMap(roomMap!);
          }
        }
        missions.onWelcome(mission, performance.now());
        raceCtl.onWelcome(race, performance.now());
        applySignalRule(rules?.signal ?? false);
        if (bat) battery.receive(bat, performance.now());
        else battery.reset();
        roster.clear();
        for (const r of remotes.values()) r.dispose();
        remotes.clear();
        for (const p of list) addRemote(p);
        forcePose = true;
        // Line up on the patio by slot instead of stacking on one spot.
        const slot = Number(id.slice(1));
        const t = vehicle.body.translation();
        if (Math.hypot(t.x - SPAWN.x, t.z - SPAWN.z) < 6) spawn(role, SPAWN.x - Math.cos(SPAWN_YAW) * (slot - 2.5) * 3, SPAWN.z + Math.sin(SPAWN_YAW) * (slot - 2.5) * 3, SPAWN_YAW);
        if (!net.isLocal) {
          const url = new URL(location.href);
          url.searchParams.set('room', code);
          url.searchParams.delete('host');
          history.replaceState(null, '', url);
        } else if (rivals) rivalsWelcomed = true;
        else setupCrew();
        refreshPanel();
      },
      hop(from, to) {
        // The crew car we took is us now; the car we left is a parked teammate.
        remotes.get(to)?.dispose();
        remotes.delete(to);
        const left = roster.get(from);
        const took = roster.get(to);
        if (took && left) roster.set(to, { ...took, name: left.name });
        if (left) addRemote({ ...left, name: CREW_NAMES[left.role] });
        refreshPanel();
      },
      join(p) {
        addRemote(p);
        forcePose = true;
        refreshPanel();
      },
      leave(id) {
        pings.onLeave(id);
        remotes.get(id)?.dispose();
        remotes.delete(id);
        roster.delete(id);
        refreshPanel();
      },
      pose(id, frame, at) {
        remotes.get(id)?.push(frame, at);
      },
      car(id, r) {
        const p = roster.get(id);
        if (p) roster.set(id, { ...p, role: r });
        remotes.get(id)?.setRole(r);
        refreshPanel();
      },
      horn(id, on) {
        const rc = remotes.get(id);
        if (!on || !rc) return;
        const to = rc.position.clone().sub(camera.position);
        const d = to.length();
        const dir = new THREE.Vector3();
        camera.getWorldDirection(dir);
        const right = new THREE.Vector3().crossVectors(dir, camera.up).normalize();
        audio.remoteHorn(rc.role, 1 / (1 + d / 18), d > 0.01 ? to.normalize().dot(right) : 0);
      },
      nitro(id, on) {
        const rc = remotes.get(id);
        if (!rc) return;
        rc.setNitro(on);
        if (!on) return;
        const to = rc.position.clone().sub(camera.position);
        const d = to.length();
        const dir = new THREE.Vector3();
        camera.getWorldDirection(dir);
        const right = new THREE.Vector3().crossVectors(dir, camera.up).normalize();
        audio.whoosh(0.8 / (1 + d / 14), d > 0.01 ? to.normalize().dot(right) : 0);
      },
      prop(info) {
        tether.onProp(info);
      },
      goal(id, by) {
        celebrate(id, by === net.selfId ? 'You made it up.' : `${roster.get(by)?.name ?? 'A teammate'} made it up.`);
      },
      ping(id, kind, x, z) {
        pings.onRemote(id, kind, x, z, performance.now());
      },
      battery(info) {
        battery.receive(info, performance.now());
      },
      race(info, event, by, reason) {
        raceCtl.onMessage(info, event, by, reason, performance.now());
        if (event === 'start') rivals?.toGrid();
        if (event === 'start') panel.toggle(false); // the lights are what matter now
        if (event === 'complete') {
          const v = raceCtl.view(performance.now());
          const won = v?.rows.find((r) => r.place === 1);
          if (v && won) lastRace = `Last race, ${v.def.name}: ${won.you ? 'you won' : `${won.name} won`}.`;
        }
        refreshPanel();
      },
      mission(info, event, by, reason) {
        missions.onMessage(info, event, by, reason, performance.now());
        const tip = net.isLocal && event === 'start' && info ? CREW_TIPS[info.id] : undefined;
        if (tip) window.setTimeout(() => hud.toast('Alone? You have a crew', tip, 9000), 4600);
        refreshPanel();
      },
      map(id, by, reason, track) {
        if (reason) {
          hud.toast('Cannot change the map', reason, 3200);
          return;
        }
        const who = by === net.selfId ? 'You' : roster.get(by ?? '')?.name ?? 'Someone';
        if (id === 'custom') {
          if (track && track !== custom?.code) joinTrack(track, who);
          return;
        }
        if (id === map.id) return;
        hud.toast(`Loading ${mapById(id)?.name ?? id}...`, `${who} changed the map`, 4000);
        window.setTimeout(() => loadMap(id), 600);
      },
      winch(by, on, target, reason) {
        winchCtl.onMessage(by, on, target, reason);
      },
      charge(by, ok, x, z, wait, reason) {
        const mine = by === net.selfId;
        if (!ok) {
          if (mine) hud.toast('Cannot charge', wait ? `${reason ?? ''} ${wait} s.` : reason ?? '', 2600);
          return;
        }
        audio.ping('battery', mine ? 0.7 : 0.4, 0);
        const near = deadSignal.onCharge(x, z, missions.running && missions.info?.id === 'deadsignal');
        botCtl.onCharge();
        hud.toast(near ? 'The lost car is waking up' : 'Team battery topped up', `${mine ? 'Your' : (roster.get(by)?.name ?? 'A') + "'s"} Relay charged it`, 2400);
      },
      tools(info, event, by, kind, reason) {
        toolsCtl.receive(info, event, by, kind, reason);
      },
      rules(on, by) {
        applySignalRule(on);
        const who = by === net.selfId ? 'You' : roster.get(by)?.name ?? 'Someone';
        hud.toast(on ? 'Radio range ON' : 'Radio range off', on ? `${who} turned it on. Stay near the base or a Relay truck.` : `${who} turned it off.`, 4200);
      },
      lobby(info, event, by, reason) {
        const was = lobbyInfo;
        lobbyInfo = info;
        const who = by === net.selfId ? 'You' : roster.get(by ?? '')?.name ?? 'The host';
        if (event === 'refused') hud.toast('Not yet', reason ?? '', 3200);
        else if (event === 'start') {
          if (info.plan.kind === 'free') hud.toast('Free roam', `${who} started. Drive anywhere.`, 3000);
          panel.toggle(false);
        } else if (event === 'back') hud.toast('Back in the lobby', `${who} called everyone back.`, 3000);
        else if (event === 'host' && info.host === net.selfId) hud.toast('You are the host now', 'Pick the map and what to play, then Start.', 4200);
        // The lobby opens itself when the room comes back to it, and on joining a room that is in it.
        if (info.session === 'lobby' && (!was || was.session !== 'lobby')) panel.toggle(true);
        refreshPanel();
      },
      status() {
        if (net.status !== 'on') {
          lobbyInfo = null;
          lastRace = undefined;
        }
        if (net.status !== 'on') battery.reset(); // out of the room: back to the personal tank
        if (net.status === 'off') {
          applySignalRule(false);
          missions.onWelcome(null, performance.now());
          toolsCtl.reset();
          winchCtl.clear();
          mud.reset();
        }
        if (net.status === 'off') {
          tether.onOffline();
          for (const r of remotes.values()) r.dispose();
          remotes.clear();
          roster.clear();
        }
        refreshPanel();
      },
    },
    { name: () => panel.name, role: () => role },
  );
  /** Fireworks, fanfare and a message, for everyone in the room. */
  const celebrate = (id: string, who: string): void => {
    const g = goalById(id);
    if (!g) return;
    if (!g.missionOnly) celebrateUntil = performance.now() + 12000; // the terrace's own glow
    // The lost car is somewhere new every run: the fireworks go off where it is.
    const at = id === 'dead-car' ? deadSignal.spot : id === 'mud-shore' ? botCtl.shore : g;
    fireworks.launch(new THREE.Vector3(at.x, g.missionOnly ? terrain.heightAt(at.x, at.z) + 1 : g.minY, at.z));
    audio.fanfare();
    hud.toast(`${g.name} reached!`, who);
  };
  const goalFiredAt = new Map<string, number>();
  const tether = new TetherController({ scene, pw, terrain, net: () => net, vehicle: () => vehicle, role: () => role, remotes: () => remotes, audio, crew: (id) => !!net.localRoom?.isCrew(id) });
  const signal = new SignalController({ scene, terrain, remotes: () => remotes, role: () => role, selfId: () => (net.status === 'on' ? net.selfId : 'me'), vehicle: () => vehicle, audio, beacons: () => toolsCtl.placed, nameOf: (id) => roster.get(id)?.name ?? 'A teammate' });
  const deadSignal = new DeadSignalController(scene, terrain);
  /** Is a teammate's drawn car right up to the lost car. Each player reports what they can see; any car counts. */
  const remoteNearLost = (): boolean => [...remotes.values()].some((rc) => rc.visible && deadSignal.near(rc.position.x, rc.position.z));
  const scenarioWorld = new ScenarioWorld({
    terrain,
    pw,
    scene,
    grass,
    renderer: stage.renderer,
    bakeOn: params.get('terrain') !== 'live',
    onTerrain: (g) => {
      terrainGroup = g;
      perf.attachTerrain(g.userData.bake);
    },
    onRebuilt: (sc) => {
      deadSignal.setScenario(sc);
      botCtl.setScenario(sc);
      const hint = deadSignal.hint ?? botCtl.hint;
      if (hint) hud.toast('A new yard', hint, 6000);
      // A car that is now in a pond or a pit goes back to the patio.
      const t = vehicle.body.translation();
      const wet = sc && (sc.ponds.some((p) => Math.hypot(t.x - p.x, t.z - p.z) < p.r + 2.5) || sc.pits.some((p) => Math.hypot(t.x - p.x, t.z - p.z) < p.r + 2.5));
      if (wet) spawn(role, SPAWN.x, SPAWN.z, SPAWN_YAW);
    },
  });
  scenarioWorld.adopt(terrainGroup);
  const effects = new EffectsController({
    scene,
    camera,
    terrain,
    vehicle: () => vehicle,
    role: () => role,
    remotes: () => remotes,
    viewHeight: () => stage.renderer.domElement.height,
    specs,
  });
  autoQ.attachFx(effects);
  perf.attachFx(effects);
  /** How loud the arena crowd is: it jumps on a big landing or a crushed car and settles back. */
  let cheer = 0;
  let airFor = 0;
  const crush = map.monster
    ? new CrushController({
        scene,
        pw,
        cars: () => {
          const t = vehicle.body.translation();
          const out = [{ x: t.x, y: t.y, z: t.z, ride: Vehicle.rideHeight(vehicle.spec), mine: true }];
          for (const rc of remotes.values()) out.push({ x: rc.position.x, y: rc.position.y, z: rc.position.z, ride: Vehicle.rideHeight(specs[rc.role]), mine: false });
          return out;
        },
        onCrush: (x, z, mine) => {
          effects.burst(x, z, Surface.Dirt, 0.9);
          if (mine) audio.impact({ intensity: 0.95, vertical: 0.3 }, Surface.Rock);
          cheer = Math.max(cheer, 0.75);
          audio.cheer(0.75);
        },
      })
    : null;
  perf.attachTerrain(terrainGroup.userData.bake); // after a scenario rebuild the new bake is attached by `scenarioWorld`
  const winchCtl: WinchController = new WinchController({
    scene,
    net: () => net,
    selfId: () => (net.status === 'on' ? net.selfId : 'me'),
    role: () => role,
    vehicle: () => vehicle,
    remotes: () => remotes,
    stakes: () => toolsCtl.placed,
    battery: () => battery,
    audio,
    toast: (title, sub, ms) => hud.toast(title, sub, ms),
    nameOf: (id) => roster.get(id)?.name ?? 'A teammate',
    powered: () => drown.powered,
    bot: () => (botCtl.carVisible ? botCtl.spot : null),
    crew: (id) => !!net.localRoom?.isCrew(id),
    stopCrew: (id) => net.localRoom?.crewAct(id, { type: 'winch', op: 'stop' }),
    pullCrew: (id, to, dt) => {
      const room = net.localRoom;
      const f = room?.frameOf(id);
      if (!room || !f) return;
      const p = dequantizePose(f);
      const at = reelStep(p, to, dt);
      // Dragged along the ground, upright on its wheels, out of a pond or the mud.
      const r = roster.get(id)?.role ?? 'scout';
      room.moveCrew(id, quantizePose({ ...parkedPose(r, at.x, terrain.heightAt(at.x, at.z), at.z, yawOfPose(p)) }, 0, performance.now()));
    },
  });
  const mud: MudController = new MudController({
    enabled: () => map.features.mudTrap,
    pits: () => deepPits(scenarioWorld.current),
    vehicle: () => vehicle,
    role: () => role,
    throttle: () => (input.down('forward') || input.down('back') ? 1 : 0),
    winched: () => winchCtl.pullingMe,
    toast: (title, sub, ms) => hud.toast(title, sub, ms),
    onStuck: () => {
      if (net.status === 'on') pings.send('tow', performance.now());
    },
  });
  /** Drowning: under water the electronics are off (shared/drown.ts). */
  const drown: DrownController = new DrownController({
    vehicle: () => vehicle,
    terrain,
    halfHeight: () => specs[role].half.y,
    enabled: () => !terrain.lunar,
    toast: (title, sub, ms) => hud.toast(title, sub, ms),
    onDrowned: () => {
      if (net.status === 'on') pings.send('tow', performance.now());
    },
  });
  /** Mud Bog Rescue's stuck bot: every browser runs the same rules from the winch messages (shared/bot.ts). */
  const botCtl: BotController = new BotController({
    scene,
    terrain,
    active: () => !!missions.info && missions.info.id === 'mudbog',
    winchBy: () => winchCtl.botWinchBy(),
    powered: () => {
      if (net.status !== 'on' || !battery.known) return true;
      const b = battery.at(performance.now());
      return !b.locked && b.level > 0;
    },
    where: (id) => {
      if (id === (net.status === 'on' ? net.selfId : 'me')) {
        const t = vehicle.body.translation();
        return { x: t.x, z: t.z };
      }
      const rc = remotes.get(id);
      return rc && rc.visible ? { x: rc.position.x, z: rc.position.z } : null;
    },
    cars: () => {
      const t = vehicle.body.translation();
      const out = [{ x: t.x, z: t.z }];
      for (const rc of remotes.values()) if (rc.visible) out.push({ x: rc.position.x, z: rc.position.z });
      return out;
    },
    selfId: () => (net.status === 'on' ? net.selfId : 'me'),
    onEvent: (e, by) => {
      // A parked crew Hauler counts as ours: we drive the whole crew.
      const mine = by === (net.status === 'on' ? net.selfId : 'me') || (!!by && !!net.localRoom?.isCrew(by));
      if (e === 'free') hud.toast('The bot is out of the mud!', mine ? 'It is coming to you. Keep reeling.' : 'It is coming to the Hauler.', 3000);
      else if (e === 'hitched') {
        if (mine) winchCtl.release();
        hud.toast('Hitched!', mine ? (by !== net.selfId ? 'Hop into the Hauler (2) and tow it to the green flag.' : 'Tow it to the green flag.') : 'The Hauler has it on a rope. Help clear the way.', 3600);
      } else if (e === 'ashore') hud.toast('Safe on the shore', 'The bot is out of the bog.', 3000);
    },
  });
  const rescue = new RescueController({
    vehicle: () => vehicle,
    remotes: () => remotes,
  });
  /** What the tutorial has seen this player do. Cleared whenever the tutorial is not running. */
  const learned = { drive: false, hop: false, boost: false, drift: false };
  const missions = new MissionController({
    net: () => net,
    selfId: () => (net.status === 'on' ? net.selfId : 'me'),
    vehicle: () => vehicle,
    flags: {
      // The Terrace: both ends of the plank hooked, then the plank set down as the ramp against the wall.
      // Dead Signal: coverage out to the lost car, and the Relay's charge next to it.
      // Mud Bog Rescue: the bot found, the winch hooked, the bot dug out with a Relay charge on the way, then towed ashore.
      'bot-found': () => botCtl.isFound,
      'bot-hooked': () => botCtl.isHooked,
      'bot-free': () => botCtl.isFree,
      'relay-charged': () => botCtl.isCharged,
      'bot-ashore': () => botCtl.isAshore,
      'far-linked': () => signal.strengthAt(deadSignal.spot.x, deadSignal.spot.z) >= 0.25,
      'reach-dead': () => deadSignal.near(vehicle.body.translation().x, vehicle.body.translation().z) || remoteNearLost(),
      'car-revived': () => deadSignal.isRevived,
      'plank-held': () => tether.plank.state.holders.every(Boolean),
      // The tutorial's first lessons: each is remembered once seen while the tutorial runs.
      'learn-drive': () => learned.drive,
      'learn-hop': () => learned.hop,
      'learn-boost': () => learned.boost,
      'learn-drift': () => learned.drift,
      'plank-ramp': () => !tether.plank.state.holders[0] && !tether.plank.state.holders[1] && isRampPose(tether.plank.state.pose),
    },
    celebrate: (goalId, who) => celebrate(goalId, who),
    toast: (title, sub, ms) => hud.toast(title, sub, ms),
    nameOf: (id) => roster.get(id)?.name ?? 'A teammate',
    audio,
  });
  const placedObjects = new PlacedObjects(scene, terrain);
  const toolsCtl: ToolsController = new ToolsController({
    net: () => net,
    selfId: () => (net.status === 'on' ? net.selfId : 'me'),
    vehicle: () => vehicle,
    toast: (title, sub, ms) => hud.toast(title, sub, ms),
    nameOf: (id) => roster.get(id)?.name ?? 'A teammate',
    audio,
    onChange: () => placedObjects.sync(toolsCtl.placed),
  });
  const toolTiles = new ToolTiles((i) => toolsCtl.select(i));
  const missionPanel = new MissionPanel();
  const teamMarkers = new TeamMarkers();
  const racePanel = new RacePanel(() => raceCtl.abort());
  const raceGates = new RaceGates(scene, terrain);
  // A drawn track can be driven round on your own: your own track as the test run that proves it, a friend's as a time trial.
  const ownTrack = !!custom && params.get('src') !== 'shared';
  /** Back to the editor from a drawn track: your own opens as it is, someone else's as a copy of your own. */
  const editCopyOfTrack = (): void => {
    const d = custom ? decodeDrawing(custom.code) : null;
    if (!d) return;
    addTrack({ ...d, name: copyName(d.name) }); // a new track in the library: the player's own are untouched
    location.assign(`${location.pathname}?editor&edit`);
  };
  const editTrack: { label: string; go: () => void } | null = !custom
    ? null
    : ownTrack
      ? { label: 'Edit track', go: () => location.assign(`${location.pathname}?editor&edit`) }
      : { label: 'Edit a copy', go: editCopyOfTrack };
  // On a built-in track the time trial is chosen on the setup screens; its best is kept per car.
  const trialDef: RaceDef | null = customDef ?? (mode === 'trial' ? racesOn(map.id)[0] ?? null : null);
  const builtInTrial = !custom && !!trialDef;
  const testRun = trialDef ? new TestRun(trialDef) : null;
  const recordKey = (): string | null => (custom ? custom.code : trialDef ? `trial:${trialDef.id}:${role}` : null);
  const restartTrial = (): void => {
    if (!testRun || !trialDef) return;
    testRun.reset();
    ghostRec.reset();
    ghostSplit = null;
    const g = gridSlot(trialDef, 0);
    spawn(role, g.x, g.z, g.yaw); // back to the grid, held by nothing: the clock starts when the car moves
  };
  const testPanel = new TestRunPanel(restartTrial, editTrack);
  /** Back to the menu's map or car pick for this mode (the last map is already remembered). */
  const changeSetup = (to: 'maps' | 'car'): void => location.assign(`${location.pathname}?setup=${to}`);
  // The end of a time trial (not a test run of your own track, which has its own prompt): again, or something else.
  const trialDone = !ownTrack && testRun ? new FinishCard() : null;
  /** Finishing a lap of your own track validates it: back to the editor, or save and leave for My tracks. */
  const validated = ownTrack && editTrack ? new ValidatedPrompt(editTrack.go, () => location.assign(`${location.pathname}?editor`)) : null;
  let trackBest: number | null = null; // set once the first car is in
  // The ghost of the best lap in this car on this track, and the run being recorded to replace it.
  const ghostRec = new GhostRecorder();
  let ghost: GhostCar | null = null;
  let ghostKey: string | null = null;
  let ghostSplit: { ms: number; at: number } | null = null; // the last gate's time against the ghost, and when
  let ghostLast = 0;
  let ghostReload = false;
  /** The ghost for this trial, loaded when the key (track and car) changes, or back on the grid after a new one was kept. */
  const ghostFor = (key: string): GhostCar | null => {
    if (ghostKey === key && !(ghostReload && testRun?.startedAt === null)) return ghost;
    ghostReload = false;
    ghost?.dispose();
    ghostKey = key;
    const run = loadGhost(key);
    const spec = run ? (specs[run.role as CarRole] ?? specs[role]) : null;
    ghost = run && spec ? new GhostCar(scene, spec, run) : null;
    return ghost;
  };
  const stepTestRun = (now: number): void => {
    const key = recordKey();
    if (!testRun || !key) return;
    const t = vehicle.body.translation();
    const event = raceCtl.active ? null : testRun.update(t.x, t.z, vehicle.speed, now);
    const g = raceCtl.active ? null : ghostFor(key);
    const runT = testRun.startedAt === null ? 0 : now - testRun.startedAt;
    if (event === 'start') {
      ghostRec.reset();
      ghostSplit = null;
    }
    if (testRun.startedAt !== null && (!testRun.finished || event === 'finish')) {
      const q = vehicle.body.rotation();
      ghostRec.add(runT, { x: t.x, y: t.y, z: t.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w, v: vehicle.speed, steer: vehicle.wheelState(0).steer, boost: vehicle.nitro.active });
    }
    if (event === 'gate' || event === 'finish') {
      const at = event === 'finish' ? testRun.finishedMs! : runT;
      ghostRec.gate(at);
      const d = g ? splitDelta(g.run, testRun.taken - 1, at) : null;
      ghostSplit = d === null ? null : { ms: d, at: now };
    }
    const dt = Math.min(0.1, Math.max(0, (now - ghostLast) / 1000));
    ghostLast = now;
    g?.show(raceCtl.active ? null : runT, dt, t);
    if (event === 'finish') {
      const ms = testRun.finishedMs!;
      const first = bestTime(key) === null;
      const fresh = saveBest(key, ms);
      const run = ghostRec.finish(role, ms);
      // A new best (or the first lap kept) becomes the ghost of the next run; the old one finishes its lap first.
      if (run && (fresh || !g) && saveGhost(key, run)) ghostReload = true;
      trackBest = bestTime(key);
      validated?.show({ ms, first, best: trackBest ?? ms });
      const car = specs[role].label.split(' (')[0];
      if (trialDone) {
        const vsGhost = ghostSplit?.ms ?? null;
        trialDone.show({
          title: fresh ? (first ? 'Lap done!' : 'New best!') : 'Lap done',
          time: clock(ms),
          badge: vsGhost !== null ? { text: fmtDelta(vsGhost), good: vsGhost <= 0 } : null,
          body: fresh
            ? first
              ? `Your first lap in the ${car}. Its ghost will race you next time.`
              : `A new best for the ${car}. Your ghost now drives this lap.`
            : `Your best is ${clock(trackBest ?? ms)}. Your ghost is waiting on the grid.`,
          actions: [
            { label: 'Retry', go: restartTrial },
            ...(builtInTrial ? [{ label: 'Change car', go: () => changeSetup('car') }, { label: 'Change map', go: () => changeSetup('maps') }] : [{ label: 'Main menu', go: () => location.assign(location.pathname) }]),
          ],
        });
      } else hud.toast(`${ownTrack ? 'Test run' : 'Time trial'} done: ${clock(ms)}`, fresh ? (ownTrack ? 'New best. This track can be shared now.' : builtInTrial ? `A new best for the ${car}.` : 'A new best on this track.') : 'Not your best.', 5000);
      audio.ping('battery', 0.9, 0);
    }
    if (raceCtl.active) testPanel.update(null);
    else
      testPanel.update({
        label: ownTrack ? 'Test run' : 'Time trial',
        state: testRun.finished ? 'done' : testRun.startedAt !== null ? 'running' : 'ready',
        ms: testRun.elapsed(now),
        taken: testRun.taken,
        total: testRun.total,
        best: trackBest,
        proves: ownTrack,
        // A split shows for a few seconds after each gate; the one at the finish stays.
        split: ghostSplit && (testRun.finished || now - ghostSplit.at < 4000) ? ghostSplit.ms : null,
        ghost: g ? g.run.ms : null,
      });
  };
  const racePositions = (): Record<string, { x: number; z: number }> => {
    const out: Record<string, { x: number; z: number }> = {};
    for (const [id, rc] of remotes) out[id] = { x: rc.position.x, z: rc.position.z };
    const t = vehicle.body.translation();
    if (net.selfId) out[net.selfId] = { x: t.x, z: t.z };
    return out;
  };
  const raceCtl: RaceController = new RaceController({
    net: () => net,
    selfId: () => (net.status === 'on' ? net.selfId : 'me'),
    vehicle: () => vehicle,
    positions: racePositions,
    role: () => role,
    forceCar: (r) => doSwitchCar(r),
    placeCar: (r, pose, keepTank) => {
      const level = vehicle.nitro.level;
      spawn(r, pose.x, pose.z, pose.yaw);
      if (keepTank) vehicle.nitro.level = level;
      forcePose = true; // the others should see us on the grid even though we are not moving
    },
    toast: (title, sub, ms) => hud.toast(title, sub, ms),
    nameOf: (id) => (id === net.selfId ? 'You' : roster.get(id)?.name ?? 'A driver'),
    audio,
  });
  // A solo race: three rivals in a room in this tab, on the first course of this map (or the drawn track's race).
  const soloRaceDef: RaceDef | null = mode === 'race' ? customDef ?? racesOn(map.id)[0] ?? null : null;
  const rivals: RivalPack | null = soloRaceDef
    ? new RivalPack({ pw, specs: () => specs, room: () => net.localRoom, race: raceCtl, remotes: () => remotes, player: () => vehicle }, soloRaceDef, custom?.track ?? null, rivalLevel(), obstaclesOf(scenery.shapes))
    : null;
  let rivalsWelcomed = false;
  let rivalsStarted = false;
  /** The rivals join the room and the race starts: lights, then go. */
  const setupRivals = (): void => {
    if (!rivals || !soloRaceDef || rivals.ids.length) return;
    rivals.join(role);
    const room = net.localRoom;
    if (room) room.logic.backOfGrid = net.selfId; // start at the back: overtaking is the game
    raceCtl.start(soloRaceDef.id, 'class');
  };
  /** Race again, at a level (the same one, or easier or harder): new rivals, a fresh start. */
  const rematch = (level: RivalLevel): void => {
    if (!soloRaceDef) return;
    setRivalLevel(level);
    const url = new URL(location.href);
    url.searchParams.set('car', role);
    location.replace(url); // a clean room, grid and pack: the simplest way to be sure nothing carries over
  };
  racePanel.actions = soloRaceDef
    ? () => {
        const lv = rivals?.level ?? 'normal';
        const i = RIVAL_LEVELS.indexOf(lv);
        const name: Record<RivalLevel, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
        const out = [{ label: 'Race again', go: () => rematch(lv) }];
        if (i > 0) out.push({ label: `Easier (${name[RIVAL_LEVELS[i - 1]!]})`, go: () => rematch(RIVAL_LEVELS[i - 1]!) });
        if (i < RIVAL_LEVELS.length - 1) out.push({ label: `Harder (${name[RIVAL_LEVELS[i + 1]!]})`, go: () => rematch(RIVAL_LEVELS[i + 1]!) });
        // A drawn track is not on the map pick, so it goes back to the menu; a built-in course to the car or map pick.
        if (custom) out.push({ label: 'Main menu', go: () => location.assign(location.pathname) });
        else out.push({ label: 'Change car', go: () => changeSetup('car') }, { label: 'Change map', go: () => changeSetup('maps') });
        return out;
      }
    : null;
  const applySignalRule = (on: boolean): void => {
    signalRule = on;
    signal.setEnabled(on);
    refreshPanel();
  };
  const pings = new PingController({
    scene,
    camera,
    terrain,
    net: () => net,
    selfId: () => (net.status === 'on' ? net.selfId : 'me'),
    vehicle: () => vehicle,
    remotes: () => remotes,
    nameOf: (id) => roster.get(id)?.name ?? 'Player',
    audio,
    pingDown: () => input.down('ping'),
    pingPressed: () => input.pressedAction('ping'),
  });
  const startRoom = async (): Promise<void> => {
    try {
      net.connect(await net.create());
    } catch {
      panel.render({ status: 'failed', code: '', max: 4, players: [] });
    }
  };
  const panel: CoopPanel = new CoopPanel({
    start: startRoom,
    setPlan(plan) {
      net.sendLobby({ op: 'plan', plan });
    },
    ready(on) {
      net.sendLobby({ op: 'ready', on });
    },
    go() {
      net.sendLobby({ op: 'start' });
    },
    back() {
      net.sendLobby({ op: 'back' });
    },
    setMap(id) {
      if (id === map.id) return;
      if (net.status === 'on') net.sendMap(id);
      else loadMap(id);
    },
    editCopy: editCopyOfTrack,
    shareTrack() {
      if (!own?.ok || own.code === custom?.code) return;
      if (net.status === 'on' && bestTime(own.code) === null) {
        hud.toast('Drive your track to the end first', 'Press My track while alone, finish a lap, then share it.', 5000);
        return;
      }
      if (net.status === 'on') net.sendTrack(own.code);
      else loadMap('custom', 'own'); // alone: play it; start a room from there and the room gets it
    },
    openEditor() {
      location.assign(`${location.pathname}?editor`); // My tracks
    },
    setSignal(on) {
      if (net.status === 'on') net.sendRules(on); // the room tells everyone, us included
      else applySignalRule(on);
    },
    leave() {
      net.leave();
      const url = new URL(location.href);
      url.searchParams.delete('room');
      url.searchParams.delete('crew'); // leaving the crew: free drive alone
      history.replaceState(null, '', url);
    },
  });
  window.setInterval(() => net.status === 'on' && panel.setRtt(net.rttMs), 2000); // ping readout only; no rebuild
  const joinCode = params.get('room')?.toUpperCase() ?? '';
  // After the net setup: spawn() tells the room about car changes. A built-in time trial starts on the grid.
  {
    const first = parseCar(params.get('car')) ?? 'scout';
    const g = builtInTrial ? gridSlot(trialDef!, 0) : null;
    spawn(first, g ? g.x : SPAWN.x, g ? g.z : SPAWN.z, g ? g.yaw : SPAWN_YAW);
    saveLast(first);
    trackBest = recordKey() ? bestTime(recordKey()!) : null;
  }
  if (params.has('crew')) net.connectLocal(new LocalRoom()); // the missions alone, with a crew: a room in this tab
  else if (rivals) {
    // A solo race: a room in this tab on this map (or this drawn track), so the room's race rules run unchanged.
    const room = new LocalRoom();
    room.logic.map = map.id;
    if (custom) room.logic.track = custom.code;
    net.connectLocal(room);
  }
  else if (ROOM_CODE.test(joinCode)) net.connect(joinCode);
  else if (params.has('host')) {
    // "Play with friends: Create a room" from the Title. Drop the flag at once so a reload does not make a second room.
    const url = new URL(location.href);
    url.searchParams.delete('host');
    history.replaceState(null, '', url);
    void startRoom();
  }
  refreshPanel(); // so the map picker and this map's options are there before any room is joined

  const carBar = new CarBar({
    specs,
    thumbs: renderCarThumbs(specs),
    racing: () => raceCtl.active && raceCtl.isRacer,
    mayChangeTo: (r, now) => raceCtl.checkSwitch(r, now).ok,
    changeWait: (now) => raceCtl.carChangeIn(now),
    pick: (r) => switchCar(r),
    wasPressed: (c) => input.wasPressed(c),
  });

  /** Alone, the pause menu stops the world; this is when it stopped, so a test run's clock can skip the pause. */
  /** When this player last pressed R to get back on their wheels (the cooldown in shared/reset.ts). */
  let lastResetAt = -Infinity;
  const respawnHold = new RespawnHold();
  let frozenAt: number | null = null;
  let redraw = true;
  const pause = new PauseMenu({
    online: () => net.status === 'on',
    roomCode: () => net.code,
    restart: soloRaceDef ? () => rematch(rivals?.level ?? 'normal') : testRun ? restartTrial : null,
    changeSetup: (soloRaceDef || builtInTrial) && !custom ? () => changeSetup('car') : null,
    editTrack: () => editTrack,
    toLobby: () => (isHost() && lobbyInfo?.session === 'live' ? () => net.sendLobby({ op: 'back' }) : null),
    invite() {
      if (net.status !== 'on') {
        void startRoom();
        return;
      }
      const link = roomLink(net.code);
      void navigator.clipboard?.writeText(link).then(
        () => hud.toast('Link copied', `Send it to a friend. Room ${net.code}`, 3000),
        () => hud.toast(`Room ${net.code}`, link, 6000),
      );
    },
    cars: () =>
      raceCtl.active && raceCtl.isRacer
        ? null
        : carBar.order.map((r, i) => ({ role: r, label: specs[r].label.split(' (')[0]!, key: slotLabel(i), on: r === role })),
    pickCar: (r) => switchCar(r),
    settings: {
      soundBox(host) {
        audioPanel = new AudioPanel(audio, host);
        return () => audioPanel.sync();
      },
      resetHints: () => hints.reset(),
    },
    leave() {
      net.leave();
      location.assign(location.pathname);
    },
    onChange(open) {
      input.suspended = open;
      const now = performance.now();
      if (open && net.status !== 'on') {
        frozenAt = now;
        audio.setPaused(true);
      } else if (!open && frozenAt !== null) {
        if (testRun?.startedAt != null && !testRun.finished) testRun.startedAt += now - frozenAt;
        frozenAt = null;
        audio.setPaused(false);
      }
    },
  });

  const hints = new KeyHints();
  // Settings, applied now and on every change. Quality is set at boot by the stage (a ?quality= link wins), so only a change here moves it.
  let qualitySetting = appSettings().quality;
  let showFps = false;
  let fpsFrames = 0;
  let fpsSince = performance.now();
  onSettings((s) => {
    if (s.fps && !showFps) {
      fpsFrames = 0;
      fpsSince = performance.now();
    }
    chase.distance = CAM_DISTANCE[s.camDistance];
    chase.motion = s.speedFx;
    hud.units = s.units;
    hints.setVisible(s.hints);
    showFps = s.fps;
    if (!s.fps) hud.setFps(null);
    if (s.quality !== qualitySetting) {
      qualitySetting = s.quality;
      if (s.quality === 'auto') autoQ.setEnabled(true);
      else {
        autoQ.setEnabled(false);
        stage.configure(s.quality, null);
      }
    }
  });

  addEventListener('resize', () => {
    stage.resize();
    redraw = true;
  });

  // Test hook for automated runs.
  (window as unknown as { __blr: unknown }).__blr = {
    get vehicle() { return vehicle; },
    get testRun() { return testRun; },
    crush,
    get cheer() { return cheer; },
    pause,
    get role() { return role; },
    switchCar,
    get xform() { return xform; },
    audio,
    get net() { return net; },
    celebrate,
    remotes,
    get tether() { return tether; },
    pings,
    camera,
    stage,
    grass,
    autoQ,
    battery,
    signal,
    rescue,
    missions,
    race: raceCtl,
    get rivals() { return rivals; },
    map,
    terrain,
    get terrainBake() { return terrainGroup.userData.bake; },
    scenarioWorld,
    effects,
    winch: winchCtl,
    mud,
    bot: botCtl,
    drown,
    deadSignal,
    tools: toolsCtl,
    placedObjects,
    scene,
    boulders,
    get orbit() { return orbit; },
    get chase() { return chase; },
    spawn,
  };

  let last = performance.now();
  let acc = 0;
  let firstFrame = true;
  stage.renderer.setAnimationLoop((now) => {
    if (frozenAt !== null) {
      // Paused alone: nothing moves. Draw only when the window changed size.
      last = now;
      acc = 0;
      if (redraw) stage.render(0);
      redraw = false;
      return;
    }
    // The loop's timestamp is when the frame began, which can be earlier than a performance.now()
    // taken during a slow boot: never let time run backwards (it froze physics and faked mud sink).
    const rawDt = Math.max(0, (now - last) / 1000);
    const frame = Math.min(0.1, rawDt);
    last = now;
    if (showFps && ++fpsFrames > 0 && now - fpsSince >= 500) {
      hud.setFps(Math.round((fpsFrames * 1000) / (now - fpsSince)));
      fpsFrames = 0;
      fpsSince = now;
    }
    acc += frame;
    const cpuStart = performance.now();

    carBar.pollKeys();
    if (params.has('debug') && input.wasPressed('KeyK')) vehicle.debugFlip();
    {
      // R: a tap (press and let go) repairs, or goes back to the last gate in a race; a hold restarts the map.
      const racing = raceCtl.active && raceCtl.isRacer;
      const allowed = canRespawn({ racing, plankHeld: tether.plank.state.holders.some(Boolean) });
      const key = respawnHold.update(input.down('reset'), frame, allowed);
      if (key === 'tap') {
        const now = performance.now();
        const { action, costs } = resetAction({ racing, sinceLast: (now - lastResetAt) / 1000, flipped: vehicle.isFlipped });
        if (action === 'gate') raceCtl.resetToGate(now); // in a race: back to the last gate, with a time penalty
        else {
          vehicle.resetUpright(orbit.active ? orbit.state.yaw : chase.heading); // upright, facing where the camera looks
          if (costs) {
            lastResetAt = now;
            missions.reportReset();
          }
        }
      } else if (key === 'respawn') {
        spawn(role, SPAWN.x, SPAWN.z, SPAWN_YAW);
        yardBodies?.reset(); // the football out of the goal, the seesaw level
        missions.reportReset();
        lastResetAt = performance.now();
        hud.toast('Map restarted', 'Back at the start', 1800);
      }
      hud.setRespawnHold(respawnHold.progress);
    }

    // Other players' cars first, so their solid stand-ins and hitches are current for this frame.
    for (const r of remotes.values()) r.update(performance.now(), frame);
    if (input.pressedAction('camera')) {
      if (orbit.active) {
        orbit.leave();
        chase.snap();
        hud.toast('Chase camera', 'V for the orbit camera', 1800);
      } else {
        orbit.enter(chase.heading, chase.distance, chase.height);
        hud.toast('Orbit camera', `Drag to look around, wheel to zoom, ${keyFor('camera')} to go back`, 3200);
      }
    }
    if (input.pressedAction('lowRange')) {
      if (!hasLowRange(role)) hud.toast('No low range', 'The Hauler and the Relay have it. Press 2 or 3.', 2200);
      else hud.toast(vehicle.toggleGear() === 'low' ? 'Low range' : 'High range', vehicle.gear === 'low' ? 'Slow and strong: for picking your way through rocks' : 'Full speed', 1600);
    }
    for (let i = 0; i < TOOL_KEYS.length; i++) if (input.wasPressed(TOOL_KEYS[i]!)) toolsCtl.select(i);
    if (input.pressedAction('winch')) winchCtl.toggle();
    if (input.pressedAction('charge')) {
      if (net.status !== 'on') hud.toast('Charging needs a team', 'Join a room: the Relay tops up the team battery.', 2400);
      else if (role !== 'relay') hud.toast('Only the Relay can charge', 'Press 3 for the Relay truck.', 2400);
      else {
        const t = vehicle.body.translation();
        net.sendCharge(t.x, t.z);
      }
    }
    if (input.pressedAction('drop')) toolsCtl.drop();
    if (input.pressedAction('pickUp')) toolsCtl.pickUp();
    if (input.pressedAction('hook')) tether.toggle();
    if (input.pressedAction('returnPlank')) tether.requestReset();
    const rope = tether.update();
    pings.update(performance.now(), frame);
    signal.update(frame);
    rescue.update(frame);
    missions.update(performance.now());
    raceCtl.update(performance.now());
    teamMarkers.update(remotes, camera, { x: vehicle.body.translation().x, z: vehicle.body.translation().z });
    {
      const def = raceCtl.def;
      const trial = !raceCtl.active && testRun && !testRun.finished ? testRun : null; // no race on: the test run's next gate
      raceGates.set(def ?? trial?.def ?? null);
      const me = raceCtl.me;
      const raceGate = def && me && me.finishedMs === null && raceCtl.phaseAt(performance.now()) !== 'finished' ? me.gate : null;
      raceGates.update(raceGate ?? (trial ? trial.next : null));
      stepTestRun(performance.now());
      racePanel.update(raceCtl.view(performance.now()));
    }
    effects.update(frame);
    winchCtl.update(performance.now());
    mud.update(frame);
    drown.update(frame);
    missionPanel.update(missions.view(performance.now()), performance.now(), missions.completedAt);
    hud.rescueText = rescue.text;
    hud.setSignal(signal.enabled ? { strength: signal.strength, quality: signal.quality, lag: signal.lag } : null);
    // Reached a goal? Online the room announces it to everyone; alone we celebrate straight away.
    const here = vehicle.body.translation();
    for (const g of missions.running || !map.features.terrace ? [] : GOALS.filter((x) => !x.missionOnly)) {
      if (!reached(g, here.x, here.y, here.z) || performance.now() - (goalFiredAt.get(g.id) ?? -1e9) < GOAL_COOLDOWN_MS) continue;
      goalFiredAt.set(g.id, performance.now());
      if (net.status === 'on') net.sendGoal(g.id);
      else celebrate(g.id, 'You made it up.');
    }
    terrace.update(now / 1000, Math.max(0, Math.min(1, (celebrateUntil - performance.now()) / 2000)));
    yardBodies?.keep();
    if (missions.running && missions.info?.id === 'tutorial') {
      if (Math.hypot(here.x - SPAWN.x, here.z - SPAWN.z) > 16) learned.drive = true;
      if (vehicle.jumpCooldownLeft > 0) learned.hop = true;
      if (vehicle.nitro.active) learned.boost = true;
      if (vehicle.drift.active && Math.abs(vehicle.speed) > 3) learned.drift = true;
    } else if (learned.drive || learned.hop || learned.boost || learned.drift) Object.assign(learned, { drive: false, hop: false, boost: false, drift: false });
    {
      const v = vehicle.body.linvel();
      const movers = [{ x: here.x, y: here.y, z: here.z, vx: v.x, vz: v.z }];
      for (const rc of remotes.values()) {
        movers.push({ x: rc.position.x, y: rc.position.y, z: rc.position.z, vx: rc.velocity.x, vz: rc.velocity.z });
      }
      sceneryView.update(frame, movers);
    }
    fireworks.update(frame);
    hud.setPrompt(tether.prompt ?? winchCtl.prompt ?? toolsCtl.prompt());
    hud.setStuck(drown.banner ?? mud.banner);
    botCtl.update(frame);
    deadSignal.update(missions.info?.id === 'deadsignal', missions.info?.id === 'deadsignal' && missions.info.status === 'complete', frame);
    hud.setTeamLinks(signal.team());
    scenarioWorld.sync(missions.info);
    scenarioWorld.update(frame);
    toolsCtl.setOffered(missions.def?.tools);
    toolTiles.update(toolsCtl.offered, toolsCtl.tools.stock, toolsCtl.selected, !soloRace && (map.features.missions || net.status === 'on'));
    placedObjects.update(frame);
    hud.setGear(hasLowRange(role) ? (vehicle.gear === 'low' ? 'LOW RANGE (G)' : 'HIGH RANGE (G for low)') : null, vehicle.gear === 'low');

    if (input.jumpPressed() && !signal.cutOff) vehicle.requestJump();
    const winchPull = winchCtl.pull(performance.now());
    const raceHold = raceCtl.holding(performance.now()); // on the grid, lights not green
    let steps = 0;
    while (acc >= FIXED_DT && steps < 5) {
      vehicle.pushPlanar(rope.x + winchPull.x, rope.z + winchPull.z, FIXED_DT, winchPull.x !== 0 || winchPull.z !== 0);
      rescue.step(FIXED_DT);
      vehicle.step(raceHold ? { ...NO_INPUT, handbrake: true } : signal.filter(input.read(FIXED_DT), FIXED_DT, vehicle.forwardSpeed()), FIXED_DT);
      rivals?.step(FIXED_DT, performance.now());
      pw.world.step();
      vehicle.afterPhysics();
      rivals?.afterPhysics();
      const hard = tether.constrain(FIXED_DT);
      vehicle.changeVelocity(hard.x, hard.z);
      acc -= FIXED_DT;
      steps++;
    }
    if (steps === 5) acc = 0;
    if (vehicle.isOutOfBounds()) spawn(role, SPAWN.x, SPAWN.z, SPAWN_YAW);

    const drive = input.read(0);
    if (input.pressedAction('mute')) {
      audio.toggleMute();
      audioPanel.sync();
    }
    audio.horn(input.down('horn'));
    if (vehicle.consumeHop()) {
      audio.jump();
      const p = vehicle.body.translation();
      effects.burst(p.x, p.z, vehicle.surface, 0.2);
    }
    const hit = vehicle.consumeImpact();
    if (hit) {
      audio.impact(hit, vehicle.surface);
      // A landing throws up a ring of dust; a crash into something does not.
      if (hit.vertical > 0.5) {
        const p = vehicle.body.translation();
        effects.burst(p.x, p.z, vehicle.surface, hit.intensity, vehicle.body.linvel().x, vehicle.body.linvel().z);
      }
    }
    if (map.monster) {
      // The crowd: on its feet for a big jump or a crushed car, then it settles.
      if (vehicle.grounded === 0) airFor += frame;
      else {
        if (airFor > 0.6) {
          const big = Math.min(1, (airFor - 0.4) / 1.4);
          cheer = Math.max(cheer, 0.35 + big * 0.65);
          audio.cheer(0.35 + big * 0.65);
        }
        airFor = 0;
      }
      crush?.update(performance.now());
      cheer *= Math.exp(-frame * 0.7);
      arenaDecor?.crowd.update(now / 1000, cheer);
    }
    audio.update(
      { role, speed: vehicle.speed, throttle: drive.throttle, surface: vehicle.surface, groundedWheels: vehicle.grounded, braking: vehicle.braking, slide: vehicle.driftOut.intensity, boost: vehicle.nitro.active ? vehicle.nitro.blend : 0 },
      frame,
    );

    // Network: poses at 10 Hz while moving, 2 Hz when nearly still, none once parked.
    const boosting = vehicle.nitro.active;
    if (boosting && !wasBoosting) audio.whoosh();
    wasBoosting = boosting;
    if (boosting !== nitroSent) {
      nitroSent = boosting;
      net.sendNitro(boosting);
      battery.selfBoost(boosting, performance.now()); // our own boost shows at once; the room's snapshot confirms it
    }
    hud.setTeamBattery(net.status === 'on' && battery.known && !raceCtl.active ? battery.at(performance.now()).boosters : null);
    const horning = input.down('horn');
    if (horning !== hornSent) {
      hornSent = horning;
      net.sendHorn(horning);
    }
    if (net.status === 'on') {
      stillForMs = Math.abs(vehicle.speed) < 0.4 ? stillForMs + frame * 1000 : 0;
      const delay = nextPoseDelay(vehicle.speed, stillForMs);
      if (forcePose || (delay !== null && now - lastPoseAt >= delay)) {
        const t = vehicle.body.translation();
        const q = vehicle.body.rotation();
        net.sendPose({ x: t.x, y: t.y, z: t.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w, v: vehicle.speed, steer: vehicle.wheelState(0).steer });
        lastPoseAt = now;
        forcePose = false;
      }
    }
    const pose = vehicle.pose(acc / FIXED_DT);
    rivals?.update(performance.now(), frame, acc / FIXED_DT);
    xform.update(vehicle, pose, frame);
    const boostNow = vehicle.nitro.active ? vehicle.nitro.blend : 0;
    if (orbit.active) orbit.update(pose, frame, boostNow, input.look());
    else chase.update(pose, vehicle.speed, frame, boostNow);
    stage.followSun(new THREE.Vector3(pose.x, pose.y, pose.z));
    hud.setAudio(!audio.running ? 'locked' : audio.isMuted ? 'muted' : 'on');
    hud.update(vehicle, role);
    panel.setDriving(Math.abs(vehicle.speed) > 1.5);
    hints.update({ role, online: net.status === 'on', racing: raceCtl.active && raceCtl.isRacer, lowRange: hasLowRange(role), flipped: vehicle.isFlipped });
    carBar.update(role, now);
    grass.update(now / 1000, camera);
    const submitStart = performance.now();
    stage.renderer.info.reset();
    stage.render(frame);
    perf.frame(rawDt, submitStart - cpuStart, performance.now() - submitStart);
    autoQ.frame(rawDt);
    if (firstFrame) {
      firstFrame = false;
      loading.hide();
    }
    // A solo race: the lights start once the track is on screen, a moment after loading, never behind the loading screen.
    if (rivalsWelcomed && !rivalsStarted) {
      rivalsStarted = true;
      window.setTimeout(setupRivals, 900);
    }
  });
}

void boot();
