import {
  Box3,
  Euler,
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  CapsuleGeometry,
  Color,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from '@iwsdk/core';

export type Reaction =
  | 'fireworks'
  | 'blackout'
  | 'error'
  | 'jingle'
  | 'party'
  | 'slowmo'
  | 'sleep'
  | 'freeze'
  | 'birds'
  | 'notifications'
  | 'extinguish'
  | 'grow'
  | 'lightning'
  | 'feathers'
  | 'fizz'
  | 'bubblewrap'
  | 'popcorn'
  | 'spicy'
  | 'ocean'
  | 'gold'
  | 'magnet'
  | 'rain'
  | 'beam'
  | 'prism'
  | 'meteors'
  | 'galaxy'
  | 'torpedo';

export interface ThrowableDef {
  kind: string;
  label: string;
  /** How much burning it lowers the stress meter (0–100 scale). */
  stress: number;
  /** Colour the flames turn when it burns. */
  tint: number;
  reaction: Reaction;
  build: () => Object3D;
}

const mat = (color: number, extra: Partial<MeshStandardMaterial> = {}) =>
  Object.assign(new MeshStandardMaterial({ color, roughness: 0.7 }), extra);

/** One InstancedMesh for many identical parts = one draw call. */
function instanced(
  geo: ConstructorParameters<typeof InstancedMesh>[0],
  material: MeshStandardMaterial,
  poses: [Vector3, Quaternion?, Vector3?][],
) {
  const m = new InstancedMesh(geo, material, poses.length);
  poses.forEach(([p, q = new Quaternion(), s = new Vector3(1, 1, 1)], i) =>
    m.setMatrixAt(i, new Matrix4().compose(p, q, s)),
  );
  return m;
}

function puzzleCube() {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d')!;
  const colors = ['#d62d20', '#ffffff', '#ffd500', '#009b48', '#0046ad', '#ff5800'];
  g.fillStyle = '#111';
  g.fillRect(0, 0, 96, 96);
  for (let i = 0; i < 9; i++) {
    g.fillStyle = colors[(i * 7 + 3) % 6]; // scrambled, deterministic
    g.fillRect((i % 3) * 32 + 2, Math.floor(i / 3) * 32 + 2, 28, 28);
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return new Mesh(new BoxGeometry(0.11, 0.11, 0.11), mat(0xffffff, { map: tex }));
}

function squid() {
  const g = new Group();
  const mint = mat(0x9fe0c4, { roughness: 1 });
  const head = new Mesh(new SphereGeometry(0.075, 20, 14), mint);
  head.scale.set(1, 0.85, 1);
  head.position.y = 0.03;
  const legs: [Vector3, Quaternion, Vector3][] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    legs.push([
      new Vector3(Math.cos(a) * 0.07, -0.03, Math.sin(a) * 0.07),
      new Quaternion().setFromAxisAngle(new Vector3(-Math.sin(a), 0, Math.cos(a)), 1.2),
      new Vector3(1, 1, 1),
    ]);
  }
  const eyes = instanced(new SphereGeometry(0.012, 8, 6), mat(0x111111, { roughness: 0.2 }), [
    [new Vector3(-0.025, 0.04, 0.062)],
    [new Vector3(0.025, 0.04, 0.062)],
  ]);
  g.add(head, instanced(new CapsuleGeometry(0.018, 0.04, 4, 8), mint, legs), eyes);
  return g;
}

function laptop() {
  const g = new Group();
  const shell = mat(0x2a2d33, { metalness: 0.6, roughness: 0.4 });
  const base = new Mesh(new BoxGeometry(0.26, 0.012, 0.18), shell);
  const lid = new Group();
  lid.position.set(0, 0.006, -0.09);
  lid.rotation.x = -0.35; // opened ~110°
  const lidShell = new Mesh(new BoxGeometry(0.26, 0.17, 0.008), shell);
  lidShell.position.y = 0.085;
  const screen = new Mesh(
    new BoxGeometry(0.24, 0.15, 0.001),
    mat(0x2255ff, { emissive: new Color(0x3366ff), emissiveIntensity: 1.2 }),
  );
  screen.position.set(0, 0.085, 0.0045);
  lid.add(lidShell, screen);
  g.add(base, lid);
  return g;
}

function penguin() {
  const g = new Group();
  const body = new Mesh(new SphereGeometry(0.07, 20, 14), mat(0x15171c));
  body.scale.set(1, 1.35, 0.95);
  const belly = new Mesh(new SphereGeometry(0.058, 16, 12), mat(0xf4f4f4));
  belly.scale.set(1, 1.25, 0.8);
  belly.position.set(0, -0.01, 0.024);
  const orange = mat(0xff8a1e);
  const beak = new Mesh(new ConeGeometry(0.014, 0.035, 8), orange);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.05, 0.075);
  const feet = instanced(new SphereGeometry(0.022, 8, 6), orange, [
    [new Vector3(-0.025, -0.095, 0.03), undefined, new Vector3(1, 0.35, 1.4)],
    [new Vector3(0.025, -0.095, 0.03), undefined, new Vector3(1, 0.35, 1.4)],
  ]);
  const eyes = instanced(new SphereGeometry(0.008, 8, 6), mat(0x000000), [
    [new Vector3(-0.022, 0.07, 0.06)],
    [new Vector3(0.022, 0.07, 0.06)],
  ]);
  g.add(body, belly, beak, feet, eyes);
  return g;
}

