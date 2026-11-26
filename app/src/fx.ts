import {
  AddEquation,
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  DodecahedronGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Points,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from '@iwsdk/core';
import { sfx } from './sfx.js';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** Particle density for the reaction bursts (sparks, fireworks, snow, confetti, steam, foam, lightning). */
const DENSITY = 1.5;
const dense = (count: number) => Math.round(count * DENSITY);

/**
 * CPU particle pool drawn as one additive point cloud. `uScale` is half the
 * render-target height in pixels, refreshed every frame by the game system so
 * sizes are in metres both on desktop and in the headset.
 */
export class Particles {
  readonly points: Points;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private vel: Float32Array;
  private base: Float32Array;
  private baseSize: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private grav: Float32Array;
  private next = 0;
  static readonly uniforms = { uScale: { value: 600 } };

  constructor(private n: number) {
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.base = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.baseSize = new Float32Array(n);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n);
    this.grav = new Float32Array(n);
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(this.pos, 3));
    geo.setAttribute('pcolor', new BufferAttribute(this.col, 3));
    geo.setAttribute('psize', new BufferAttribute(this.size, 1));
    this.points = new Points(
      geo,
      new ShaderMaterial({
        uniforms: Particles.uniforms,
        vertexShader: /* glsl */ `
          attribute vec3 pcolor; attribute float psize; uniform float uScale; varying vec3 vColor;
          void main() {
            vColor = pcolor;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = psize * uScale * projectionMatrix[1][1] / max(-mv.z, 0.05);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vColor;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            if (d > 1.0) discard;
            vec3 c = vColor * (1.0 - d * d);
            gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
          }`,
        // Additive colour, but alpha stays premultiplied-valid (alpha = brightness), so
        // dim particles stay see-through on an AR passthrough canvas instead of going black.
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneMinusSrcAlphaFactor,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.points.frustumCulled = false;
  }

  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    color: Color, size: number, life: number, gravity: number,
  ) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    const j = i * 3;
    this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z;
    this.vel[j] = vx; this.vel[j + 1] = vy; this.vel[j + 2] = vz;
    this.base[j] = color.r; this.base[j + 1] = color.g; this.base[j + 2] = color.b;
    this.baseSize[i] = size;
    this.life[i] = this.maxLife[i] = life;
    this.grav[i] = gravity;
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.size[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const j = i * 3;
      this.vel[j + 1] -= this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      const k = Math.max(this.life[i] / this.maxLife[i], 0);
      this.col[j] = this.base[j] * k;
      this.col[j + 1] = this.base[j + 1] * k;
      this.col[j + 2] = this.base[j + 2] * k;
      this.size[i] = this.baseSize[i] * (0.35 + 0.65 * k);
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.pcolor.needsUpdate = a.psize.needsUpdate = true;
  }
}

/**
 * A pool of small solid pieces (cubes, coins, bubbles, rocks) drawn as one InstancedMesh, so a
 * whole shower is one draw call. Same spawn/update idea as Particles, plus tumbling.
 */
export class Bits {
  readonly mesh: InstancedMesh;
  private pos: Float32Array;
  private vel: Float32Array;
  private axis: Float32Array;
  private spin: Float32Array;
  private size: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private grav: Float32Array;
  private onDie: (((at: Vector3) => void) | undefined)[];
  private next = 0;
  private alive = 0;
  private m = new Matrix4();
  private q = new Quaternion();
  private v = new Vector3();
  private s = new Vector3();
  private ax = new Vector3();

  /** `shrink`: pieces shrink away at the end of their life (cubes, coins) instead of vanishing (bubbles pop). */
  constructor(
    private n: number,
    geo: BufferGeometry,
    material: Material,
    private shrink = true,
    private trail?: (at: Vector3) => void,
  ) {
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.axis = new Float32Array(n * 3);
    this.spin = new Float32Array(n);
    this.size = new Float32Array(n);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.onDie = new Array(n);
    this.mesh = new InstancedMesh(geo, material, n);
    this.mesh.frustumCulled = false;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, this.m);
  }

  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    size: number, life: number, gravity: number,
    color?: Color, onDie?: (at: Vector3) => void,
  ) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    const j = i * 3;
    this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z;
    this.vel[j] = vx; this.vel[j + 1] = vy; this.vel[j + 2] = vz;
    this.v.randomDirection().toArray(this.axis, j);
    this.spin[i] = rand(2, 8);
    this.size[i] = size;
    this.life[i] = this.maxLife[i] = life;
    this.grav[i] = gravity;
    this.onDie[i] = onDie;
    if (color) {
      this.mesh.setColorAt(i, color);
      this.mesh.instanceColor!.needsUpdate = true;
    }
    this.alive++;
  }

  update(dt: number) {
    if (this.alive <= 0) return;
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      const j = i * 3;
      this.life[i] -= dt;
      this.v.fromArray(this.pos, j);
      if (this.life[i] <= 0) {
        this.m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.m);
        const cb = this.onDie[i];
        this.onDie[i] = undefined;
        cb?.(this.v);
        continue;
      }
      alive++;
      this.vel[j + 1] -= this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      this.v.fromArray(this.pos, j);
      this.trail?.(this.v);
      const k = this.shrink ? Math.min(1, this.life[i] / 0.3) : 1;
      this.s.setScalar(this.size[i] * k);
      this.q.setFromAxisAngle(this.ax.fromArray(this.axis, j), (this.maxLife[i] - this.life[i]) * this.spin[i]);
      this.mesh.setMatrixAt(i, this.m.compose(this.v, this.q, this.s));
    }
    this.alive = alive;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Glow material shared by beams and bolts: additive colour, alpha stays sane over AR passthrough. */
