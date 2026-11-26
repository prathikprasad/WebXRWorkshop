import {
  createSystem,
  Entity,
  Grabbed,
  InputComponent,
  Object3D,
  OneHandGrabbable,
  PhysicsBody,
  PhysicsManipulation,
  PhysicsShape,
  PhysicsShapeType,
  PhysicsState,
  PhysicsSystem,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
  XRMesh,
  XRPlane,
} from '@iwsdk/core';
import { Throwable } from './components.js';
import {
  Beam,
  Blackout,
  Bursts,
  ErrorPopups,
  Fire,
  Galaxy,
  Grove,
  Notifications,
  PaperBirds,
  Particles,
  Sign,
  Snooze,
  StressMeter,
} from './fx.js';
import { CATALOG, centered, ThrowableDef } from './models.js';
import { sfx, unlockAudio } from './sfx.js';
import { Boss, YELL_STRESS_PER_SEC } from './boss.js';

// Layout in the local-floor space: the player starts at the origin facing -Z.
const FIRE_SCALE = 2;
// 2 m out so the big fire (about 1.8 m across, flames about 1.8 m tall) stays comfortably in front of you.
const FIRE_POS = new Vector3(0, 0, -2);
const BURN_RADIUS = 0.25 * FIRE_SCALE; // horizontal distance from the fire centre that counts as "in"
const BURN_HEIGHT = 0.6 * FIRE_SCALE; // roughly the flame height
const RESPAWN_DELAY = 2.5;
const REST_RESET = 6; // seconds an object may lie on the floor before floating home
const PULL_SPEED = 4; // m/s cap for the trigger pull
const MAX_THROW = 9; // m/s cap on release velocity so a hand twitch can't launch things across the room
const THROW_WINDOW = 0.1; // seconds of hand motion averaged into the release velocity
// ponytail: furniture taller than this is skipped so its box can't overlap (and eject) the floating objects.
const MAX_FURNITURE_TOP = 0.85;
const HANDS = ['left', 'right'] as const;
const SLOWMO = 5; // seconds of hourglass slow motion
// Object spots, all to your left and right so the lane straight ahead to the fire stays clear
// (nothing within ±35° of forward) and nothing sits behind your shoulder (all within 100°).
// [degrees from forward (− = left), height, distance]. Four rows per side, filled in catalog
// order, alternating left/right: waist first (easiest to reach), then chest, knee, head.
// Neighbours in a row are ~24 cm apart, enough for the widest object (the laptop) beside any other.
// 30 spots for 27 objects; if the catalog ever outgrows them, extras wait in line (carousel).
const SPOTS: [number, number, number][] = [];
const row = (degs: number[], y: number, r: number) => degs.forEach((d) => SPOTS.push([-d, y, r], [d, y, r]));
row([38, 60, 82], 0.95, 0.62); // waist
row([40, 59, 78, 97], 1.28, 0.72); // chest
row([38, 58, 78, 98], 0.62, 0.7); // knee
row([40, 57, 74, 91], 1.6, 0.8); // head
// Spots for pinecone trees around the fire (radians from "behind the fire", away from the player).
const TREE_SPOTS = [-0.9, 0.9, -0.45, 0.45, -1.35, 1.35];
const PARK = new Vector3(0, -50, 0); // where waiting objects are kept: far below the floor, invisible
const rand = (a: number, b: number) => a + Math.random() * (b - a);

interface Live {
  def: ThrowableDef;
  respawnAt: number;
  restTime: number;
  thrown: boolean;
  /** Recent held positions [x, y, z, t] for computing the throw velocity on release. */
  trail: number[][];
  /** Index into SPOTS, or -1 while waiting in line (parked). */
  spot: number;
}