function cactusGuy() {
  const g = new Group();
  const skin = mat(0xf39a2b);
  const body = new Mesh(new CapsuleGeometry(0.045, 0.12, 6, 14), skin);
  const arms = instanced(new CapsuleGeometry(0.02, 0.05, 4, 8), skin, [
    [new Vector3(-0.07, 0.02, 0), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)],
    [new Vector3(0.07, 0.02, 0), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)],
  ]);
  const spikes: [Vector3, Quaternion][] = [];
  for (let i = 0; i < 24; i++) {
    const a = i * 2.4; // golden-angle-ish spiral
    const y = -0.08 + (i / 24) * 0.17;
    const n = new Vector3(Math.cos(a), 0, Math.sin(a));
    spikes.push([
      n.clone().multiplyScalar(0.046).setY(y),
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), n),
    ]);
  }
  const hat = new Mesh(new SphereGeometry(0.035, 12, 8), mat(0xb04fc9));
  hat.position.y = 0.105;
  const eyes = instanced(new SphereGeometry(0.01, 8, 6), mat(0xfff6dc), [
    [new Vector3(-0.018, 0.05, 0.042)],
    [new Vector3(0.018, 0.05, 0.042)],
  ]);
  g.add(body, arms, instanced(new ConeGeometry(0.004, 0.018, 4), mat(0xffe08a), spikes), hat, eyes);
  return g;
}

const up = new Vector3(0, 1, 0);
const fwd = new Vector3(0, 0, 1);

function alarmClock() {
  const g = new Group();
  const red = mat(0xd8312b, { metalness: 0.3, roughness: 0.4 });
  const body = new Mesh(new CylinderGeometry(0.06, 0.06, 0.035, 24), red);
  body.quaternion.setFromUnitVectors(up, fwd); // face towards +Z
  const face = new Mesh(new CircleGeometry(0.052, 24), mat(0xfaf7ee));
  face.position.z = 0.0181;
  const hands = instanced(new BoxGeometry(0.004, 1, 0.002), mat(0x111111), [
    [new Vector3(0, 0.015, 0.02), undefined, new Vector3(1, 0.03, 1)],
    [new Vector3(0.01, 0, 0.02), new Quaternion().setFromAxisAngle(fwd, -Math.PI / 2), new Vector3(1, 0.02, 1)],
  ]);
  const bells = instanced(new SphereGeometry(0.022, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), red, [
    [new Vector3(-0.035, 0.058, 0), new Quaternion().setFromAxisAngle(fwd, 0.5)],
    [new Vector3(0.035, 0.058, 0), new Quaternion().setFromAxisAngle(fwd, -0.5)],
  ]);
  g.add(body, face, hands, bells);
  return g;
}