const glowMat = (color: number) =>
  new MeshBasicMaterial({
    color,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
  });

/** Battery: thick zig-zag ("Z") lightning bolts made of glowing tubes, a few alive at once. */
export class Bolts {
  readonly group = new Group();
  private static SEGS = 3; // three strokes = a Z
  private core: InstancedMesh;
  private glow: InstancedMesh;
  private born: number[];
  private pts: Vector3[] = [];
  private next = 0;
  private m = new Matrix4();
  private q = new Quaternion();
  private s = new Vector3();
  private d = new Vector3();
  private side = new Vector3();
  private up = new Vector3(0, 1, 0);

  constructor(private n = 6) {
    const geo = new CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0); // unit tube from y=0 to y=1
    this.core = new InstancedMesh(geo, glowMat(0xf2fbff), n * Bolts.SEGS);
    this.glow = new InstancedMesh(geo, glowMat(0x2a6fb0), n * Bolts.SEGS);
    for (const mesh of [this.core, this.glow]) {
      mesh.frustumCulled = false;
      for (let i = 0; i < n * Bolts.SEGS; i++) mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
      this.group.add(mesh);
    }
    this.born = new Array(n).fill(-99);
    for (let i = 0; i < 4; i++) this.pts.push(new Vector3());
  }

  /** A bolt from a to b that zig-zags sideways as seen from `eye`. */
  fire(a: Vector3, b: Vector3, eye: Vector3, t: number) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.born[i] = t;
    this.d.subVectors(b, a);
    const len = this.d.length();
    // Sideways = across your view, so the Z shape is always visible, never edge-on.
    this.side.subVectors(eye, a).cross(this.d).normalize().multiplyScalar(len * 0.16);
    const [p0, p1, p2, p3] = this.pts;
    p0.copy(a);
    p1.copy(a).addScaledVector(this.d, 0.3).add(this.side);
    p2.copy(a).addScaledVector(this.d, 0.7).sub(this.side);
    p3.copy(b);
    for (let k = 0; k < Bolts.SEGS; k++) {
      const from = this.pts[k];
      this.d.subVectors(this.pts[k + 1], from);
      const segLen = this.d.length();
      this.q.setFromUnitVectors(this.up, this.d.divideScalar(segLen || 1));
      this.core.setMatrixAt(i * Bolts.SEGS + k, this.m.compose(from, this.q, this.s.set(0.014, segLen, 0.014)));
      this.glow.setMatrixAt(i * Bolts.SEGS + k, this.m.compose(from, this.q, this.s.set(0.04, segLen, 0.04)));
    }
    this.core.instanceMatrix.needsUpdate = this.glow.instanceMatrix.needsUpdate = true;
  }

  update(t: number) {
    let changed = false;
    for (let i = 0; i < this.n; i++) {
      if (this.born[i] < 0 || t - this.born[i] < 0.28) continue; // each bolt shows for 0.28 s
      this.born[i] = -99;
      this.m.makeScale(0, 0, 0);
      for (let k = 0; k < Bolts.SEGS; k++) {
        this.core.setMatrixAt(i * Bolts.SEGS + k, this.m);
        this.glow.setMatrixAt(i * Bolts.SEGS + k, this.m);
      }
      changed = true;
    }
    if (changed) this.core.instanceMatrix.needsUpdate = this.glow.instanceMatrix.needsUpdate = true;
  }
}

const PUZZLE_COLORS = [0xd62d20, 0xffffff, 0xffd500, 0x009b48, 0x0046ad, 0xff5800];
const BASE_TINT = new Color(0xff5a14);
const CALM_TINT = new Color(0x7fd8ff);
const HOT = new Color(0xfff2b0);

export class Fire {
  readonly group = new Group();
  private flames = new Particles(900);
  private light = new PointLight(0xff7a2a, 2.5, 5, 1.5);
  private tint = BASE_TINT.clone();
  private baseTint = BASE_TINT.clone();
  private intensity = 1;
  private partyUntil = 0;
  private dimUntil = 0;
  private dimLevel = 1;
  private electricUntil = 0;
  private holdUntil = 0;
  private holdTint = new Color();
  private acc = 0;
  private c = new Color();

