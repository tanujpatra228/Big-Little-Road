import { DrownState, isSubmerged, type DrySpot } from '../../shared/drown';
import { WATER_LEVEL, type Terrain } from '../../shared/terrain';
import type { Vehicle } from '../physics/vehicle';

export interface DrownDeps {
  vehicle: () => Vehicle;
  terrain: Terrain;
  /** Half the car's height, for the submerged test. */
  halfHeight: () => number;
  /** False where there is no water to speak of (the Moon). */
  enabled: () => boolean;
  toast: (title: string, sub?: string, ms?: number) => void;
  /** Called once when the car drowns (asks the team for a tow). */
  onDrowned: () => void;
}

/** How far above the water the ground must be to count as dry land (m). */
const DRY_MARGIN = 0.2;

/**
 * Drowning on this player's screen. While the car is under water, or drowned and still drying, it has no power: the
 * vehicle is told `powered = false`. The rules are in shared/drown.ts.
 */
export class DrownController {
  readonly state = new DrownState();
  /** The words for the middle of the screen while drowned, or null. */
  banner: string | null = null;
  private submerged = false;

  constructor(private readonly d: DrownDeps) {}

  /** Does the car have power right now. */
  get powered(): boolean {
    return !this.d.enabled() || this.state.powered(this.submerged);
  }

  get drowned(): boolean {
    return this.state.drowned;
  }

  /** The last dry place, for R to put the car back on. */
  get lastDry(): DrySpot | null {
    return this.state.lastDry;
  }

  /** Is the car under water or drowned: R takes it to dry ground. */
  get needsRescue(): boolean {
    return this.d.enabled() && (this.submerged || this.state.drowned);
  }

  /** The car was put somewhere new (reset, respawn): forget being drowned. */
  reset(): void {
    this.state.reset();
    this.submerged = false;
    this.banner = null;
    this.d.vehicle().powered = true;
  }

  update(dt: number): void {
    const v = this.d.vehicle();
    if (!this.d.enabled()) {
      v.powered = true;
      this.banner = null;
      return;
    }
    const t = v.body.translation();
    const q = v.body.rotation();
    this.submerged = isSubmerged(t.y, this.d.halfHeight(), WATER_LEVEL);
    const ev = this.state.update(dt, {
      submerged: this.submerged,
      speed: Math.abs(v.speed),
      dry: this.d.terrain.heightAt(t.x, t.z) > WATER_LEVEL + DRY_MARGIN,
      x: t.x,
      z: t.z,
      yaw: Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z)),
    });
    v.powered = this.powered;
    if (ev === 'drowned') {
      this.d.toast('Drowned', 'Electronics off. Get winched out by the Hauler (Z), or press R for dry ground.', 4600);
      this.d.onDrowned();
    } else if (ev === 'revived') this.d.toast('Dried out', 'Back in action.', 2000);
    if (this.state.drowned) this.banner = this.submerged || this.state.dryTimer === 0 ? 'DROWNED  ·  electronics off  ·  get winched out (Z), or press R for dry ground' : `Drying out... ${Math.max(0, Math.ceil(2 - this.state.dryTimer))} s`;
    else this.banner = this.submerged ? 'Under water! Get out before you stop' : null;
  }
}