function hourglass() {
  const g = new Group();
  const wood = mat(0x8a5a2b, { roughness: 0.8 });
  const caps = instanced(new CylinderGeometry(0.045, 0.045, 0.012, 20), wood, [
    [new Vector3(0, 0.072, 0)],
    [new Vector3(0, -0.072, 0)],
  ]);
  const posts = instanced(
    new CylinderGeometry(0.004, 0.004, 0.135, 6),
    wood,
    [0, 1, 2].map((i) => [new Vector3(Math.cos((i * Math.PI * 2) / 3) * 0.037, 0, Math.sin((i * Math.PI * 2) / 3) * 0.037)] as [Vector3]),
  );
  const glassMat = mat(0xdff3ff, { transparent: true, opacity: 0.35, roughness: 0.05 });
  // Two glass bulbs meeting at a narrow neck; sand mostly in the bottom, a little left on top.
  const bulbs = instanced(new ConeGeometry(0.03, 0.065, 16, 1, true), glassMat, [
    [new Vector3(0, 0.0325, 0), new Quaternion().setFromAxisAngle(fwd, Math.PI)],
    [new Vector3(0, -0.0325, 0)],
  ]);
  const sandMat = mat(0xe8c070, { roughness: 1 });
  const sandBottom = new Mesh(new ConeGeometry(0.026, 0.03, 16), sandMat);
  sandBottom.position.y = -0.05;
  const sandTop = new Mesh(new ConeGeometry(0.014, 0.02, 12), sandMat);
  sandTop.rotation.z = Math.PI;
  sandTop.position.y = 0.012;
  g.add(caps, posts, bulbs, sandBottom, sandTop);
  return g;
}

function iceCubes() {
  const ice = mat(0xcff6ff, { transparent: true, opacity: 0.6, roughness: 0.05, emissive: new Color(0x1d3d4d) });
  const q = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z));
  const cube = new BoxGeometry(0.05, 0.05, 0.05);
  const g = new Group();
  g.add(
    instanced(cube, ice, [
      [new Vector3(-0.028, 0, 0.01), q(0, 0.3, 0)],
      [new Vector3(0.029, 0, -0.006), q(0, -0.5, 0)],
      [new Vector3(0, 0.046, 0.002), q(0.4, 0.8, 0.2)],
    ]),
    // Frosty white cores make each cube read as solid ice, not just glass.
    instanced(new BoxGeometry(0.028, 0.028, 0.028), mat(0xffffff, { transparent: true, opacity: 0.4 }), [
      [new Vector3(-0.028, 0, 0.01), q(0, 0.3, 0)],
      [new Vector3(0.029, 0, -0.006), q(0, -0.5, 0)],
      [new Vector3(0, 0.046, 0.002), q(0.4, 0.8, 0.2)],
    ]),
  );
  return g;
}

function envelopes() {
  const g = new Group();
  const stack = instanced(new BoxGeometry(0.16, 0.006, 0.1), mat(0xf3ead2), [
    [new Vector3(0, -0.008, 0), new Quaternion().setFromAxisAngle(up, 0.12)],
    [new Vector3(0.004, 0, 0.003), new Quaternion().setFromAxisAngle(up, -0.08)],
    [new Vector3(-0.003, 0.008, -0.002), new Quaternion().setFromAxisAngle(up, 0.03)],
  ]);
  const badge = new Mesh(new SphereGeometry(0.018, 12, 8), mat(0xff3b30, { emissive: new Color(0x661111) }));
  badge.position.set(0.075, 0.018, -0.045);
  g.add(stack, badge);
  return g;
}

function phone() {
  const g = new Group();
  const body = new Mesh(new BoxGeometry(0.075, 0.15, 0.009), mat(0x1c1c1f, { metalness: 0.5, roughness: 0.3 }));
  const screen = new Mesh(
    new BoxGeometry(0.068, 0.138, 0.001),
    mat(0x111a33, { emissive: new Color(0x2a4d9e), emissiveIntensity: 0.9 }),
  );
  screen.position.z = 0.005;
  const badge = new Mesh(new SphereGeometry(0.011, 10, 8), mat(0xff3b30, { emissive: new Color(0xaa1111) }));
  badge.position.set(0.034, 0.071, 0.007);
  g.add(body, screen, badge);
  return g;
}