  /** `scale` sizes the whole fire: logs, flame volume, point sizes and how far its light reaches. */
  constructor(private scale = 1) {
    this.group.scale.setScalar(scale);
    this.light.distance = 5 * scale;
    const logs = new InstancedMesh(
      new CylinderGeometry(0.035, 0.04, 0.42, 8),
      new MeshStandardMaterial({ color: 0x5a3720, roughness: 0.95 }),
      5,
    );
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const q = new Quaternion().setFromAxisAngle(new Vector3(-Math.sin(a), 0, Math.cos(a)), 1.2);
      logs.setMatrixAt(i, new Matrix4().compose(new Vector3(Math.cos(a) * 0.1, 0.06, Math.sin(a) * 0.1), q, new Vector3(1, 1, 1)));
    }
    this.light.position.y = 0.45;
    this.group.add(logs, this.flames.points, this.light);
  }

  flare(tint: number) {
    this.intensity = 3.5;
    this.tint.set(tint);
  }

  /** Calm (blue) fire when stress hits 0; back to orange if stress comes back. */
  calm(on = true) {
    this.baseTint.copy(on ? CALM_TINT : BASE_TINT);
  }

  party(seconds: number, t: number) {
    this.partyUntil = t + seconds;
  }

  /** Hold the fire at `level` (0 = out) until `until`; it recovers on its own afterwards. */
  dim(level: number, until: number) {
    this.dimLevel = level;
    this.dimUntil = until;
  }

  /** Crackling electric-blue flames. */
  electric(until: number) {
    this.electricUntil = until;
  }

  /** Keep the flames a set colour until `until` (cola brown, turquoise, crimson…). */
  hold(color: number, until: number) {
    this.holdTint.set(color);
    this.holdUntil = until;
  }

  update(dt: number, t: number) {
    const dimmed = t < this.dimUntil;
    this.intensity += ((dimmed ? this.dimLevel : 1) - this.intensity) * Math.min(dt * (dimmed ? 4 : 0.8), 1);
    this.tint.lerp(this.baseTint, Math.min(dt * 0.5, 1));
    if (t < this.partyUntil) this.tint.setHSL((t * 0.6) % 1, 1, 0.55);
    if (t < this.electricUntil) this.tint.setHSL(0.55 + Math.random() * 0.06, 1, 0.55 + Math.random() * 0.25);
    if (t < this.holdUntil) this.tint.copy(this.holdTint);

    this.acc += dt * 140 * this.intensity;
    while (this.acc > 1) {
      this.acc--;
      const r = Math.sqrt(Math.random()) * 0.13;
      const a = Math.random() * Math.PI * 2;
      const core = 1 - r / 0.13;
      this.c.copy(this.tint).lerp(HOT, core * 0.6);
      this.flames.spawn(
        Math.cos(a) * r, 0.08, Math.sin(a) * r,
        -Math.cos(a) * r * 0.8, rand(0.35, 0.6) * Math.sqrt(this.intensity), -Math.sin(a) * r * 0.8,
        // Point sizes are in world metres (the group's scale only moves positions), so scale them too.
        this.c, rand(0.09, 0.17) * (0.7 + 0.3 * this.intensity) * this.scale, rand(0.5, 0.9), -0.4,
      );
    }
    if (Math.random() < dt * 3 * this.intensity * this.scale) {
      this.flames.spawn(rand(-0.05, 0.05), 0.2, rand(-0.05, 0.05), rand(-0.2, 0.2), rand(0.8, 1.5), rand(-0.2, 0.2), HOT, 0.015 * this.scale, 1.6, 0.3);
    }
    if (Math.random() < dt * 6 * Math.min(this.intensity, 1)) sfx.crackle();
    this.flames.update(dt);

    this.light.color.copy(this.tint);
    this.light.intensity = (2 + Math.sin(t * 17) * 0.3 + Math.sin(t * 7.3) * 0.4) * this.intensity * this.scale;
  }
}

