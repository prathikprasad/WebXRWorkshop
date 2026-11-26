import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from '@iwsdk/core';
import { sfx } from './sfx.js';

type Kind = 'boss' | 'professor';


const SPAWN_DIST = 3.5; // metres from you where they appear
const STOP_DIST = 1.4; // ponytail: comfort distance; they never get closer than this
const WALK_SPEED = 0.8;
const YELL_FOR = 14; // seconds of yelling before they give up and leave
const RANT_EVERY = 2.6; // seconds between bursts of angry, wordless yelling
const FIRST_VISIT_AFTER = 4; // seconds after you enter the headset
const LOW_STRESS = 20; // below this, they come back to ruin your calm
const COOLDOWN = 10; // seconds after one leaves before the next can come
/** Stress added per second while they yell at you. */
export const YELL_STRESS_PER_SEC = 3;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const mat = (color: number) => new MeshStandardMaterial({ color, roughness: 0.7 });

interface Rig {
  root: Group;
  head: Mesh<SphereGeometry, MeshStandardMaterial>;
  mouth: Mesh;
  armL: Group;
  armR: Group;
  legL: Group;
  legR: Group;
}

/** A stylised angry person, about 1.75 m tall, facing +Z. */
function buildPerson(kind: Kind): Rig {
  const root = new Group();
  const suit = mat(kind === 'boss' ? 0x1f2a44 : 0x7a5a3a);
  const dark = mat(0x1a1a1a);
  const skin = mat(0xe8b68a);

  const limb = (len: number, m: MeshStandardMaterial, x: number, y: number) => {
    const pivot = new Group(); // rotates at the shoulder / hip
    pivot.position.set(x, y, 0);
    const mesh = new Mesh(new CapsuleGeometry(0.055, len, 4, 8), m);
    mesh.position.y = -len / 2 - 0.05;
    pivot.add(mesh);
    root.add(pivot);
    return pivot;
  };
  const legL = limb(0.72, dark, -0.1, 0.85);
  const legR = limb(0.72, dark, 0.1, 0.85);
  const armL = limb(0.5, suit, -0.27, 1.38);
  const armR = limb(0.5, suit, 0.27, 1.38);

  const torso = new Mesh(new CapsuleGeometry(0.2, 0.4, 4, 12), suit);
  torso.position.y = 1.15;
  torso.scale.z = 0.7;
  const head = new Mesh(new SphereGeometry(0.13, 18, 14), new MeshStandardMaterial({ color: 0xe8b68a, roughness: 0.6 }));
  head.position.y = 1.6;
  const eyes = new Mesh(new BoxGeometry(0.1, 0.022, 0.02), dark); // a scowl: one dark strip for both eyes
  eyes.position.set(0, 1.62, 0.12);
  const brows = new Group();
  for (const side of [-1, 1]) {
    const brow = new Mesh(new BoxGeometry(0.06, 0.014, 0.02), dark);
    brow.position.set(side * 0.04, 1.67, 0.122);
    brow.rotation.z = side * -0.45; // slanted down to the middle = angry
    brows.add(brow);
  }
  const mouth = new Mesh(new SphereGeometry(0.035, 12, 8), mat(0x4a0d0d));
  mouth.position.set(0, 1.54, 0.115);
  mouth.scale.set(1.3, 0.3, 0.5);
  root.add(torso, head, eyes, brows, mouth);

  if (kind === 'boss') {
    const tie = new Mesh(new BoxGeometry(0.05, 0.28, 0.02), mat(0xc01818));
    tie.position.set(0, 1.27, 0.145);
    const collar = new Mesh(new BoxGeometry(0.16, 0.06, 0.02), mat(0xf4f4f4));
    collar.position.set(0, 1.43, 0.13);
    const hair = new Mesh(new SphereGeometry(0.135, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), mat(0x2b1d12));
    hair.position.y = 1.61;
    root.add(tie, collar, hair);
  } else {
    const glasses = new Group();
    for (const side of [-1, 1]) {
      const lens = new Mesh(new TorusGeometry(0.03, 0.005, 6, 16), dark);
      lens.position.set(side * 0.045, 1.625, 0.125);
      glasses.add(lens);
    }
    const hair = new Mesh(new SphereGeometry(0.14, 14, 8, 0, Math.PI * 2, Math.PI / 3, Math.PI / 4), mat(0xd9d9d9));
    hair.position.y = 1.6; // a grey ring of hair, bald on top
    const paper = new Mesh(new BoxGeometry(0.16, 0.22, 0.004), mat(0xfbfbf4));
    paper.position.set(0, -0.62, 0.06); // held in the right hand
    armR.add(paper);
    const bowtie = new Mesh(new BoxGeometry(0.09, 0.035, 0.02), mat(0x2b4c8c));
    bowtie.position.set(0, 1.43, 0.14);
    root.add(glasses, hair, bowtie);
  }
  root.visible = false;
  return { root, head, mouth, armL, armR, legL, legR };
}

/**
 * A boss or professor walks up and yells at you, raising stress: once when you start,
 * then whenever your stress drops below {@link LOW_STRESS}. They leave after {@link YELL_FOR} s.
 */