function extinguisher() {
  const g = new Group();
  const tank = new Mesh(new CylinderGeometry(0.04, 0.04, 0.2, 18), mat(0xd01f1f, { metalness: 0.4, roughness: 0.35 }));
  const black = mat(0x151515);
  const valve = new Mesh(new CylinderGeometry(0.016, 0.022, 0.035, 12), black);
  valve.position.y = 0.117;
  const lever = new Mesh(new BoxGeometry(0.07, 0.008, 0.016), mat(0x9a9a9a, { metalness: 0.8, roughness: 0.3 }));
  lever.position.set(0.02, 0.14, 0);
  lever.rotation.z = -0.25;
  const hose = new Mesh(new CylinderGeometry(0.006, 0.006, 0.17, 8), black);
  hose.position.set(-0.048, 0.04, 0);
  hose.rotation.z = 0.15;
  g.add(tank, valve, lever, hose);
  return g;
}

function pinecone() {
  const g = new Group();
  const core = new Mesh(new SphereGeometry(0.03, 12, 10), mat(0x5a3a1c));
  core.scale.set(1, 1.7, 1);
  const scales: [Vector3, Quaternion][] = [];
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4;
    const k = i / 22;
    const y = -0.045 + k * 0.09;
    const r = 0.03 * Math.sin(Math.PI * (0.15 + 0.75 * k)) + 0.006;
    const n = new Vector3(Math.cos(a), -0.6, Math.sin(a)).normalize();
    scales.push([new Vector3(Math.cos(a) * r, y, Math.sin(a) * r), new Quaternion().setFromUnitVectors(up, n)]);
  }
  g.add(core, instanced(new ConeGeometry(0.012, 0.02, 4), mat(0x7a5230), scales));
  return g;
}

function battery() {
  const g = new Group();
  const body = new Mesh(new CylinderGeometry(0.017, 0.017, 0.07, 16), mat(0x1a1a1a, { roughness: 0.4 }));
  const band = new Mesh(new CylinderGeometry(0.0172, 0.0172, 0.024, 16), mat(0xd98c2b, { metalness: 0.7, roughness: 0.3 }));
  band.position.y = 0.023;
  const tip = new Mesh(new CylinderGeometry(0.006, 0.006, 0.006, 10), mat(0xbcbcbc, { metalness: 0.9, roughness: 0.2 }));
  tip.position.y = 0.038;
  g.add(body, band, tip);
  return g;
}


function pillow() {
  const geo = new BoxGeometry(0.22, 0.08, 0.15, 16, 2, 12);
  const pos = geo.attributes.position as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / 0.11;
    const w = pos.getZ(i) / 0.075;
    const puff = Math.sqrt(Math.max(0, (1 - u * u) * (1 - w * w)));
    pos.setY(i, pos.getY(i) * (0.08 + 0.92 * puff));
    // Corners pull in a little, like a real stuffed pillow.
    const pinch = 1 - 0.08 * Math.abs(u * w);
    pos.setX(i, pos.getX(i) * pinch);
    pos.setZ(i, pos.getZ(i) * pinch);
  }
  geo.computeVertexNormals();
  return new Mesh(geo, mat(0xf3f5fb, { roughness: 1 }));
}

function sodaCan() {
  const g = new Group();
  const body = new Mesh(new CylinderGeometry(0.033, 0.033, 0.12, 20), mat(0xd4171f, { metalness: 0.6, roughness: 0.3 }));
  const band = new Mesh(new CylinderGeometry(0.0335, 0.0335, 0.03, 20), mat(0xf4f4f4, { metalness: 0.3, roughness: 0.4 }));
  const top = new Mesh(new CylinderGeometry(0.028, 0.033, 0.008, 20), mat(0xc8c8c8, { metalness: 0.9, roughness: 0.2 }));
  top.position.y = 0.064;
  g.add(body, band, top);
  return g;
}