/** World-space bursts: sparks, fireworks, snow, confetti. */
export class Bursts {
  readonly group = new Group();
  readonly p = new Particles(4000);
  private queue: { at: number; fn: () => void }[] = [];
  private c = new Color();
  private tmp = new Vector3();
  private cubes = new Bits(320, new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.4, emissive: 0x222222 }));
  private coins = new Bits(
    220,
    new CylinderGeometry(1, 1, 0.14, 20),
    new MeshStandardMaterial({ color: 0xffc93b, metalness: 0.8, roughness: 0.3, emissive: 0x5a3c00 }),
  );
  private bubbleBits = new Bits(
    40,
    new SphereGeometry(1, 16, 12),
    new MeshStandardMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.45, roughness: 0.05, emissive: 0x1c3344, depthWrite: false }),
    false,
  );
  private rocks = new Bits(
    12,
    new DodecahedronGeometry(1, 0),
    new MeshStandardMaterial({ color: 0x6e6258, roughness: 1, flatShading: true, emissive: 0x4a1800 }),
    false,
    (at) => this.flameTrail(at),
  );
  private bolts = new Bolts();
  private now = 0;

  constructor() {
    this.group.add(this.p.points, this.cubes.mesh, this.coins.mesh, this.bubbleBits.mesh, this.rocks.mesh, this.bolts.group);
  }

  later(at: number, fn: () => void) {
    this.queue.push({ at, fn });
  }

  sparks(at: Vector3, tint: number) {
    this.c.set(tint);
    for (let i = 0, n = dense(60); i < n; i++) {
      this.p.spawn(at.x, at.y + 0.15, at.z, rand(-1, 1), rand(1, 3), rand(-1, 1), this.c, rand(0.015, 0.03), rand(0.6, 1.2), 4);
    }
  }

  /** Puzzle cube: a firework that bursts into tumbling little cubes in the puzzle's six colours. */
  firework(at: Vector3) {
    for (let i = 0, n = dense(40); i < n; i++) {
      this.c.set(PUZZLE_COLORS[i % 6]);
      const v = this.tmp.randomDirection().multiplyScalar(rand(1.1, 1.7));
      this.cubes.spawn(at.x, at.y, at.z, v.x, v.y, v.z, rand(0.03, 0.045), rand(1.4, 2), 1.5, this.c);
    }
    sfx.pop();
  }

  snow(around: Vector3) {
    this.c.set(0xffffff);
    for (let i = 0, n = dense(400); i < n; i++) {
      this.p.spawn(around.x + rand(-2, 2), around.y + rand(0.5, 1.5), around.z + rand(-2, 2), rand(-0.05, 0.05), rand(-0.3, -0.15), rand(-0.05, 0.05), this.c, rand(0.015, 0.03), rand(5, 8), 0);
    }
  }

  /** Extinguisher: a white cloud that blasts outward over the fire. */
  foam(at: Vector3) {
    this.c.setRGB(0.85, 0.88, 0.9);
    for (let i = 0, n = dense(160); i < n; i++) {
      this.p.spawn(at.x, at.y + 0.25, at.z, rand(-1.4, 1.4), rand(0.2, 1.4), rand(-1.4, 1.4), this.c, rand(0.04, 0.08), rand(0.8, 1.6), 2.5);
    }
  }

  /** Ice: a slow column of steam. */
  steam(at: Vector3) {
    this.c.setRGB(0.45, 0.47, 0.5);
    for (let i = 0, n = dense(120); i < n; i++) {
      this.p.spawn(at.x + rand(-0.12, 0.12), at.y + rand(0.1, 0.3), at.z + rand(-0.12, 0.12), rand(-0.08, 0.08), rand(0.25, 0.6), rand(-0.08, 0.08), this.c, rand(0.07, 0.13), rand(1.8, 3), -0.05);
    }
  }

  /** Battery: a thick Z-shaped lightning bolt from a to b, plus a few sparks where it hits. */
  bolt(a: Vector3, b: Vector3, eye: Vector3) {
    this.bolts.fire(a, b, eye, this.now);
    this.c.setRGB(0.75, 0.92, 1);
    for (let i = 0, m = dense(12); i < m; i++) {
      this.p.spawn(b.x, b.y, b.z, rand(-1, 1), rand(-0.5, 1.5), rand(-1, 1), this.c, 0.02, rand(0.3, 0.6), 3);
    }
  }

  /** Hourglass: a slow golden ring of sparks around the fire. */
  timeRing(at: Vector3) {
    this.c.set(0xffd27a);
    for (let i = 0, n = dense(120); i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.p.spawn(at.x + Math.cos(a) * 0.3, at.y + 0.5, at.z + Math.sin(a) * 0.3, Math.cos(a) * 0.6, rand(-0.05, 0.05), Math.sin(a) * 0.6, this.c, 0.025, rand(2, 3), 0);
    }
  }

  /** Pillow: a puff from the fire, then feathers drift slowly down all around you. */
  feathers(fire: Vector3, around: Vector3) {
    this.c.setRGB(1, 0.97, 0.9);
    for (let i = 0, n = dense(60); i < n; i++) {
      this.p.spawn(fire.x, fire.y, fire.z, rand(-1.5, 1.5), rand(1, 2.5), rand(-1.5, 1.5), this.c, rand(0.03, 0.05), rand(0.6, 1), 3);
    }
    for (let i = 0, n = dense(220); i < n; i++) {
      this.p.spawn(around.x + rand(-1.8, 1.8), around.y + rand(0.6, 1.4), around.z + rand(-1.8, 1.8), rand(-0.12, 0.12), rand(-0.35, -0.18), rand(-0.12, 0.12), this.c, rand(0.035, 0.055), rand(6, 9), 0);
    }
  }

  /** Soda: a fizzy column of bubbles shooting up out of the fire. */
  fizz(at: Vector3) {
    for (let i = 0, n = dense(320); i < n; i++) {
      this.c.setRGB(rand(0.85, 1), rand(0.75, 0.9), rand(0.55, 0.7));
      this.p.spawn(at.x + rand(-0.08, 0.08), at.y, at.z + rand(-0.08, 0.08), rand(-0.3, 0.3), rand(2, 5), rand(-0.3, 0.3), this.c, rand(0.02, 0.04), rand(0.8, 1.7), 1);
    }
  }

  /** A small white puff (bubble-wrap pop). */
  puff(at: Vector3) {
    this.c.setRGB(0.95, 0.98, 1);
    for (let i = 0, n = dense(20); i < n; i++) {
      this.p.spawn(at.x, at.y, at.z, rand(-0.8, 0.8), rand(-0.3, 0.9), rand(-0.8, 0.8), this.c, rand(0.02, 0.04), rand(0.25, 0.45), 1);
    }
  }

  /** Bubble wrap: a wave of bubbles floats up out of the fire; each pops (puff + snap) at its own moment. */
  bubbles(at: Vector3) {
    for (let i = 0; i < 10; i++) {
      this.bubbleBits.spawn(
        at.x + rand(-0.35, 0.35), at.y + rand(0, 0.2), at.z + rand(-0.35, 0.35),
        rand(-0.12, 0.12), rand(0.3, 0.55), rand(-0.12, 0.12),
        rand(0.035, 0.06), rand(0.8, 2.4), -0.1, undefined, this.popBubble,
      );
    }
  }

  private popBubble = (at: Vector3) => {
    this.puff(at);
    sfx.wrapPop();
  };

  /** Popcorn: puffy kernels flying out of the fire in every direction. */
  popcorn(at: Vector3) {
    for (let i = 0, n = dense(40); i < n; i++) {
      this.c.setRGB(1, rand(0.9, 0.97), rand(0.7, 0.85));
      this.p.spawn(at.x, at.y, at.z, rand(-1.8, 1.8), rand(2, 4.5), rand(-1.8, 1.8), this.c, rand(0.035, 0.055), rand(1.2, 2), 6);
    }
  }

  /** Bills: a shower of spinning gold coins over the fire (6-10 cm across, 3x the old sparkles). */
  gold(over: Vector3) {
    for (let i = 0, n = dense(30); i < n; i++) {
      this.coins.spawn(over.x + rand(-1, 1), over.y + rand(1.4, 2.2), over.z + rand(-1, 1), rand(-0.1, 0.1), rand(-1.5, -0.8), rand(-0.1, 0.1), rand(0.03, 0.05), rand(1.5, 2.2), 2);
    }
  }

  /** Hot pepper: a roaring column of red-orange flame shooting up out of the fire. */
  flameJet(at: Vector3) {
    for (let i = 0, n = dense(160); i < n; i++) {
      this.c.setRGB(1, rand(0.05, 0.45), 0).lerp(HOT, Math.random() * 0.25);
      this.p.spawn(at.x + rand(-0.15, 0.15), at.y, at.z + rand(-0.15, 0.15), rand(-0.5, 0.5), rand(3, 6), rand(-0.5, 0.5), this.c, rand(0.08, 0.16), rand(0.6, 1.1), 2);
    }
  }

  /** Umbrella: one wave of raindrops around you (call several times for a shower). */
  rain(around: Vector3) {
    this.c.setRGB(0.55, 0.7, 0.95);
    for (let i = 0, n = dense(110); i < n; i++) {
      this.p.spawn(around.x + rand(-2.2, 2.2), around.y + rand(1.1, 1.6), around.z + rand(-2.2, 2.2), 0, rand(-6, -5), 0, this.c, rand(0.012, 0.018), 0.65, 4);
    }
  }

  /** Crystal: rainbow sparkles drifting up. */
  sparkleUp(at: Vector3) {
    for (let i = 0, n = dense(110); i < n; i++) {
      this.c.setHSL(Math.random(), 1, 0.65);
      this.p.spawn(at.x + rand(-0.6, 0.6), at.y + rand(-0.4, 0.4), at.z + rand(-0.6, 0.6), rand(-0.15, 0.15), rand(0.3, 0.8), rand(-0.15, 0.15), this.c, rand(0.02, 0.035), rand(2, 3), -0.1);
    }
  }

  /** Asteroid: one flaming rock (the size of the asteroid you threw) streaking from `from` into `to`. */
  meteor(from: Vector3, to: Vector3, travel: number, onHit: (at: Vector3) => void) {
    this.rocks.spawn(from.x, from.y, from.z, (to.x - from.x) / travel, (to.y - from.y) / travel, (to.z - from.z) / travel, 0.055, travel, 0, undefined, onHit);
  }

  /** A fire streak: call every frame at a moving object's position. */
  flameTrail(at: Vector3) {
    for (let i = 0; i < 4; i++) {
      this.c.copy(BASE_TINT).lerp(HOT, Math.random() * 0.7);
      this.p.spawn(at.x + rand(-0.03, 0.03), at.y + rand(-0.03, 0.03), at.z + rand(-0.03, 0.03), rand(-0.2, 0.2), rand(-0.2, 0.2), rand(-0.2, 0.2), this.c, rand(0.07, 0.12), rand(0.35, 0.6), -0.3);
    }
  }

  /** Torpedo / meteor impact: a spherical blast. */
  explosion(at: Vector3, color: number, count: number, speed: number) {
    for (let i = 0, n = dense(count); i < n; i++) {
      this.c.set(color).lerp(HOT, Math.random() * 0.6);
      const v = this.tmp.randomDirection().multiplyScalar(rand(speed * 0.4, speed));
      this.p.spawn(at.x, at.y, at.z, v.x, v.y, v.z, this.c, rand(0.04, 0.07), rand(0.8, 1.5), 1);
    }
  }

  /** Torpedo: a ring that races outward across the floor. */
  shockRing(at: Vector3) {
    this.c.setRGB(0.6, 0.85, 1);
    for (let i = 0, n = dense(180); i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.p.spawn(at.x + Math.cos(a) * 0.3, at.y + 0.05, at.z + Math.sin(a) * 0.3, Math.cos(a) * 4, 0.1, Math.sin(a) * 4, this.c, 0.045, 0.9, 0);
    }
  }

  confetti(at: Vector3) {
    for (let i = 0, n = dense(250); i < n; i++) {
      this.c.setHSL(Math.random(), 1, 0.6);
      this.p.spawn(at.x, at.y + 0.3, at.z, rand(-1.5, 1.5), rand(2, 4), rand(-1.5, 1.5), this.c, rand(0.02, 0.035), rand(2, 3.5), 2.5);
    }
  }

  update(dt: number, t: number) {
    this.now = t;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i].at <= t) {
        this.queue[i].fn();
        this.queue.splice(i, 1);
      }
    }
    this.p.update(dt);
    this.cubes.update(dt);
    this.coins.update(dt);
    this.bubbleBits.update(dt);
    this.rocks.update(dt);
    this.bolts.update(t);
  }
}