export class Boss {
  readonly group = new Group();
  private rigs: Record<Kind, Rig> = { boss: buildPerson('boss'), professor: buildPerson('professor') };
  private rig = this.rigs.boss;
  private kind: Kind = 'boss';
  private state: 'away' | 'approach' | 'yell' | 'flee' = 'away';
  private firstAt = -1;
  private visited = false;
  private cooldownUntil = 0;
  private stateAt = 0;
  private rantAt = 0;
  private target = new Vector3();
  private dir = new Vector3();
  private calmSkin = new Color(0xe8b68a);
  private angrySkin = new Color(0xff6b57);

  constructor() {
    this.group.add(this.rigs.boss.root, this.rigs.professor.root);
  }

  get yelling() {
    return this.state === 'yell';
  }

  /** Walk in from the side, 45–85° off your forward direction, so you always see them coming. */
  spawn(head: Vector3, forward: Vector3, floorY: number, t: number) {
    this.kind = Math.random() < 0.5 ? 'boss' : 'professor';
    this.rigs.boss.root.visible = this.kind === 'boss';
    this.rigs.professor.root.visible = this.kind === 'professor';
    this.rig = this.rigs[this.kind];
    this.rig.root.scale.setScalar(1);
    const a = (Math.random() < 0.5 ? -1 : 1) * rand(45, 85) * (Math.PI / 180);
    this.dir.set(forward.x, 0, forward.z).normalize().applyAxisAngle(Object3DUp, a);
    this.group.position.set(head.x + this.dir.x * SPAWN_DIST, floorY, head.z + this.dir.z * SPAWN_DIST);
    this.target.set(head.x + this.dir.x * STOP_DIST, floorY, head.z + this.dir.z * STOP_DIST);
    this.state = 'approach';
    this.stateAt = t;
    this.rant(t);
  }

  private flee(t: number) {
    this.state = 'flee';
    this.stateAt = t;
    this.rant(t); // one last outburst on the way out
  }

  private rant(t: number) {
    this.rantAt = t;
    sfx.yell();
  }

  /** `inXR`: only visit while you're in the headset. `stress`: current 0–100 level. */
  update(dt: number, t: number, head: Vector3, forward: Vector3, floorY: number, inXR: boolean, stress: number) {
    const r = this.rig;
    const pos = this.group.position;

    if (this.state === 'away') {
      if (!inXR) return;
      if (!this.visited) {
        if (this.firstAt < 0) this.firstAt = t + FIRST_VISIT_AFTER;
        if (t >= this.firstAt) {
          this.visited = true;
          this.spawn(head, forward, floorY, t);
        }
      } else if (stress < LOW_STRESS && t >= this.cooldownUntil) {
        this.spawn(head, forward, floorY, t);
      }
      return;
    }

    pos.y = floorY;
    const walking = this.state !== 'yell';
    if (this.state === 'approach') {
      this.dir.set(pos.x - head.x, 0, pos.z - head.z).normalize(); // keep "dir" = from you to them
      this.target.set(head.x + this.dir.x * STOP_DIST, floorY, head.z + this.dir.z * STOP_DIST); // follow you if you move
      const toGo = pos.distanceTo(this.target);
      pos.addScaledVector(this.dir, -Math.min(WALK_SPEED * dt, toGo));
      if (toGo < 0.02) {
        this.state = 'yell';
        this.stateAt = t;
        this.rantAt = -99;
      }
    } else if (this.state === 'yell') {
      if (t - this.rantAt > RANT_EVERY) this.rant(t);
      if (t - this.stateAt > YELL_FOR) this.flee(t);
    } else if (this.state === 'flee') {
      pos.addScaledVector(this.dir, WALK_SPEED * 2.2 * dt); // storm off away from you
      const k = t - this.stateAt;
      if (k > 2) r.root.scale.setScalar(Math.max(0.001, 1 - (k - 2) * 2));
      if (k > 2.5) {
        this.state = 'away';
        r.root.visible = false;
        this.cooldownUntil = t + COOLDOWN;
        return;
      }
    }

    // Face you while approaching or yelling; face away while fleeing.
    const away = this.state === 'flee' ? -1 : 1;
    this.group.lookAt(pos.x - this.dir.x * away, pos.y, pos.z - this.dir.z * away);

    // Animation: walk cycle, or fist-shaking + flapping mouth while yelling.
    const yell = this.state === 'yell' || t - this.rantAt < 0.8;
    const swing = walking ? Math.sin(t * (this.state === 'flee' ? 14 : 8)) * 0.5 : 0;
    r.legL.rotation.x = swing;
    r.legR.rotation.x = -swing;
    r.armL.rotation.x = -swing * 0.8;
    r.armR.rotation.x = yell ? -2.4 + Math.sin(t * 18) * 0.25 : swing * 0.8; // raised, shaking fist
    r.mouth.scale.y = yell ? 0.4 + Math.abs(Math.sin(t * 15)) * 1.1 : 0.3;
    r.head.material.color.copy(this.calmSkin).lerp(this.angrySkin, yell ? 0.6 + Math.sin(t * 6) * 0.2 : 0);
    r.root.position.y = walking ? Math.abs(Math.sin(t * 8)) * 0.03 : 0;
  }
}

const Object3DUp = new Vector3(0, 1, 0);
