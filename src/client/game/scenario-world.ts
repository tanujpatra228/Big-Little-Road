import * as THREE from 'three';
import { SCENARIO_MISSIONS, bridgeAt, scenarioClearings, scenarioFor, scenarioShapes, stampScenario, yardObstacles, type Scenario, type YardObstacles } from '../../shared/scenario';
import { Surface } from '../../shared/surfaces';
import type { Terrain } from '../../shared/terrain';
import { addShapes, replaceGround, type PhysicsWorld } from '../physics/world';
import type { Grass } from '../render/grass';
import { ScenarioView } from '../render/scenario-view';
import { buildTerrainMesh, disposeTerrainMesh } from '../render/terrain-mesh';

export interface ScenarioWorldDeps {
  terrain: Terrain;
  pw: PhysicsWorld;
  scene: THREE.Scene;
  grass: Grass;
  renderer: THREE.WebGLRenderer;
  bakeOn: boolean;
  /** The terrain mesh was swapped for a new one. */
  onTerrain: (group: THREE.Group) => void;
  /** The yard changed: bring a car that is now in a pond or a pit back to dry land. */
  onRebuilt: (sc: Scenario | null) => void;
}

/**
 * Rebuilds the backyard in place for a mission run: it digs the run's ponds and pits into the terrain, swaps the
 * physics ground, adds the bridges and bales, and redraws the ground and the grass. The same seed gives the same
 * yard on every screen (shared/scenario.ts); with no scenario the yard goes back to how it always is.
 */
export class ScenarioWorld {
  private readonly heights: Float32Array;
  private readonly surfaces: Uint8Array;
  private obstacles: YardObstacles | null = null;
  private colliders: PhysicsWorld['ground'][] = [];
  private view: ScenarioView | null = null;
  private terrainGroup: THREE.Group | null = null;
  private key = '';
  /** The scenario in play, or null. */
  current: Scenario | null = null;

  constructor(private readonly d: ScenarioWorldDeps) {
    this.heights = d.terrain.heights.slice();
    this.surfaces = d.terrain.surfaces.slice();
  }

  /** The terrain mesh that is on screen now (the first one is handed in, rebuilds replace it). */
  adopt(group: THREE.Group): void {
    this.terrainGroup = group;
  }

  /** Call every frame with the running mission's id and seed (or null). Does nothing unless they changed. */
  sync(mission: { id: string; seed?: number } | null): void {
    const wants = mission && mission.seed !== undefined && SCENARIO_MISSIONS.includes(mission.id) ? mission : null;
    const key = wants ? `${wants.id}:${wants.seed}` : '';
    if (key === this.key) return;
    this.key = key;
    this.rebuild(wants ? scenarioFor(wants.id, wants.seed!, this.d.terrain, (this.obstacles ??= yardObstacles(this.d.terrain))) : null);
    this.d.onRebuilt(this.current);
  }

  private rebuild(sc: Scenario | null): void {
    const { terrain, pw, scene, grass } = this.d;
    terrain.heights.set(this.heights);
    terrain.surfaces.set(this.surfaces);
    if (sc) stampScenario(terrain, sc);
    this.current = sc;
    // Bridges are firm ground: a deck over water drives like tarmac, not like a pond.
    const base = this.d.terrain;
    pw.terrain = sc && sc.bridges.length ? { ...base, surfaceAt: (x, z) => (bridgeAt(sc, x, z) ? Surface.Tarmac : base.surfaceAt(x, z)) } : base;
    replaceGround(pw);
    for (const c of this.colliders) pw.world.removeCollider(c, true);
    this.colliders = sc ? addShapes(pw, scenarioShapes(sc)) : [];
    if (this.terrainGroup) {
      scene.remove(this.terrainGroup);
      disposeTerrainMesh(this.terrainGroup);
    }
    this.terrainGroup = buildTerrainMesh(terrain, this.d.renderer, this.d.bakeOn);
    scene.add(this.terrainGroup);
    this.d.onTerrain(this.terrainGroup);
    grass.regrow(sc ? scenarioClearings(sc) : []);
    this.view?.dispose();
    this.view = sc ? new ScenarioView(sc, terrain) : null;
    if (this.view) scene.add(this.view.group);
  }

  update(dt: number): void {
    this.view?.update(dt);
  }
}