/** Squid ink: a dark sphere around the viewer's head that fades in and out. */
export class Blackout {
  private mesh: Mesh<SphereGeometry, MeshBasicMaterial>;
  private start = -99;

  constructor(head: Object3D) {
    this.mesh = new Mesh(
      new SphereGeometry(0.3, 16, 12),
      new MeshBasicMaterial({ color: 0x07041a, side: BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }),
    );
    this.mesh.renderOrder = 9999;
    this.mesh.visible = false;
    head.add(this.mesh);
  }

  trigger(t: number) {
    this.start = t;
    sfx.ink();
  }

  update(t: number) {
    const e = t - this.start; // 0.3s in, 2.5s hold, 1.5s out
    const o = e < 0.3 ? e / 0.3 : e < 2.8 ? 1 : 1 - (e - 2.8) / 1.5;
    this.mesh.material.opacity = Math.max(0, Math.min(1, o));
    this.mesh.visible = this.mesh.material.opacity > 0;
  }
}

function errorTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 300;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c0c0c0';
  g.fillRect(0, 0, 512, 300);
  g.fillStyle = '#0a246a';
  g.fillRect(4, 4, 504, 40);
  g.fillStyle = '#fff';
  g.font = 'bold 24px sans-serif';
  g.fillText('Work.exe', 16, 33);
  g.fillStyle = '#d00';
  g.beginPath();
  g.arc(60, 120, 30, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff';
  g.font = 'bold 40px sans-serif';
  g.fillText('×', 47, 133);
  g.fillStyle = '#000';
  g.font = '24px sans-serif';
  g.fillText('A fatal error has occurred.', 110, 110);
  g.fillText('Your deadlines have been', 110, 145);
  g.fillText('permanently deleted.', 110, 180);
  g.strokeStyle = '#000';
  g.strokeRect(206, 225, 100, 44);
  g.fillText('OK', 240, 255);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Laptop: a cascade of retro error dialogs above the fire. */
export class ErrorPopups {
  readonly group = new Group();
  private start = -99;
  private wins: Mesh[] = [];

  constructor() {
    const geo = new PlaneGeometry(0.5, 0.29);
    const m = new MeshBasicMaterial({ map: errorTexture(), side: DoubleSide });
    for (let i = 0; i < 6; i++) {
      const w = new Mesh(geo, m);
      w.position.set(-0.2 + i * 0.07, 2.25 - i * 0.06, i * 0.01); // above the flames
      w.visible = false;
      this.wins.push(w);
      this.group.add(w);
    }
  }

  trigger(t: number) {
    this.start = t;
    for (let i = 0; i < this.wins.length; i++) sfx.error(i * 0.18);
  }

  update(t: number, head: Vector3) {
    const e = t - this.start;
    this.group.lookAt(head.x, this.group.position.y, head.z);
    for (let i = 0; i < this.wins.length; i++) {
      this.wins[i].visible = e > i * 0.18 && e < 4.5;
    }
  }
}

/** Vertical stress bar plus a canvas label that redraws only on change. */
export class StressMeter {
  readonly group = new Group();
  private fill: Mesh<BoxGeometry, MeshStandardMaterial>;
  private canvas = document.createElement('canvas');
  private tex: CanvasTexture;
  private shown = -1;
  private green = new Color(0x2ecc71);
  private red = new Color(0xe74c3c);

  constructor() {
    const back = new Mesh(new BoxGeometry(0.07, 0.5, 0.02), new MeshStandardMaterial({ color: 0x1b1b1f }));
    const fillGeo = new BoxGeometry(0.05, 0.48, 0.022).translate(0, 0.24, 0);
    this.fill = new Mesh(fillGeo, new MeshStandardMaterial({ color: 0xe74c3c, emissive: 0xe74c3c, emissiveIntensity: 0.6 }));
    this.fill.position.y = -0.24;
    this.canvas.width = 320;
    this.canvas.height = 160;
    this.tex = new CanvasTexture(this.canvas);
    this.tex.colorSpace = SRGBColorSpace;
    const label = new Mesh(new PlaneGeometry(0.3, 0.15), new MeshBasicMaterial({ map: this.tex, transparent: true }));
    label.position.y = 0.36;
    this.group.add(back, this.fill, label);
  }

  set(stress: number, found: number, total: number) {
    const key = stress * 100 + found;
    if (key === this.shown) return;
    this.shown = key;
    const k = stress / 100;
    this.fill.scale.y = Math.max(k, 0.001);
    this.fill.material.color.copy(this.green).lerp(this.red, k);
    this.fill.material.emissive.copy(this.fill.material.color);
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, 320, 160);
    g.fillStyle = 'rgba(20,20,24,0.85)';
    g.beginPath();
    g.roundRect(0, 0, 320, 160, 24);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = '600 26px sans-serif';
    g.fillText('STRESS LEVEL', 160, 40);
    g.font = 'bold 48px sans-serif';
    g.fillStyle = `#${this.fill.material.color.getHexString()}`;
    g.fillText(stress === 0 ? 'Calm' : `${stress} ${stress > 66 ? 'High' : stress > 33 ? 'Mid' : 'Low'}`, 160, 98);
    g.fillStyle = '#bbb';
    g.font = '24px sans-serif';
    g.fillText(`Surprises found ${found}/${total}`, 160, 140);
    this.tex.needsUpdate = true;
  }

  face(head: Vector3) {
    this.group.lookAt(head.x, this.group.position.y, head.z);
  }
}