export class WTFireSystem extends createSystem({
  throwables: { required: [Throwable] },
  free: { required: [Throwable], excluded: [Grabbed] },
  held: { required: [Throwable, Grabbed] },
  furniture: { required: [XRMesh] },
  planes: { required: [XRPlane] },
}) {
  private fire!: Fire;
  private bursts!: Bursts;
  private popups!: ErrorPopups;
  private meter!: StressMeter;
  private blackout!: Blackout;
  private physics!: PhysicsSystem;
  private live = new Map<Entity, Live>();
  private colliders = new Map<Entity, Entity>();
  private stress = 100; // float: the boss raises it a little every frame; shown rounded
  private boss!: Boss;
  private forward = new Vector3();
  private found = new Set<string>();
  private head = new Vector3();
  private p = new Vector3();
  private v2 = new Vector2();
  private floor!: Entity;
  private floorY = 0; // real floor height from plane detection; local-floor y=0 until then
  private appliedFloorY = 0;
  private identity = new Quaternion();
  private ray = new Raycaster();
  private dir = new Vector3();
  private vel: [number, number, number] = [0, 0, 0];
  private roots: Object3D[] = [];
  private pulling: Record<(typeof HANDS)[number], Entity | null> = { left: null, right: null };
  private birds!: PaperBirds;
  private notes!: Notifications;
  private grove!: Grove;
  private sign!: Sign;
  private slowUntil = -99;
  private slowFactor = 0.2; // effect speed during slow motion (hourglass 0.2, seashell 0.5)
  private magnetUntil = -99;
  private queue: Entity[] = [];
  private beam!: Beam;
  private galaxy!: Galaxy;
  private snooze!: Snooze;
  private treesPlanted = 0;
  private handPos = [new Vector3(), new Vector3()];
  private fireTop = new Vector3();
  private meteorHit = (at: Vector3) => {
    this.bursts.explosion(at, 0xff7a2a, 40, 2.5);
    sfx.thud();
  };
  private onPop = (at: Vector3) => {
    sfx.bubblePop();
    this.bursts.sparks(at, 0xff3b30);
    this.relieve(2);
  };

  init() {
    this.physics = this.world.getSystem(PhysicsSystem)!;

    this.fire = new Fire(FIRE_SCALE);
    this.fire.group.position.copy(FIRE_POS);
    this.world.createTransformEntity(this.fire.group);

    this.bursts = new Bursts();
    this.world.createTransformEntity(this.bursts.group);

    this.popups = new ErrorPopups();
    this.popups.group.position.copy(FIRE_POS);
    this.world.createTransformEntity(this.popups.group);

    this.meter = new StressMeter();
    // Centred just behind the fire and above the flames, so the floating objects never cover it.
    // Scaled up so it reads from the player's spot: bar about 1.25–2.75 m, label just above.
    this.meter.group.scale.setScalar(3);
    this.meter.group.position.set(FIRE_POS.x, 2.0, FIRE_POS.z - 0.6);
    this.world.createTransformEntity(this.meter.group);
    this.meter.set(this.stress, 0, CATALOG.length);

    this.boss = new Boss();
    this.world.createTransformEntity(this.boss.group);

    this.blackout = new Blackout(this.world.camera);

    this.birds = new PaperBirds();
    this.world.createTransformEntity(this.birds.mesh);
    this.notes = new Notifications();
    this.world.createTransformEntity(this.notes.group);
    this.grove = new Grove();
    this.world.createTransformEntity(this.grove.group);
    // The WTFire?! title (same art as the extinguisher pop-up), always up top above the stress meter.
    const logo = new Sign('WTFire?!');
    logo.mesh.visible = true;
    logo.mesh.scale.setScalar(2.8); // about 2.5 m wide
    logo.mesh.position.set(FIRE_POS.x, 3.75, FIRE_POS.z - 0.6);
    this.world.createTransformEntity(logo.mesh);
    this.sign = new Sign('WTFire?!');
    this.sign.mesh.position.set(FIRE_POS.x, 2.4, FIRE_POS.z);
    this.world.createTransformEntity(this.sign.mesh);
    this.beam = new Beam();
    this.world.createTransformEntity(this.beam.group);
    this.galaxy = new Galaxy();
    this.world.createTransformEntity(this.galaxy.group);
    this.snooze = new Snooze();
    this.world.createTransformEntity(this.snooze.group);

    // Floor slab is 2 m thick so fast throws can't tunnel through it in one physics step.
    // Its top starts at local-floor y=0 and snaps to the detected floor plane (see syncFloor).
    // ponytail: room walls are not colliders yet; add vertical XRPlane boxes if throws through walls feel wrong.
    this.floor = this.world.createTransformEntity(new Object3D());
    this.floor.object3D!.position.y = -1;
    this.floor.addComponent(PhysicsShape, { shape: PhysicsShapeType.Box, dimensions: [20, 2, 20], friction: 0.8 });
    this.floor.addComponent(PhysicsBody, { state: PhysicsState.Static });

    CATALOG.forEach((def, i) => this.spawn(def, i));

    this.queries.held.subscribe('qualify', (e) => {
      unlockAudio();
      const s = this.live.get(e);
      if (s) {
        s.thrown = true;
        s.trail.length = 0;
      }
      for (const h of HANDS) if (this.pulling[h] === e) this.pulling[h] = null;
      this.makeThrowable(e);
    });

    // On release, replace the physics engine's leftover hand-tracking velocity (which can spike)
    // with the hand's average velocity over the last THROW_WINDOW seconds.
    this.queries.held.subscribe('disqualify', (e) => {
      const s = this.live.get(e);
      if (!s || s.trail.length < 2 || !e.object3D) return;
      const a = s.trail[0];
      const b = s.trail[s.trail.length - 1];
      const span = Math.max(b[3] - a[3], 1 / 90);
      this.vel[0] = (b[0] - a[0]) / span;
      this.vel[1] = (b[1] - a[1]) / span;
      this.vel[2] = (b[2] - a[2]) / span;
      const speed = Math.hypot(...this.vel);
      if (speed > MAX_THROW) for (let i = 0; i < 3; i++) this.vel[i] *= MAX_THROW / speed;
      if (speed < 1e-3) this.vel[1] = -1e-3; // PhysicsManipulation treats [0,0,0] as "no change"
      this.makeThrowable(e);
      e.addComponent(PhysicsManipulation, { linearVelocity: [...this.vel] });
    });

    // Real furniture from scene understanding becomes static boxes, so throws bounce off tables.
    this.queries.furniture.subscribe('qualify', (e) => this.addFurnitureCollider(e));
    this.queries.furniture.subscribe('disqualify', (e) => {
      this.colliders.get(e)?.dispose();
      this.colliders.delete(e);
    });

    const onDown = () => unlockAudio();
    document.addEventListener('pointerdown', onDown);
    const onSession = () => {
      const s = this.world.renderer.xr.getSession();
      s?.addEventListener('selectstart', onDown);
      s?.addEventListener('squeezestart', onDown);
    };
    this.world.renderer.xr.addEventListener('sessionstart', onSession);
    this.cleanupFuncs.push(
      () => document.removeEventListener('pointerdown', onDown),
      () => this.world.renderer.xr.removeEventListener('sessionstart', onSession),
    );
  }

  /** Normal gravity and light damping: what a thrown or dropped object needs. */
  private makeThrowable(e: Entity) {
    e.setValue(PhysicsBody, 'gravityFactor', 1);
    e.setValue(PhysicsBody, 'linearDamping', 0.05);
    e.setValue(PhysicsBody, 'angularDamping', 0.1);
  }

  private spawn(def: ThrowableDef, i: number) {
    const { root, size } = centered(def.build());
    const spot = i < SPOTS.length ? i : -1;
    const home = spot >= 0 ? spotPos(spot, new Vector3()) : PARK.clone();
    root.position.copy(home);
    const e = this.world.createTransformEntity(root);
    e.addComponent(Throwable, { kind: def.kind });
    e.getVectorView(Throwable, 'home').set([home.x, home.y, home.z]);
    // ponytail: box collider from the model's bounds for every shape; ConvexHull if rolling looks wrong.
    e.addComponent(PhysicsShape, {
      shape: PhysicsShapeType.Box,
      dimensions: [size.x, size.y, size.z],
      restitution: 0.3,
      friction: 0.6,
    });
    // Floats weightless until first grabbed.
    e.addComponent(PhysicsBody, { state: PhysicsState.Dynamic, gravityFactor: 0, linearDamping: 3, angularDamping: 3 });
    // Squeeze (or pinch) when in reach grabs it. Far away, the trigger ray pulls it to the hand
    // (see pull()). IWSDK allows one grab component per entity, so the pull is custom code.
    e.addComponent(OneHandGrabbable);
    this.live.set(e, { def, respawnAt: 0, restTime: 0, thrown: false, trail: [], spot });
    this.roots.push(root);
    if (spot < 0) {
      root.visible = false;
      this.queue.push(e);
    }
  }

  private sendHome(e: Entity) {
    const h = e.getVectorView(Throwable, 'home');
    this.p.set(h[0], h[1] + this.floorY, h[2]);
    this.physics.setBodyTransform(e, { position: this.p, quaternion: this.identity });
    e.setValue(PhysicsBody, 'gravityFactor', 0);
    e.setValue(PhysicsBody, 'linearDamping', 3);
    e.setValue(PhysicsBody, 'angularDamping', 3);
    const s = this.live.get(e)!;
    s.thrown = false;
    s.restTime = 0;
    for (const h of HANDS) if (this.pulling[h] === e) this.pulling[h] = null;
  }

  private entityOf(o: Object3D | null): Entity | undefined {
    for (; o; o = o.parent) for (const [e] of this.live) if (e.object3D === o) return e;
    return undefined;
  }

  /**
   * Trigger pull: aim the controller ray at an object and hold the trigger; it floats to your
   * hand and hovers there so you can squeeze to grab it. Let go of the trigger mid-flight and it drops.
   * ponytail: manual raycast because OneHandGrabbable denies ray events on the object (so
   * RayInteractable can't be used here); a linear scan of the visible objects.
   */
  private pull() {
    for (const hand of HANDS) {
      const pad = this.input.xr.gamepads[hand];
      if (!pad) continue;
      if (pad.getButtonDown(InputComponent.Trigger)) {
        const raySpace = this.player.raySpaces[hand];
        raySpace.getWorldPosition(this.p);
        raySpace.getWorldDirection(this.dir).negate(); // controller rays point down -Z
        this.ray.set(this.p, this.dir);
        const hit = this.ray.intersectObjects(this.roots.filter((o) => o.visible), true)[0];
        const e = this.entityOf(hit?.object ?? null);
        if (e && !e.hasComponent(Grabbed)) {
          this.pulling[hand] = e;
          this.live.get(e)!.thrown = true;
          e.setValue(PhysicsBody, 'gravityFactor', 0);
          sfx.whoosh();
        }
      }
      const e = this.pulling[hand];
      if (!e?.object3D) continue;
      if (!pad.getButtonPressed(InputComponent.Trigger)) {
        this.pulling[hand] = null;
        this.makeThrowable(e); // released before catching it: it drops
        continue;
      }
      // Velocity toward the grip, slowing as it arrives so it hovers in reach.
      this.player.gripSpaces[hand].getWorldPosition(this.dir);
      e.object3D.getWorldPosition(this.p);
      this.dir.sub(this.p);
      const d = this.dir.length();
      const speed = Math.min(PULL_SPEED, d * 6);
      if (d > 1e-3) this.dir.multiplyScalar(speed / d);
      this.vel[0] = this.dir.x;
      this.vel[1] = this.dir.y || 1e-4;
      this.vel[2] = this.dir.z;
      if (!e.hasComponent(PhysicsManipulation)) e.addComponent(PhysicsManipulation, { linearVelocity: [...this.vel] });
    }
  }

  private burn(e: Entity, s: Live, t: number) {
    const { def } = s;
    this.rotateOut(e, s, t);

    this.fire.flare(def.tint);
    this.bursts.sparks(FIRE_POS, def.tint);
    sfx.whoosh();

    this.found.add(def.kind);
    this.relieve(def.stress);
    this.fireTop.set(FIRE_POS.x, this.floorY + 0.45 * FIRE_SCALE, FIRE_POS.z);

    switch (def.reaction) {
      case 'fireworks':
        for (let i = 0; i < 5; i++) {
          this.bursts.later(t + 0.3 + i * 0.45, () =>
            this.bursts.firework(this.p.set(FIRE_POS.x + (Math.random() - 0.5) * 1.4, 2.2 + Math.random() * 0.6, FIRE_POS.z + (Math.random() - 0.5) * 0.8)),
          );
        }
        break;
      case 'blackout':
        this.blackout.trigger(t);
        break;
      case 'error':
        this.popups.trigger(t);
        break;
      case 'jingle':
        sfx.jingle();
        this.bursts.snow(this.head);
        break;
      case 'party':
        sfx.party();
        this.fire.party(8, t);
        for (let i = 0; i < 3; i++) this.bursts.later(t + i * 1.6, () => this.bursts.confetti(FIRE_POS));
        break;
      case 'slowmo':
        this.slowUntil = t + SLOWMO;
        this.slowFactor = 0.2;
        this.bursts.timeRing(this.fireTop);
        sfx.slowmo();
        break;
      case 'sleep':
        this.snooze.trigger(this.head, t);
        this.fire.dim(0.45, t + 10); // the fire dozes off too
        sfx.lullaby();
        break;
      case 'freeze':
        this.fire.dim(0.12, t + 2.5);
        this.bursts.steam(FIRE_POS);
        sfx.hiss();
        this.bursts.later(t + 2.5, () => {
          this.fire.flare(0xff6a1a);
          this.bursts.sparks(FIRE_POS, 0xffb040);
          sfx.whoosh();
        });
        break;
      case 'lightning':
        this.fire.electric(t + 4.5);
        for (let i = 0; i < 14; i++) this.bursts.later(t + 0.2 + i * 0.28, () => this.zap());
        break;
      case 'birds':
        this.birds.trigger(FIRE_POS);
        sfx.flutter();
        break;
      case 'notifications':
        this.notes.trigger(this.head, t);
        for (let i = 0; i < 4; i++) this.bursts.later(t + i * 0.25, sfx.ding);
        break;
      case 'extinguish':
        this.fire.dim(0, t + 2.6);
        this.bursts.foam(FIRE_POS);
        sfx.foam();
        this.bursts.later(t + 0.6, sfx.trombone);
        this.bursts.later(t + 2.6, () => {
          this.fire.flare(0xff5a14);
          this.bursts.sparks(FIRE_POS, 0xffa030);
          this.sign.show(t + 2.6);
          sfx.pop();
        });
        break;
      case 'feathers':
        this.bursts.feathers(this.fireTop, this.head);
        sfx.flutter();
        break;
      case 'fizz':
        this.fire.hold(0x8b4513, t + 4);
        this.bursts.fizz(this.fireTop);
        this.bursts.later(t + 0.5, () => this.bursts.fizz(this.fireTop));
        sfx.psst();
        break;
      case 'bubblewrap':
        for (let i = 0; i < 3; i++) this.bursts.later(t + i * 0.5, () => this.bursts.bubbles(this.fireTop));
        break;
      case 'popcorn':
        for (let i = 0; i < 7; i++) {
          const at = t + 0.2 + i * 0.3;
          this.bursts.later(at, () => this.bursts.popcorn(this.fireTop));
          for (let k = 0; k < 4; k++) this.bursts.later(at + k * 0.06, sfx.kernelPop);
        }
        break;
      case 'spicy':
        this.fire.hold(0xff1500, t + 5);
        this.fire.dim(4, t + 5); // "dim" above 1 holds the flames extra big
        this.bursts.explosion(this.fireTop, 0xff2000, 200, 4);
        for (let i = 0; i < 9; i++) {
          this.bursts.later(t + 0.1 + i * 0.5, () => {
            this.bursts.flameJet(this.fireTop);
            this.bursts.sparks(FIRE_POS, i % 2 ? 0xff6000 : 0xff2000);
          });
          if (i % 3 === 0) this.bursts.later(t + 0.1 + i * 0.5, sfx.whoosh);
        }
        sfx.sizzle();
        break;
      case 'ocean':
        this.fire.hold(0x2fe0d0, t + 6);
        this.slowUntil = t + 6;
        this.slowFactor = 0.5;
        sfx.waves();
        break;
      case 'gold':
        for (let i = 0; i < 4; i++) this.bursts.later(t + i * 0.5, () => this.bursts.gold(this.fireTop));
        for (let i = 0; i < 8; i++) this.bursts.later(t + 0.2 + i * 0.25, sfx.ching);
        break;
      case 'magnet':
        this.magnetUntil = t + 1.4;
        sfx.hum();
        break;
      case 'rain':
        this.fire.dim(0.3, t + 4.5);
        for (let i = 0; i < 16; i++) this.bursts.later(t + i * 0.28, () => this.bursts.rain(this.head));
        sfx.rain();
        this.bursts.later(t + 4.5, () => {
          this.fire.flare(0xff6a1a);
          sfx.whoosh();
        });
        break;
      case 'beam':
        this.beam.group.position.copy(this.fireTop);
        this.beam.show(t);
        sfx.saber();
        break;
      case 'prism':
        this.fire.hold(0xa040ff, t + 5);
        for (let i = 0; i < 5; i++) this.bursts.later(t + i * 0.6, () => this.bursts.sparkleUp(this.fireTop));
        sfx.crystal();
        break;
      case 'meteors':
        for (let i = 0; i < 8; i++) {
          const at = t + 0.2 + i * 0.35;
          this.bursts.later(at, () => {
            // From high up behind the fire (through your ceiling, in mixed reality) down into the flames.
            this.dir.set(FIRE_POS.x + rand(-2.5, 2.5), this.floorY + 4.5, FIRE_POS.z + rand(-3, -1.5));
            this.p.set(this.fireTop.x + rand(-0.3, 0.3), this.fireTop.y, this.fireTop.z + rand(-0.3, 0.3));
            this.bursts.meteor(this.dir, this.p, 0.9, this.meteorHit);
          });
        }
        break;
      case 'galaxy':
        this.galaxy.group.position.set(FIRE_POS.x, this.fireTop.y + 0.8, FIRE_POS.z);
        this.galaxy.trigger();
        sfx.galaxy();
        break;
      case 'torpedo':
        sfx.whistle();
        this.bursts.later(t + 1, () => {
          this.bursts.explosion(this.fireTop, 0x4fb8ff, 260, 5);
          this.p.set(FIRE_POS.x, this.floorY, FIRE_POS.z);
          this.bursts.shockRing(this.p);
          this.fire.flare(0x4fb8ff);
          sfx.boom();
        });
        break;
      case 'grow': {
        const a = TREE_SPOTS[this.treesPlanted++ % TREE_SPOTS.length];
        const r = 0.5 * FIRE_SCALE; // just outside the log ring
        this.grove.plant(FIRE_POS.x + Math.sin(a) * r, this.floorY, FIRE_POS.z - Math.cos(a) * r, t);
        sfx.grow();
        break;
      }
    }
  }

  /**
   * Carousel: the burned object goes to the back of the line (parked, hidden) and the next
   * waiting object takes its spot, popping in after RESPAWN_DELAY.
   */
  private rotateOut(e: Entity, s: Live, t: number) {
    const spot = s.spot;
    if (spot < 0) return; // already waiting in line (can't normally burn, but stay safe)
    e.object3D!.visible = false;
    s.spot = -1;
    e.getVectorView(Throwable, 'home').set([PARK.x, PARK.y, PARK.z]);
    this.sendHome(e);
    this.queue.push(e);

    const next = this.queue.shift()!;
    const ns = this.live.get(next)!;
    spotPos(spot, this.dir);
    next.getVectorView(Throwable, 'home').set([this.dir.x, this.dir.y, this.dir.z]);
    ns.spot = spot;
    ns.respawnAt = t + RESPAWN_DELAY;
    next.object3D!.visible = false;
    this.sendHome(next);
  }

  /** Lower stress (burns, popped notifications); at 0 the fire turns calm. */
  private relieve(amount: number) {
    const before = this.stress;
    this.stress = Math.max(0, this.stress - amount);
    this.meter.set(Math.round(this.stress), this.found.size, CATALOG.length);
    if (before > 0 && this.stress === 0) {
      this.fire.calm();
      sfx.chime();
    }
  }

  /** Raise stress (the boss yelling at you). Leaving calm turns the fire orange again. */
  private addStress(amount: number) {
    if (this.stress === 0) this.fire.calm(false);
    this.stress = Math.min(100, this.stress + amount);
    this.meter.set(Math.round(this.stress), this.found.size, CATALOG.length);
  }

  /** Battery: one lightning bolt from the flames to a random floating object (or into the air). */
  private zap() {
    const targets = this.roots.filter((o) => o.visible);
    const target = targets[Math.floor(Math.random() * targets.length)];
    if (target) target.getWorldPosition(this.p);
    else this.p.set(FIRE_POS.x + (Math.random() - 0.5), this.floorY + 2.3, FIRE_POS.z);
    this.bursts.bolt(this.fireTop, this.p, this.head);
    sfx.zap();
  }

  private addFurnitureCollider(e: Entity) {
    if (!e.getValue(XRMesh, 'isBounded3D') || !e.object3D) return;
    const min = e.getVectorView(XRMesh, 'min');
    const max = e.getVectorView(XRMesh, 'max');
    e.object3D.getWorldPosition(this.p);
    if (this.p.y + max[1] > this.floorY + MAX_FURNITURE_TOP) return;
    const o = new Object3D();
    e.object3D.updateWorldMatrix(true, false);
    e.object3D.matrixWorld.decompose(o.position, o.quaternion, o.scale);
    o.position.add(
      new Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2).applyQuaternion(o.quaternion),
    );
    o.scale.set(1, 1, 1);
    const c = this.world.createTransformEntity(o);
    c.addComponent(PhysicsShape, {
      shape: PhysicsShapeType.Box,
      dimensions: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
      friction: 0.7,
    });
    c.addComponent(PhysicsBody, { state: PhysicsState.Static });
    this.colliders.set(e, c);
  }

  /** Track the lowest detected horizontal plane as the real floor and move the fire + slab onto it. */
  private syncFloor() {
    let y = Infinity;
    for (const e of this.queries.planes.entities) {
      const plane = e.getValue(XRPlane, '_plane') as { orientation?: string; semanticLabel?: string } | undefined;
      if (!e.object3D || plane?.orientation !== 'horizontal') continue;
      e.object3D.getWorldPosition(this.p);
      if (plane.semanticLabel === 'floor' || this.p.y < 0.4) y = Math.min(y, this.p.y);
    }
    if (y !== Infinity) this.floorY = y;
    if (Math.abs(this.floorY - this.appliedFloorY) < 0.01 || !this.floor.getValue(PhysicsBody, '_engineBody')) return;
    this.appliedFloorY = this.floorY;
    this.p.set(0, this.floorY - 1, 0);
    this.physics.setBodyTransform(this.floor, { position: this.p, quaternion: this.identity });
    this.fire.group.position.y = this.popups.group.position.y = this.floorY;
  }

  update(delta: number, t: number) {
    const dt = Math.min(delta, 0.05); // a paused tab or XR blur must not fast-forward particles
    this.player.head.getWorldPosition(this.head);

    // Point sizes are in metres: scale by half the per-eye render height.
    const r = this.world.renderer;
    const eye = r.xr.isPresenting ? r.xr.getCamera().cameras[0]?.viewport : undefined;
    Particles.uniforms.uScale.value = (eye ? eye.w : r.getDrawingBufferSize(this.v2).y) / 2;
    this.syncFloor();
    this.pull();

    for (const e of this.queries.held.entities) {
      const s = this.live.get(e);
      if (!s || !e.object3D) continue;
      e.object3D.getWorldPosition(this.p);
      s.trail.push([this.p.x, this.p.y, this.p.z, t]);
      while (s.trail.length > 2 && t - s.trail[0][3] > THROW_WINDOW) s.trail.shift();
    }

    for (const e of this.queries.free.entities) {
      const s = this.live.get(e);
      if (!s || !e.object3D || s.spot < 0) continue; // parked in the carousel queue

      if (!e.object3D.visible) {
        if (t >= s.respawnAt) {
          e.object3D.visible = true;
          e.object3D.scale.setScalar(0.01);
        }
        continue;
      }
      if (e.object3D.scale.x < 1) e.object3D.scale.setScalar(Math.min(1, e.object3D.scale.x + dt * 4));
      e.object3D.getWorldPosition(this.p);

      if (!s.thrown && t < this.magnetUntil) {
        // Magnet: tug every floating object toward the fire; the spring below brings them back after.
        this.dir.set(FIRE_POS.x - this.p.x, 0, FIRE_POS.z - this.p.z).normalize();
        this.vel[0] = this.dir.x * 1.3;
        this.vel[1] = (this.floorY + 1.1 - this.p.y) * 2 || 1e-4;
        this.vel[2] = this.dir.z * 1.3;
        if (!e.hasComponent(PhysicsManipulation)) e.addComponent(PhysicsManipulation, { linearVelocity: [...this.vel] });
        continue;
      }
      if (!s.thrown) {
        // Floating at home: spring back if anything nudged it, so the arc never scatters.
        const h = e.getVectorView(Throwable, 'home');
        this.vel[0] = (h[0] - this.p.x) * 3;
        this.vel[1] = (h[1] + this.floorY - this.p.y) * 3;
        this.vel[2] = (h[2] - this.p.z) * 3;
        if (Math.hypot(...this.vel) > 0.03 && !e.hasComponent(PhysicsManipulation)) {
          e.addComponent(PhysicsManipulation, { linearVelocity: [...this.vel] });
        }
        continue;
      }

      const dx = this.p.x - FIRE_POS.x;
      const dz = this.p.z - FIRE_POS.z;
      if (dx * dx + dz * dz < BURN_RADIUS * BURN_RADIUS && this.p.y < this.floorY + BURN_HEIGHT) {
        this.burn(e, s, t);
        continue;
      }

      const v = e.getVectorView(PhysicsBody, '_linearVelocity');
      // A thrown asteroid burns up like a real one: fire streak while it flies.
      if (s.def.kind === 'asteroid' && v[0] * v[0] + v[1] * v[1] + v[2] * v[2] > 2) this.bursts.flameTrail(this.p);

      const resting = this.p.y < this.floorY + 0.5 && v[0] * v[0] + v[1] * v[1] + v[2] * v[2] < 0.01;
      s.restTime = resting ? s.restTime + dt : 0;
      // Below the real floor means it slipped through: bring it straight back.
      if (s.restTime > REST_RESET || this.p.y < this.floorY - 0.2) this.sendHome(e);
    }

    // Hourglass / seashell: effects slow down, easing back to normal over the last second.
    const slowLeft = this.slowUntil - t;
    const k = this.slowFactor;
    const fx = dt * (slowLeft > 1 ? k : slowLeft > 0 ? 1 - (1 - k) * slowLeft : 1);
    this.fire.update(fx, t);
    this.bursts.update(fx, t);
    this.birds.update(fx);
    this.grove.update(t);
    this.beam.update(t);
    this.galaxy.update(fx);
    this.snooze.update(dt, t);
    this.sign.update(t, this.head);
    HANDS.forEach((h, i) => this.player.gripSpaces[h].getWorldPosition(this.handPos[i]));
    this.notes.update(dt, t, this.handPos, this.onPop);
    this.player.head.getWorldDirection(this.forward).negate(); // Object3D faces +Z; you look down -Z
    // Visits once when you start and whenever stress drops below 20 (headset only).
    this.boss.update(dt, t, this.head, this.forward, this.floorY, r.xr.isPresenting, this.stress);
    if (this.boss.yelling) this.addStress(YELL_STRESS_PER_SEC * dt);
    this.blackout.update(t);
    this.popups.update(t, this.head);
    this.meter.face(this.head);
  }
}

/** World position of carousel spot `i` (relative to local-floor; floor height is added in sendHome). */
function spotPos(i: number, out: Vector3) {
  const [deg, y, r] = SPOTS[i];
  const a = (deg * Math.PI) / 180;
  return out.set(Math.sin(a) * r, y, -Math.cos(a) * r);
}