function bubbleWrap() {
  const g = new Group();
  const sheet = new Mesh(
    new BoxGeometry(0.15, 0.004, 0.11),
    mat(0xd8f0ff, { transparent: true, opacity: 0.55, roughness: 0.1 }),
  );
  const bubbles: [Vector3][] = [];
  for (let x = 0; x < 5; x++) for (let z = 0; z < 4; z++) bubbles.push([new Vector3(-0.056 + x * 0.028, 0.002, -0.039 + z * 0.026)]);
  const dome = new SphereGeometry(0.011, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  g.add(sheet, instanced(dome, mat(0xeaf8ff, { transparent: true, opacity: 0.7, roughness: 0.05 }), bubbles));
  return g;
}

function popcornBag() {
  const g = new Group();
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 8;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#d8241f';
    ctx.fillRect(i * 8, 0, 8, 8);
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const bag = new Mesh(new BoxGeometry(0.085, 0.12, 0.055), mat(0xffffff, { map: tex }));
  const kernels: [Vector3, Quaternion?, Vector3?][] = [];
  for (let i = 0; i < 9; i++) kernels.push([new Vector3(-0.03 + (i % 3) * 0.03, 0.068 + Math.floor(i / 3) * 0.008, -0.015 + Math.floor(i / 3) * 0.015)]);
  g.add(bag, instanced(new SphereGeometry(0.014, 8, 6), mat(0xfff1c9, { roughness: 1 }), kernels));
  return g;
}

function hotPepper() {
  const g = new Group();
  const pod = new Mesh(new ConeGeometry(0.02, 0.12, 12), mat(0xd60f0f, { roughness: 0.25 }));
  pod.rotation.z = Math.PI; // point down
  const stem = new Mesh(new CylinderGeometry(0.004, 0.006, 0.03, 6), mat(0x2f7d1e));
  stem.position.y = 0.072;
  stem.rotation.z = 0.4;
  const cap = new Mesh(new SphereGeometry(0.016, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x2f7d1e));
  cap.position.y = 0.058;
  g.add(pod, stem, cap);
  g.rotation.z = 0.6; // lying at a jaunty angle
  return g;
}

function seashell() {
  const R = 0.07;
  const SPREAD = 2.5; // radians the fan opens
  const RIBS = 11;
  const geo = new RingGeometry(0.004, R, 48, 8, Math.PI / 2 - SPREAD / 2, SPREAD);
  const pos = geo.attributes.position as BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const coral = new Color(0xe0714f);
  const cream = new Color(0xffe6cc);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const k = Math.hypot(x, y) / R;
    const a = Math.atan2(y, x) - (Math.PI / 2 - SPREAD / 2);
    const rib = Math.abs(Math.sin((a / SPREAD) * RIBS * Math.PI)); // 0 in a groove, 1 on a ridge
    const rim = 1 + 0.06 * rib * k; // ridges poke out at the edge = scalloped rim
    pos.setXYZ(i, x * rim, y * rim, 0.022 * (1 - k * k) + 0.005 * rib * k);
    c.copy(coral).lerp(cream, k * 0.8).multiplyScalar(0.8 + 0.2 * rib);
    c.toArray(colors, i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const shell = new Mesh(geo, mat(0xffffff, { vertexColors: true, side: DoubleSide, roughness: 0.55 }));
  const ears = instanced(new BoxGeometry(0.018, 0.012, 0.004), mat(0xe9876a), [
    [new Vector3(-0.011, 0.002, 0.004)],
    [new Vector3(0.011, 0.002, 0.004)],
  ]);
  const g = new Group();
  g.add(shell, ears);
  g.rotation.x = -1.1; // tipped up so you see the ribbed outside
  return g;
}

function billStack() {
  const g = new Group();
  const stack = instanced(new BoxGeometry(0.15, 0.006, 0.07), mat(0x6fa26b, { roughness: 0.9 }), [
    [new Vector3(0, -0.009, 0), new Quaternion().setFromAxisAngle(up, 0.1)],
    [new Vector3(0.003, -0.003, 0.002), new Quaternion().setFromAxisAngle(up, -0.06)],
    [new Vector3(-0.002, 0.003, -0.001), new Quaternion().setFromAxisAngle(up, 0.04)],
    [new Vector3(0.002, 0.009, 0.001), new Quaternion().setFromAxisAngle(up, -0.12)],
  ]);
  const band = new Mesh(new BoxGeometry(0.03, 0.028, 0.074), mat(0xe8d9a8));
  g.add(stack, band);
  return g;
}

function magnet() {
  const g = new Group();
  const arc = new Mesh(new TorusGeometry(0.04, 0.014, 10, 20, Math.PI), mat(0xd52020, { roughness: 0.35 }));
  const tips = instanced(new CylinderGeometry(0.014, 0.014, 0.03, 12), mat(0xcfcfcf, { metalness: 0.9, roughness: 0.25 }), [
    [new Vector3(-0.04, -0.015, 0)],
    [new Vector3(0.04, -0.015, 0)],
  ]);
  g.add(arc, tips);
  return g;
}

function umbrella() {
  const g = new Group();
  const canopy = new Mesh(new ConeGeometry(0.1, 0.05, 8, 1, true), mat(0x2d6fd6, { side: DoubleSide, roughness: 0.6 }));
  canopy.position.y = 0.07;
  const dark = mat(0x222222);
  const shaft = new Mesh(new CylinderGeometry(0.003, 0.003, 0.17, 6), dark);
  const handle = new Mesh(new TorusGeometry(0.014, 0.004, 6, 12, Math.PI), dark);
  handle.position.set(0.014, -0.085, 0);
  handle.rotation.z = Math.PI;
  g.add(canopy, shaft, handle);
  return g;
}

function energyHilt() {
  const g = new Group();
  const metal = mat(0xb8bcc4, { metalness: 0.9, roughness: 0.25 });
  const body = new Mesh(new CylinderGeometry(0.016, 0.016, 0.13, 16), metal);
  const emitter = new Mesh(new CylinderGeometry(0.021, 0.017, 0.025, 16), metal);
  emitter.position.y = 0.075;
  const grips = instanced(
    new CylinderGeometry(0.0175, 0.0175, 0.008, 16),
    mat(0x161616, { roughness: 0.8 }),
    [-0.04, -0.025, -0.01, 0.005].map((y) => [new Vector3(0, y, 0)] as [Vector3]),
  );
  const button = new Mesh(new BoxGeometry(0.008, 0.012, 0.006), mat(0xd01818, { emissive: new Color(0x550000) }));
  button.position.set(0, 0.03, 0.017);
  g.add(body, emitter, grips, button);
  g.rotation.z = 0.35;
  return g;
}

function energyCrystal() {
  const m = new Mesh(
    new OctahedronGeometry(0.04),
    mat(0xb35cff, { transparent: true, opacity: 0.8, emissive: new Color(0x5a1aa0), emissiveIntensity: 1.2, roughness: 0.1, flatShading: true }),
  );
  m.scale.set(1, 2, 1);
  return m;
}

function asteroid() {
  const m = new Mesh(new DodecahedronGeometry(0.05, 0), mat(0x6e6258, { roughness: 1, flatShading: true }));
  m.scale.set(1, 0.8, 0.9);
  m.rotation.set(0.4, 0.7, 0.2);
  return m;
}

function galaxyOrb() {
  const g = new Group();
  const glass = new Mesh(
    new SphereGeometry(0.045, 20, 14),
    mat(0x1a1f5a, { transparent: true, opacity: 0.75, emissive: new Color(0x1a1f6a), roughness: 0.1 }),
  );
  const core = new Mesh(new SphereGeometry(0.012, 10, 8), mat(0xffffff, { emissive: new Color(0xfff2d0), emissiveIntensity: 2 }));
  const ring = new Mesh(new TorusGeometry(0.06, 0.003, 6, 40), mat(0xc8b8ff, { emissive: new Color(0x6a50c0) }));
  ring.rotation.x = 1.2;
  g.add(glass, core, ring);
  return g;
}

function plasmaTorpedo() {
  const g = new Group();
  const hull = new Mesh(new CapsuleGeometry(0.022, 0.1, 6, 14), mat(0xa9b0ba, { metalness: 0.85, roughness: 0.3 }));
  hull.rotation.z = Math.PI / 2;
  const nose = new Mesh(new SphereGeometry(0.02, 12, 10), mat(0x4fb8ff, { emissive: new Color(0x2a8fff), emissiveIntensity: 1.5 }));
  nose.position.x = 0.07;
  const fins = instanced(
    new BoxGeometry(0.03, 0.002, 0.03),
    mat(0x5b626c, { metalness: 0.7, roughness: 0.4 }),
    [0, 1, 2, 3].map((i) => [new Vector3(-0.065, 0, 0), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (i * Math.PI) / 2)] as [Vector3, Quaternion]),
  );
  g.add(hull, nose, fins);
  return g;
}

// Order matters: objects fill SPOTS in game.ts in this order (waist row first, then chest, knee, head).
export const CATALOG: ThrowableDef[] = [
  // All 27 are out at once; earlier entries get the easier-to-reach spots (see SPOTS in game.ts).
  { kind: 'cube', label: 'Puzzle cube', stress: 15, tint: 0xff3fd2, reaction: 'fireworks', build: puzzleCube },
  { kind: 'squid', label: 'Squid plushie', stress: 15, tint: 0x6a3cff, reaction: 'blackout', build: squid },
  { kind: 'laptop', label: 'Work laptop', stress: 30, tint: 0x2f7bff, reaction: 'error', build: laptop },
  { kind: 'penguin', label: 'Penguin', stress: 20, tint: 0x9fe8ff, reaction: 'jingle', build: penguin },
  { kind: 'cactus', label: 'Cactus guy', stress: 20, tint: 0x5cff5c, reaction: 'party', build: cactusGuy },
  { kind: 'hilt', label: 'Energy-sword hilt', stress: 15, tint: 0x5ff2ff, reaction: 'beam', build: energyHilt },
  { kind: 'crystal', label: 'Energy crystal', stress: 15, tint: 0xb35cff, reaction: 'prism', build: energyCrystal },
  { kind: 'pillow', label: 'Pillow', stress: 10, tint: 0xffffff, reaction: 'feathers', build: pillow },
  { kind: 'soda', label: 'Soda can', stress: 10, tint: 0xa0522d, reaction: 'fizz', build: sodaCan },
  { kind: 'popcorn', label: 'Popcorn', stress: 10, tint: 0xffe9a8, reaction: 'popcorn', build: popcornBag },
  { kind: 'galaxy', label: 'Galaxy orb', stress: 15, tint: 0x8a7dff, reaction: 'galaxy', build: galaxyOrb },
  { kind: 'torpedo', label: 'Plasma torpedo', stress: 20, tint: 0x4fb8ff, reaction: 'torpedo', build: plasmaTorpedo },
  { kind: 'phone', label: 'Phone', stress: 10, tint: 0xff3b30, reaction: 'notifications', build: phone },
  { kind: 'extinguisher', label: 'Fire extinguisher', stress: 10, tint: 0xffffff, reaction: 'extinguish', build: extinguisher },
  { kind: 'asteroid', label: 'Asteroid chunk', stress: 15, tint: 0xff8a3d, reaction: 'meteors', build: asteroid },
  { kind: 'hourglass', label: 'Hourglass', stress: 10, tint: 0xffd27a, reaction: 'slowmo', build: hourglass },
  { kind: 'pepper', label: 'Hot pepper', stress: 15, tint: 0xff1a1a, reaction: 'spicy', build: hotPepper },
  { kind: 'clock', label: 'Alarm clock', stress: 10, tint: 0xb9a8ff, reaction: 'sleep', build: alarmClock },
  { kind: 'bubblewrap', label: 'Bubble wrap', stress: 10, tint: 0xbfe6ff, reaction: 'bubblewrap', build: bubbleWrap },
  { kind: 'ice', label: 'Ice cube', stress: 10, tint: 0x9ff0ff, reaction: 'freeze', build: iceCubes },
  { kind: 'seashell', label: 'Seashell', stress: 20, tint: 0x3fe0d0, reaction: 'ocean', build: seashell },
  { kind: 'battery', label: 'Battery', stress: 10, tint: 0x66ccff, reaction: 'lightning', build: battery },
  { kind: 'bills', label: 'Pile of bills', stress: 15, tint: 0xffd700, reaction: 'gold', build: billStack },
  { kind: 'mail', label: 'Inbox', stress: 15, tint: 0xffffff, reaction: 'birds', build: envelopes },
  { kind: 'magnet', label: 'Magnet', stress: 10, tint: 0xff4040, reaction: 'magnet', build: magnet },
  { kind: 'pinecone', label: 'Pinecone', stress: 15, tint: 0x7cff6b, reaction: 'grow', build: pinecone },
  { kind: 'umbrella', label: 'Umbrella', stress: 10, tint: 0x6fa8ff, reaction: 'rain', build: umbrella },
];

/** Re-centre a model on its bounding box so a Box collider of `size` fits it. */
export function centered(object: Object3D) {
  const box = new Box3().setFromObject(object);
  const center = box.getCenter(new Vector3());
  const root = new Group();
  object.position.sub(center);
  root.add(object);
  return { root, size: box.getSize(new Vector3()) };
}