/** Inbox: envelopes turn into paper birds that flap up and away. */
export class PaperBirds {
  readonly mesh: InstancedMesh;
  private n = 28;
  private pos: Vector3[] = [];
  private vel: Vector3[] = [];
  private phase: number[] = [];
  private age = 99;
  private dummy = new Object3D();
  private tmp = new Vector3();

  constructor() {
    const geo = new BufferGeometry();
    // Two wing triangles meeting along a body spine that points down +Z.
    geo.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([0, 0, 0.05, 0, 0, -0.04, -0.07, 0.01, -0.01, 0, 0, 0.05, 0.07, 0.01, -0.01, 0, 0, -0.04]), 3),
    );
    geo.computeVertexNormals();
    this.mesh = new InstancedMesh(geo, new MeshStandardMaterial({ color: 0xfbf7ec, side: DoubleSide, roughness: 0.9 }), this.n);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < this.n; i++) {
      this.pos.push(new Vector3());
      this.vel.push(new Vector3());
      this.phase.push(Math.random() * 6);
    }
  }

  trigger(from: Vector3) {
    this.age = 0;
    this.mesh.visible = true;
    for (let i = 0; i < this.n; i++) {
      this.pos[i].set(from.x + rand(-0.35, 0.35), from.y + rand(0.2, 0.7), from.z + rand(-0.35, 0.35));
      this.vel[i].set(rand(-0.7, 0.7), rand(0.6, 1.2), rand(-0.7, 0.7));
    }
  }

  update(dt: number) {
    if (!this.mesh.visible) return;
    this.age += dt;
    if (this.age > 6) {
      this.mesh.visible = false;
      return;
    }
    const shrink = this.age > 5 ? 6 - this.age : 1;
    for (let i = 0; i < this.n; i++) {
      const v = this.vel[i];
      v.applyAxisAngle(Object3D.DEFAULT_UP, dt * 0.9); // lazy spiral
      this.pos[i].addScaledVector(v, dt);
      const flap = 0.35 + 0.65 * Math.abs(Math.sin(this.phase[i] + this.age * 13));
      this.dummy.position.copy(this.pos[i]);
      this.dummy.lookAt(this.tmp.copy(this.pos[i]).add(v));
      this.dummy.scale.set(flap * shrink, shrink, shrink);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const NOTES = [
  'Reply ASAP!!', 'Meeting moved to 7am', 'Re: Re: Fwd: urgent', 'Did you see my email?',
  '47 unread messages', 'Quick call?', 'Deadline: TODAY', 'Your storage is full',
  'Can you hop on?', 'Reminder: reminder',
];

/** Phone: notification cards swarm around you; touch one with a controller or hand to pop it. */
export class Notifications {
  readonly group = new Group();
  private cards: Sprite[] = [];
  private home: Vector3[] = [];
  private born = -99;

  constructor() {
    for (const text of NOTES) {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 96;
      const g = c.getContext('2d')!;
      g.fillStyle = 'rgba(245,245,247,0.95)';
      g.beginPath();
      g.roundRect(4, 4, 312, 88, 22);
      g.fill();
      g.fillStyle = '#ff3b30';
      g.beginPath();
      g.arc(44, 48, 18, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#111';
      let size = 26;
      do g.font = `600 ${size--}px sans-serif`;
      while (g.measureText(text).width > 228 && size > 12);
      g.fillText(text, 76, 57);
      const tex = new CanvasTexture(c);
      tex.colorSpace = SRGBColorSpace;
      const card = new Sprite(new SpriteMaterial({ map: tex }));
      card.scale.set(0.26, 0.078, 1);
      card.visible = false;
      this.cards.push(card);
      this.home.push(new Vector3());
      this.group.add(card);
    }
  }

  trigger(head: Vector3, t: number) {
    this.born = t;
    this.cards.forEach((card, i) => {
      const a = -1.3 + (i / (this.cards.length - 1)) * 2.6; // fan out in front of you
      const r = rand(0.38, 0.5);
      this.home[i].set(head.x + Math.sin(a) * r, head.y + rand(-0.45, 0.1), head.z - Math.cos(a) * r);
      card.position.copy(head);
      card.visible = true;
    });
  }

  /** Returns how many cards were popped this frame. */
  update(dt: number, t: number, hands: Vector3[], onPop: (at: Vector3) => void) {
    const age = t - this.born;
    let popped = 0;
    this.cards.forEach((card, i) => {
      if (!card.visible) return;
      if (age > 15) {
        card.visible = false; // ignored notifications quietly expire
        return;
      }
      card.position.lerp(this.home[i], Math.min(dt * 3, 1));
      card.position.y += Math.sin(t * 2 + i) * 0.0008;
      for (const h of hands) {
        if (h.distanceToSquared(card.position) < 0.12 * 0.12) {
          card.visible = false;
          popped++;
          onPop(card.position);
          break;
        }
      }
    });
    return popped;
  }
}

/** Pinecone: a little pine tree grows beside the fire and stays (up to 6, oldest replanted). */
export class Grove {
  readonly group = new Group();
  private trees: { g: Group; born: number; size: number }[] = [];
  private trunkGeo = new CylinderGeometry(0.025, 0.035, 0.22, 8).translate(0, 0.11, 0);
  private trunkMat = new MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
  private leafGeo = new ConeGeometry(1, 1, 10);
  private leafMat = new MeshStandardMaterial({ color: 0x2f7d3a, roughness: 0.8 });

  plant(x: number, y: number, z: number, t: number) {
    const old = this.trees.length >= 6 ? this.trees.shift() : undefined;
    if (old) this.group.remove(old.g);
    const g = new Group();
    const leaves = new InstancedMesh(this.leafGeo, this.leafMat, 3);
    [
      [0.3, 0.22, 0.28],
      [0.46, 0.17, 0.24],
      [0.6, 0.11, 0.2],
    ].forEach(([cy, r, h], i) => leaves.setMatrixAt(i, new Matrix4().compose(new Vector3(0, cy, 0), new Quaternion(), new Vector3(r, h, r))));
    g.add(new Mesh(this.trunkGeo, this.trunkMat), leaves);
    g.position.set(x, y, z);
    g.rotation.y = Math.random() * Math.PI;
    g.scale.setScalar(0.001);
    this.group.add(g);
    this.trees.push({ g, born: t, size: rand(0.9, 1.4) });
  }

  update(t: number) {
    for (const tree of this.trees) {
      const k = Math.min((t - tree.born) / 2.5, 1);
      const back = 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2); // ease-out-back
      tree.g.scale.setScalar(Math.max(back * tree.size, 0.001));
    }
  }
}

/** Extinguisher payoff: a big "WTFire?!" sign that pops up over the reignited fire. */
export class Sign {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private start = -99;

  constructor(text: string) {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 220;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 40, 0, 190);
    grad.addColorStop(0, '#fff4c2');
    grad.addColorStop(0.5, '#ff9a1f');
    grad.addColorStop(1, '#e0300b');
    g.font = '900 150px Impact, "Arial Black", sans-serif';
    g.textAlign = 'center';
    g.lineWidth = 14;
    g.strokeStyle = '#1b0d05';
    g.strokeText(text, 320, 168);
    g.fillStyle = grad;
    g.fillText(text, 320, 168);
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    this.mesh = new Mesh(new PlaneGeometry(0.9, 0.31), new MeshBasicMaterial({ map: tex, transparent: true, side: DoubleSide }));
    this.mesh.visible = false;
  }

  show(t: number) {
    this.start = t;
  }

  update(t: number, head: Vector3) {
    const e = t - this.start;
    this.mesh.visible = e >= 0 && e < 3;
    if (!this.mesh.visible) return;
    const k = Math.min(e / 0.35, 1);
    this.mesh.scale.setScalar(Math.max(0.001, 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2)));
    this.mesh.lookAt(head);
  }
}

/** Energy-sword hilt: a humming beam of light shoots up out of the fire, holds, then retracts. */
export class Beam {
  readonly group = new Group();
  private core: Mesh;
  private glow: Mesh;
  private start = -99;

  constructor() {
    const geo = new CylinderGeometry(1, 1, 1, 14, 1, true).translate(0, 0.5, 0);
    this.core = new Mesh(geo, glowMat(0xe8ffff));
    this.glow = new Mesh(geo, glowMat(0x1f7f90));
    this.group.add(this.core, this.glow);
    this.group.visible = false;
  }

  show(t: number) {
    this.start = t;
  }

  update(t: number) {
    const e = t - this.start;
    this.group.visible = e >= 0 && e < 2.8;
    if (!this.group.visible) return;
    const grow = Math.min(e / 0.15, 1) * (e > 2.4 ? (2.8 - e) / 0.4 : 1);
    const h = 2.6 * Math.max(grow, 0.001);
    const jitter = 1 + Math.sin(t * 60) * 0.08;
    this.core.scale.set(0.03 * jitter, h, 0.03 * jitter);
    this.glow.scale.set(0.085 * jitter, h, 0.085 * jitter);
  }
}

/** Galaxy orb: a little spiral galaxy that swirls slowly above the fire, then fades. */
export class Galaxy {
  readonly group = new Group();
  private stars = new Particles(dense(500));
  private c = new Color();

  constructor() {
    this.group.add(this.stars.points);
    this.group.rotation.x = 0.5; // tilted so you look down onto the spiral
  }

  trigger() {
    const n = dense(500);
    for (let i = 0; i < n; i++) {
      const arm = i % 3;
      const r = Math.pow(Math.random(), 0.6) * 0.7;
      const a = (arm * Math.PI * 2) / 3 + r * 5 + rand(-0.25, 0.25);
      this.c.setRGB(1, 0.9, 0.8).lerp(this.c.clone().setHSL(0.65 + Math.random() * 0.15, 0.9, 0.6), Math.min(r / 0.5, 1));
      this.stars.spawn(Math.cos(a) * r, rand(-0.025, 0.025) * (1 - r), Math.sin(a) * r, 0, 0, 0, this.c, rand(0.015, 0.03) * (1.6 - r), rand(6, 7), 0);
    }
  }

  update(dt: number) {
    this.group.rotation.y += dt * 0.6;
    this.stars.update(dt);
  }
}

function zzzTexture(count: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(255,255,255,0.92)';
  for (const [x, y, r] of [[70, 95, 48], [125, 70, 58], [185, 92, 46], [128, 108, 44]]) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#5a4fcf';
  // Big Z first, each next one smaller and higher, like a cartoon snore.
  let x = 48;
  for (let i = 0; i < count; i++) {
    const size = 54 - i * (30 / count);
    g.font = `900 ${size}px sans-serif`;
    g.fillText('Z', x, 122 - i * 12);
    x += size * 0.62;
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Alarm clock: sleepy "ZZZ" clouds drift up all around you while a lullaby plays. */
export class Snooze {
  readonly group = new Group();
  private clouds: Sprite[] = [];
  private born: number[] = [];
  private start = -99;

  constructor() {
    const textures = [zzzTexture(3), zzzTexture(4), zzzTexture(5)];
    for (let i = 0; i < 18; i++) {
      const cloud = new Sprite(new SpriteMaterial({ map: textures[i % 3], transparent: true, depthWrite: false }));
      cloud.visible = false;
      this.clouds.push(cloud);
      this.born.push(0);
      this.group.add(cloud);
    }
  }

  trigger(head: Vector3, t: number) {
    this.start = t;
    this.clouds.forEach((cloud, i) => {
      const a = (i / this.clouds.length) * Math.PI * 2 + rand(-0.15, 0.15); // a full ring: everywhere you look
      const r = rand(0.8, 1.8);
      cloud.position.set(head.x + Math.sin(a) * r, head.y + rand(-0.5, 0.5), head.z - Math.cos(a) * r);
      this.born[i] = t + rand(0, 4); // they drift in over a few seconds
    });
  }

  update(dt: number, t: number) {
    if (t - this.start > 14) return; // every cloud has faded by now
    this.clouds.forEach((cloud, i) => {
      const age = t - this.born[i];
      cloud.visible = age > 0 && age < 9;
      if (!cloud.visible) return;
      cloud.position.y += dt * 0.08;
      cloud.position.x += Math.sin(t * 0.8 + i) * dt * 0.03;
      (cloud.material as SpriteMaterial).opacity = Math.min(age / 0.8, 1, (9 - age) / 1.5);
      const s = 0.32 * (0.8 + 0.2 * Math.min(age / 2, 1));
      cloud.scale.set(s, s * 0.625, 1);
    });
  }
}
