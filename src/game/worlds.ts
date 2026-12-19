import * as THREE from 'three';
import { PETS, type PetId, type SceneId } from './types';
import type { TextureLibrary } from './textures';

export interface HomePetSpot {
  id: PetId;
  x: number;
  z: number;
  radius: number;
  faceAngle: number;
}

export const HOME_PET_SPOTS: HomePetSpot[] = [
  { id: 'boba', x: -6.0, z: 2.3, radius: 1.05, faceAngle: 0.48 },
  { id: 'taetae', x: -2.15, z: 4.15, radius: 0.95, faceAngle: 0.16 },
  { id: 'luna', x: 2.15, z: 4.15, radius: 0.95, faceAngle: -0.16 },
  { id: 'sugar', x: 6.0, z: 2.3, radius: 1.05, faceAngle: -0.48 },
];

export interface PortalEntry {
  id: PetId;
  group: THREE.Group;
  ring: THREE.Mesh;
  outerRing: THREE.Mesh;
  disc: THREE.Mesh;
  halo: THREE.Sprite;
  index: number;
  scale: number;
  baseY: number;
}

export interface WorldBundle {
  id: SceneId;
  scene: THREE.Scene;
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
  update: (elapsed: number, dt: number, hoveredPortal: PetId | null) => void;
  portalHits: THREE.Mesh[];
  hutGroup?: THREE.Group;
  portals?: PortalEntry[];
}

const RAND = (a: number, b: number) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

const sharedGeos = {
  sphere: new THREE.SphereGeometry(1, 18, 14),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 10),
  box: new THREE.BoxGeometry(1, 1, 1),
  ico: new THREE.IcosahedronGeometry(1, 1),
  oct: new THREE.OctahedronGeometry(1, 0),
  blade: new THREE.ConeGeometry(0.06, 0.62, 4),
};

function makeMat(c: number, opts?: THREE.MeshStandardMaterialParameters) {
  return new THREE.MeshStandardMaterial({
    color: c,
    roughness: 0.85,
    metalness: 0.02,
    ...opts,
  });
}

function makeEmissive(c: number, intensity = 1.0) {
  return new THREE.MeshStandardMaterial({
    color: c,
    emissive: c,
    emissiveIntensity: intensity,
    roughness: 0.35,
  });
}

function addMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number] | null,
  parent: THREE.Object3D,
  scale?: [number, number, number],
  castShadow = false,
  receiveShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
  if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function createBaseScene(
  skyColor: number,
  fogDensity: number,
  hemiSky: number,
  hemiGround: number,
  hemiIntensity: number,
  envMap: THREE.Texture | null,
): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.FogExp2(skyColor, fogDensity);
  if (envMap) {
    scene.environment = envMap;
  }
  scene.add(new THREE.HemisphereLight(hemiSky, hemiGround, hemiIntensity));
  return scene;
}

function addGround(
  scene: THREE.Scene,
  map: THREE.CanvasTexture,
  bumpMap: THREE.CanvasTexture,
  radius = 65,
  roughness = 0.94,
): THREE.Mesh {
  const g = addMesh(
    new THREE.CircleGeometry(radius, 56),
    new THREE.MeshStandardMaterial({
      map,
      bumpMap,
      bumpScale: 0.08,
      roughness,
      metalness: 0.0,
    }),
    [0, 0, 0],
    scene,
    undefined,
    false,
    true,
  );
  g.rotation.x = -Math.PI / 2;
  return g;
}

function addStudioLights(
  scene: THREE.Scene,
  keyColor: number,
  keyIntensity: number,
  keyPos: [number, number, number],
  rimColor: number,
  rimIntensity: number,
  enableShadows: boolean,
  shadowExtent = 12,
): THREE.DirectionalLight {
  const key = new THREE.DirectionalLight(keyColor, keyIntensity);
  key.position.set(keyPos[0], keyPos[1], keyPos[2]);
  if (enableShadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 45;
    key.shadow.camera.left = -shadowExtent;
    key.shadow.camera.right = shadowExtent;
    key.shadow.camera.top = shadowExtent;
    key.shadow.camera.bottom = -shadowExtent;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.025;
  }
  scene.add(key);

  // Soft backlight rim to illuminate fur sheen silhouettes
  const rim = new THREE.DirectionalLight(rimColor, rimIntensity);
  rim.position.set(-keyPos[0] * 0.7, 9, -11);
  scene.add(rim);

  return key;
}

/** Swaying wind-blown grass blades clustered into animated groups */
function addSwayingGrass(
  scene: THREE.Scene,
  colorHex: number,
  clusterCount: number,
  bladesPerCluster: number,
  radiusMin: number,
  radiusMax: number,
): (t: number) => void {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.85,
  });
  const total = clusterCount * bladesPerCluster;
  const inst = new THREE.InstancedMesh(sharedGeos.blade, mat, total);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();

  const meta: { x: number; z: number; h: number; yaw: number; phase: number; tilt: number }[] = [];
  let idx = 0;
  for (let i = 0; i < clusterCount; i++) {
    const ang = RAND(0, TAU);
    const r = RAND(radiusMin, radiusMax);
    const cx = Math.cos(ang) * r;
    const cz = Math.sin(ang) * r * 0.72 - 1.0;
    const ph = RAND(0, TAU);
    for (let j = 0; j < bladesPerCluster; j++) {
      const bx = cx + RAND(-0.45, 0.45);
      const bz = cz + RAND(-0.45, 0.45);
      const h = RAND(0.65, 1.35);
      const yaw = RAND(0, TAU);
      const tilt = RAND(-0.14, 0.14);
      meta.push({ x: bx, z: bz, h, yaw, phase: ph + j * 0.3, tilt });
      dummy.position.set(bx, h * 0.3, bz);
      dummy.rotation.set(tilt, yaw, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      c.setHex(colorHex).offsetHSL(RAND(-0.03, 0.03), RAND(-0.06, 0.06), RAND(-0.08, 0.09));
      inst.setColorAt(idx, c);
      idx++;
    }
  }
  inst.computeBoundingSphere();
  inst.frustumCulled = false;
  scene.add(inst);

  // Animate gentle breeze waves through the grass every frame
  return (t: number) => {
    for (let i = 0; i < meta.length; i++) {
      const m = meta[i];
      const sway = Math.sin(t * 1.9 + m.phase + m.x * 0.4) * 0.22;
      dummy.position.set(m.x, m.h * 0.3, m.z);
      dummy.rotation.set(m.tilt + sway * 0.45, m.yaw, sway);
      dummy.scale.set(1, m.h, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  };
}

function addParticles(
  scene: THREE.Scene,
  textures: TextureLibrary,
  count: number,
  bx: number,
  by: number,
  bz: number,
  color: number,
  size: number,
  mode: 'fly' | 'fall' | 'rain' | 'petal',
  speed = 1,
  additive = true,
): (t: number, dt: number) => void {
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = RAND(-bx, bx);
    positions[i * 3 + 1] = RAND(0.2, by);
    positions[i * 3 + 2] = RAND(-bz, bz);
    phases[i] = RAND(0, TAU);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    map: textures.glow,
    transparent: true,
    opacity: additive ? 0.85 : 0.78,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  return (t: number, dt: number) => {
    for (let i = 0; i < count; i++) {
      const j = i * 3;
      const ph = phases[i];
      if (mode === 'fly') {
        positions[j] += Math.sin(t * 0.65 + ph) * 0.013 * speed;
        positions[j + 1] += Math.cos(t * 0.85 + ph * 2) * 0.009 * speed;
        positions[j + 2] += Math.sin(t * 0.52 + ph * 3) * 0.013 * speed;
      } else {
        positions[j + 1] -= speed * dt * (mode === 'rain' ? 14 : 1.05);
        positions[j] += Math.sin(t + ph) * 0.012 + (mode === 'petal' ? 0.58 * dt : 0);
        if (positions[j + 1] < 0) {
          positions[j + 1] = by;
          positions[j] = RAND(-bx, bx);
        }
        if (positions[j] > bx) positions[j] = -bx;
      }
    }
    geo.attributes.position.needsUpdate = true;
    if (mode === 'fly') {
      mat.opacity = 0.58 + 0.35 * Math.sin(t * 2.1);
    }
  };
}

function addStarfield(scene: THREE.Scene, textures: TextureLibrary, count = 360): THREE.Points {
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = RAND(0, TAU);
    const phi = RAND(0.12, 1.42);
    arr[i * 3] = Math.cos(theta) * Math.cos(phi) * 120;
    arr[i * 3 + 1] = Math.sin(phi) * 120;
    arr[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * 120 - 20;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const stars = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      color: 0xffffff,
      size: 1.8,
      map: textures.glow,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  );
  scene.add(stars);
  return stars;
}

function addAurora(
  scene: THREE.Scene,
  textures: TextureLibrary,
  pos: [number, number, number],
  c1: number,
  c2: number,
): (t: number) => void {
  const geo1 = new THREE.PlaneGeometry(95, 18, 36, 1);
  const attr1 = geo1.attributes.position;
  const orig = new Float32Array(attr1.array);

  const mat1 = new THREE.MeshBasicMaterial({
    map: textures.aurora,
    color: c1,
    transparent: true,
    opacity: 0.46,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const mesh1 = new THREE.Mesh(geo1, mat1);
  mesh1.position.set(pos[0], pos[1], pos[2]);
  scene.add(mesh1);

  const mat2 = mat1.clone();
  mat2.color = new THREE.Color(c2);
  const mesh2 = new THREE.Mesh(geo1.clone(), mat2);
  mesh2.position.set(pos[0] + 10, pos[1] - 2, pos[2] + 8);
  scene.add(mesh2);

  return (t: number) => {
    for (let i = 0; i < attr1.count; i++) {
      attr1.setZ(i, Math.sin(orig[i * 3] * 0.14 + t * 0.5) * 4.2);
      attr1.setY(i, orig[i * 3 + 1] + Math.sin(orig[i * 3] * 0.2 + t * 0.4) * 1.15);
    }
    attr1.needsUpdate = true;
    mat1.opacity = 0.36 + Math.sin(t * 0.6) * 0.14;
    mat2.opacity = 0.26 + Math.cos(t * 0.5) * 0.12;
    mesh2.position.x = pos[0] + 10 + Math.sin(t * 0.12) * 6;
  };
}

function addPine(
  scene: THREE.Scene,
  x: number,
  z: number,
  h: number,
  foliageColor: number,
  snowy = false,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  scene.add(g);
  addMesh(sharedGeos.cyl, makeMat(0x3a2a22), [0, 0.45, 0], g, [(0.22 * h) / 4, 0.9, (0.22 * h) / 4]);
  for (let i = 0; i < 4; i++) {
    const w = ((1.65 - i * 0.32) * h) / 4;
    const y = h * 0.18 + i * h * 0.2;
    addMesh(sharedGeos.cone, makeMat(foliageColor), [0, y + h * 0.13, 0], g, [w, h * 0.34, w]);
    if (snowy) {
      addMesh(sharedGeos.cone, makeMat(0xf0f6ff, { roughness: 0.72 }), [0, y + h * 0.175, 0], g, [
        w * 0.82,
        h * 0.29,
        w * 0.82,
      ]);
    }
  }
  return g;
}

function addGlidingBirds(scene: THREE.Scene, color: number, count: number, height: number): (t: number) => void {
  const birds: { g: THREE.Group; wL: THREE.Mesh; wR: THREE.Mesh; phase: number; r: number; speed: number }[] = [];
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide });
  for (let i = 0; i < count; i++) {
    const g = new THREE.Group();
    const wL = addMesh(new THREE.PlaneGeometry(0.65, 0.24), mat, [0.3, 0, 0], g);
    const wR = addMesh(new THREE.PlaneGeometry(0.65, 0.24), mat, [-0.3, 0, 0], g);
    wL.rotation.x = -Math.PI / 2;
    wR.rotation.x = -Math.PI / 2;
    scene.add(g);
    birds.push({ g, wL, wR, phase: RAND(0, TAU), r: RAND(8, 17), speed: RAND(0.24, 0.42) });
  }
  return (t: number) => {
    birds.forEach((b) => {
      const ang = t * b.speed + b.phase;
      b.g.position.set(
        Math.cos(ang) * b.r,
        height + Math.sin(t * 0.8 + b.phase) * 1.1,
        Math.sin(ang) * b.r * 0.65 - 12,
      );
      b.g.rotation.y = -ang;
      b.g.rotation.z = 0.18; // gentle banking turn
      const flap = Math.sin(t * 7.5 + b.phase) * 0.55;
      b.wL.rotation.y = flap;
      b.wR.rotation.y = -flap;
    });
  };
}

export function buildWorld(
  id: SceneId,
  textures: TextureLibrary,
  envMap: THREE.Texture | null,
  enableShadows: boolean,
): WorldBundle {
  if (id === 'home') return buildHome(textures, envMap, enableShadows);
  if (id === 'boba') return buildBoba(textures, envMap, enableShadows);
  if (id === 'taetae') return buildTaeTae(textures, envMap, enableShadows);
  if (id === 'luna') return buildLuna(textures, envMap, enableShadows);
  return buildSugar(textures, envMap, enableShadows);
}

/* ==================== HOME: THE ENCHANTED MANOR ==================== */
function createTwilightSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(145, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x06081e) },
      midColor: { value: new THREE.Color(0x16174a) },
      horizonColor: { value: new THREE.Color(0x3a2a6b) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.24, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

function addGnarledMagicalTree(
  scene: THREE.Scene,
  textures: TextureLibrary,
  x: number,
  z: number,
  flipX: number,
  glowHex: number,
  leafHex: number,
): { blossoms: { mesh: THREE.Mesh; base: THREE.Vector3 }[]; pendants: THREE.Group[] } {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  scene.add(tree);

  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    bumpMap: textures.barkBump,
    bumpScale: 0.09,
    roughness: 0.92,
  });

  // Curved organic main trunk
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.2, 0),
    new THREE.Vector3(flipX * 0.28, 1.6, 0.2),
    new THREE.Vector3(flipX * -0.18, 3.6, -0.15),
    new THREE.Vector3(flipX * 0.4, 5.4, 0.08),
    new THREE.Vector3(flipX * 0.8, 6.7, -0.1),
  ]);
  addMesh(new THREE.TubeGeometry(trunkCurve, 18, 0.62, 10, false), barkMat, null, tree, undefined, true, true);

  // Flared root buttresses gripping the earth
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + 0.4;
    const rc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(ang) * 0.35, 1.05, Math.sin(ang) * 0.35),
      new THREE.Vector3(Math.cos(ang) * 0.9, 0.35, Math.sin(ang) * 0.9),
      new THREE.Vector3(Math.cos(ang) * 1.45, -0.08, Math.sin(ang) * 1.45),
    ]);
    addMesh(new THREE.TubeGeometry(rc, 8, 0.22, 8, false), barkMat, null, tree, undefined, true, true);
  }

  // Spreading branches
  const boughDefs: [number, number, number, number, number, number][] = [
    [flipX * 2.4, 6.8, 0.9, 1.6, 0.9, 0.5],
    [flipX * -2.0, 6.5, 0.5, -1.2, 1.1, 0.2],
    [flipX * 0.6, 8.1, -0.9, 0.4, 1.3, -0.6],
  ];
  boughDefs.forEach(([ex, ey, ez]) => {
    const bc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(flipX * 0.2, 4.9, 0),
      new THREE.Vector3(ex * 0.55, ey - 0.5, ez * 0.5),
      new THREE.Vector3(ex, ey, ez),
    ]);
    addMesh(new THREE.TubeGeometry(bc, 10, 0.24, 8, false), barkMat, null, tree, undefined, true, true);
  });

  // Layered realistic dark foliage canopy + soft bioluminescent blossom puffs
  const leafMat = new THREE.MeshStandardMaterial({ color: leafHex, roughness: 0.88 });
  const blossoms: { mesh: THREE.Mesh; base: THREE.Vector3 }[] = [];
  const pendants: THREE.Group[] = [];

  for (let i = 0; i < 10; i++) {
    const px = flipX * 0.4 + RAND(-2.9, 2.9);
    const py = 7.3 + RAND(-0.8, 2.2);
    const pz = RAND(-2.2, 1.8);
    addMesh(sharedGeos.ico, leafMat, [px, py, pz], tree, [RAND(1.3, 2.1), RAND(0.9, 1.35), RAND(1.2, 1.9)], true, true);
  }
  for (let i = 0; i < 9; i++) {
    const bMat = new THREE.MeshStandardMaterial({
      color: glowHex,
      emissive: glowHex,
      emissiveIntensity: 0.65,
      roughness: 0.5,
      transparent: true,
      opacity: 0.88,
    });
    const bm = addMesh(
      sharedGeos.ico,
      bMat,
      [flipX * 0.3 + RAND(-2.8, 2.8), 6.8 + RAND(-0.8, 2.2), RAND(-1.8, 1.9)],
      tree,
      [RAND(0.55, 0.95), RAND(0.45, 0.72), RAND(0.55, 0.95)],
      false,
      false,
    );
    blossoms.push({ mesh: bm, base: bm.position.clone() });
  }

  // Hanging glowing blossom tendrils gently swaying beneath boughs
  for (let i = 0; i < 6; i++) {
    const pGroup = new THREE.Group();
    pGroup.position.set(flipX * 0.5 + RAND(-2.4, 2.4), 6.1 + RAND(-0.4, 0.6), RAND(-1.2, 1.6));
    const len = RAND(1.1, 2.2);
    addMesh(sharedGeos.cyl, makeMat(0x284e3d), [0, -len * 0.5, 0], pGroup, [0.025, len, 0.025], false, false);
    addMesh(sharedGeos.sphere, makeEmissive(glowHex, 1.55), [0, -len, 0], pGroup, [0.09, 0.12, 0.09], false, false);
    tree.add(pGroup);
    pendants.push(pGroup);
  }

  const tl = new THREE.PointLight(glowHex, 1.5, 16);
  tl.position.set(x + flipX * 0.6, 6.2, z + 2.2);
  scene.add(tl);

  return { blossoms, pendants };
}

function addGardenLamp(parent: THREE.Object3D, x: number, z: number, height = 2.45): THREE.Group {
  const lamp = new THREE.Group();
  lamp.position.set(x, 0, z);
  parent.add(lamp);

  const ironMat = makeMat(0x1f222c, { metalness: 0.78, roughness: 0.36 });
  addMesh(sharedGeos.cyl, ironMat, [0, 0.14, 0], lamp, [0.16, 0.28, 0.16], true);
  addMesh(sharedGeos.cyl, ironMat, [0, height * 0.5, 0], lamp, [0.055, height, 0.055], true);
  // Curved shepherd's crook arm
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, height - 0.05, 0),
    new THREE.Vector3(0, height + 0.38, 0.15),
    new THREE.Vector3(0, height + 0.26, 0.42),
  ]);
  addMesh(new THREE.TubeGeometry(armCurve, 10, 0.032, 6, false), ironMat, null, lamp);

  // Hanging brass lantern head
  const head = new THREE.Group();
  head.position.set(0, height + 0.22, 0.42);
  lamp.add(head);
  addMesh(sharedGeos.cone, ironMat, [0, -0.06, 0], head, [0.19, 0.14, 0.19]);
  addMesh(sharedGeos.sphere, makeEmissive(0xffc96b, 2.2), [0, -0.22, 0], head, [0.13, 0.18, 0.13]);
  addMesh(sharedGeos.cyl, ironMat, [0, -0.37, 0], head, [0.11, 0.05, 0.11]);
  const pl = new THREE.PointLight(0xffb454, 1.35, 9.5);
  pl.position.set(0, -0.24, 0.15);
  head.add(pl);
  return head;
}

function buildHome(
  textures: TextureLibrary,
  envMap: THREE.Texture | null,
  enableShadows: boolean,
): WorldBundle {
  const scene = createBaseScene(0x16174a, 0.014, 0x9da4ff, 0x1e2c3a, 1.02, envMap);
  scene.add(createTwilightSkyDome());

  // Main cool moonlight key + warm rim bounce
  addStudioLights(scene, 0xcad6ff, 1.35, [11, 18, 4], 0xffb2f0, 0.58, enableShadows, 18);
  // Subtle front fill so pet fur sheen reads warmly across the courtyard
  const frontFill = new THREE.DirectionalLight(0xffd7b0, 0.52);
  frontFill.position.set(-6, 7, 14);
  scene.add(frontFill);

  const groundTex = textures.createGroundTexture('#1f4f3c', '#14382c', '#326f52');
  const groundBump = textures.createGroundBump();
  addGround(scene, groundTex, groundBump, 78, 0.94);

  const upGrass = addSwayingGrass(scene, 0x2f7d54, 34, 6, 4.8, 15);

  // Materials for the realistic magical timber-frame house
  const masonryMat = new THREE.MeshStandardMaterial({
    map: textures.masonry,
    bumpMap: textures.masonryBump,
    bumpScale: 0.08,
    roughness: 0.88,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    map: textures.plaster,
    bumpMap: textures.plasterBump,
    bumpScale: 0.045,
    roughness: 0.9,
  });
  const oakMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    bumpMap: textures.woodBump,
    bumpScale: 0.06,
    color: 0x5c3a22,
    roughness: 0.78,
  });
  const darkOakMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    bumpMap: textures.woodBump,
    bumpScale: 0.06,
    color: 0x3a2416,
    roughness: 0.76,
  });
  const slateMat = new THREE.MeshPhysicalMaterial({
    map: textures.slateShingle,
    bumpMap: textures.slateShingleBump,
    bumpScale: 0.09,
    roughness: 0.54,
    metalness: 0.08,
    clearcoat: 0.25,
    clearcoatRoughness: 0.45,
  });
  // ExtrudeGeometry uses world-unit UVs, so scale shingle tiling down for realistic roof tiles
  const gableSlateMap = textures.slateShingle.clone();
  gableSlateMap.repeat.set(0.42, 0.42);
  gableSlateMap.needsUpdate = true;
  const gableSlateBump = textures.slateShingleBump.clone();
  gableSlateBump.repeat.set(0.42, 0.42);
  gableSlateBump.needsUpdate = true;
  const mainRoofSlateMat = slateMat.clone();
  mainRoofSlateMat.map = gableSlateMap;
  mainRoofSlateMat.bumpMap = gableSlateBump;
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0x4b8779,
    metalness: 0.65,
    roughness: 0.36,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xf0c25d,
    metalness: 0.9,
    roughness: 0.22,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x20222e,
    metalness: 0.78,
    roughness: 0.38,
  });

  // Winding cobblestone garden path leading from foreground to the porch steps
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const px = Math.sin(t * Math.PI * 1.4) * 0.65;
    const pz = -1.6 + i * 0.85;
    addMesh(
      sharedGeos.cyl,
      new THREE.MeshStandardMaterial({
        map: textures.stone,
        bumpMap: textures.stoneBump,
        bumpScale: 0.06,
        roughness: 0.84,
      }),
      [px, 0.04, pz],
      scene,
      [0.82 - t * 0.14 + RAND(-0.06, 0.08), 0.08, 0.54 + RAND(-0.05, 0.08)],
      false,
      true,
    );
    // Flanking pebble edging
    if (i > 1 && i < 10) {
      for (const s of [-1, 1]) {
        addMesh(
          sharedGeos.ico,
          masonryMat,
          [px + s * 1.05, 0.09, pz + RAND(-0.2, 0.2)],
          scene,
          [0.2 + RAND(0, 0.08), 0.12, 0.18 + RAND(0, 0.08)],
          false,
          true,
        );
      }
    }
  }

  /* ==================== THE REALISTIC MAGICAL MANOR ==================== */
  const hut = new THREE.Group();
  hut.position.set(0, 0, -5.8);
  scene.add(hut);

  // 1) Raised stone foundation plinth & front porch terrace
  addMesh(sharedGeos.box, masonryMat, [0, 0.34, 0], hut, [6.2, 0.68, 4.4], true, true);
  // Wide front terrace deck + 2 curved entry steps
  addMesh(sharedGeos.box, masonryMat, [0, 0.26, 2.55], hut, [3.2, 0.52, 1.35], true, true);
  addMesh(sharedGeos.box, masonryMat, [0, 0.12, 3.35], hut, [2.8, 0.24, 0.65], true, true);
  // Low stone cheek walls flanking steps
  for (const sx of [-1, 1]) {
    addMesh(sharedGeos.box, masonryMat, [sx * 1.65, 0.58, 2.65], hut, [0.36, 0.68, 1.25], true, true);
    addMesh(sharedGeos.box, darkOakMat, [sx * 1.65, 0.94, 2.65], hut, [0.42, 0.08, 1.34], true, true);
  }

  // 2) Ground floor stone & timber hall
  addMesh(sharedGeos.box, masonryMat, [0, 1.75, 0], hut, [5.7, 2.25, 3.9], true, true);
  // Ground floor horizontal stone drip band
  addMesh(sharedGeos.box, darkOakMat, [0, 2.86, 0], hut, [6.05, 0.16, 4.2], true, true);

  // 3) Overhanging cantilevered upper story (Tudor plaster + dark oak framing!)
  addMesh(sharedGeos.box, plasterMat, [0, 4.1, 0], hut, [6.1, 2.38, 4.3], true, true);

  // Carved wooden corbels supporting the cantilevered jetty
  for (let i = -2; i <= 2; i++) {
    addMesh(sharedGeos.box, darkOakMat, [i * 1.35, 2.74, 2.02], hut, [0.18, 0.34, 0.36], true);
  }
  // Vertical Tudor corner & bay timber beams + horizontal cross-beams
  for (const bx of [-3.0, -1.5, 0, 1.5, 3.0]) {
    addMesh(sharedGeos.box, darkOakMat, [bx, 4.1, 2.16], hut, [0.16, 2.42, 0.1], true);
    addMesh(sharedGeos.box, darkOakMat, [bx, 4.1, -2.16], hut, [0.16, 2.42, 0.1], true);
  }
  addMesh(sharedGeos.box, darkOakMat, [0, 5.26, 2.16], hut, [6.22, 0.18, 0.14], true);
  addMesh(sharedGeos.box, darkOakMat, [0, 2.94, 2.16], hut, [6.22, 0.18, 0.14], true);
  // Diagonal Tudor timber braces on front wings
  for (const sx of [-1, 1]) {
    const brace = addMesh(sharedGeos.box, darkOakMat, [sx * 2.25, 4.1, 2.16], hut, [0.11, 2.45, 0.08]);
    brace.rotation.z = sx * 0.56;
  }

  // 4) Main sweeping pitched slate roof with overhanging eaves & front gable!
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-3.95, 0);
  roofShape.quadraticCurveTo(-2.1, 1.0, 0, 3.15);
  roofShape.quadraticCurveTo(2.1, 1.0, 3.95, 0);
  roofShape.lineTo(3.55, -0.18);
  roofShape.lineTo(0, 2.75);
  roofShape.lineTo(-3.55, -0.18);
  roofShape.closePath();

  const mainRoofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 5.1,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  mainRoofGeo.translate(0, 0, -2.55);
  mainRoofGeo.computeVertexNormals();
  const mainRoof = addMesh(mainRoofGeo, mainRoofSlateMat, [0, 5.18, 0], hut, undefined, true, true);
  mainRoof.castShadow = true;

  // Front triangular plaster gable wall tucked nicely inside the front roof peak
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-3.0, 0);
  gableShape.lineTo(0, 2.68);
  gableShape.lineTo(3.0, 0);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 4.3, bevelEnabled: false });
  gableGeo.translate(0, 0, -2.15);
  addMesh(gableGeo, plasterMat, [0, 5.2, 0], hut, undefined, true, true);

  // Ornamental carved wooden gable bargeboards & copper ridge cap with golden finial
  addMesh(sharedGeos.cyl, copperMat, [0, 8.32, 0], hut, [0.14, 5.3, 0.14], true).rotation.x = Math.PI / 2;
  for (const sz of [-2.45, 2.45]) {
    addMesh(sharedGeos.cyl, brassMat, [0, 8.56, sz], hut, [0.06, 0.52, 0.06]);
    addMesh(sharedGeos.sphere, brassMat, [0, 8.85, sz], hut, [0.11, 0.11, 0.11]);
  }
  // Vertical gable kingpost
  addMesh(sharedGeos.box, darkOakMat, [0, 6.45, 2.18], hut, [0.16, 2.4, 0.1]);

  // Glowing Leaded Stained-Glass Rose Window inside the front gable!
  const roseRing = addMesh(new THREE.TorusGeometry(0.76, 0.09, 12, 28), darkOakMat, [0, 6.38, 2.22], hut);
  roseRing.castShadow = true;
  const roseGlass = addMesh(
    new THREE.CircleGeometry(0.72, 28),
    new THREE.MeshStandardMaterial({
      map: textures.stainedGlass,
      emissiveMap: textures.stainedGlass,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.55,
      roughness: 0.12,
    }),
    [0, 6.38, 2.2],
    hut,
  );

  // Cute projecting roof dormer window seated cleanly on the right sloped roof
  const dormer = new THREE.Group();
  dormer.position.set(2.15, 6.72, 0.55);
  dormer.rotation.y = Math.PI / 2;
  hut.add(dormer);
  addMesh(sharedGeos.box, plasterMat, [0, 0, -0.35], dormer, [0.96, 0.92, 1.15], true);
  addMesh(sharedGeos.box, darkOakMat, [0, 0.46, -0.35], dormer, [1.06, 0.1, 1.25]);
  const dRoof = addMesh(new THREE.ConeGeometry(0.78, 0.76, 4), slateMat, [0, 0.86, -0.35], dormer, [1.05, 1.0, 1.18], true);
  dRoof.rotation.y = Math.PI / 4;
  addMesh(sharedGeos.box, makeEmissive(0xffca68, 1.65), [0, 0.02, 0.22], dormer, [0.56, 0.56, 0.06]);
  addMesh(sharedGeos.box, darkOakMat, [0, 0.02, 0.26], dormer, [0.6, 0.06, 0.04]);
  addMesh(sharedGeos.box, darkOakMat, [0, 0.02, 0.26], dormer, [0.06, 0.6, 0.04]);

  // 5) Circular Fairy-Tale Wizard Turret on the left wing!
  const turret = new THREE.Group();
  turret.position.set(-3.45, 0, -0.2);
  hut.add(turret);

  addMesh(new THREE.CylinderGeometry(1.48, 1.65, 3.3, 24), masonryMat, [0, 1.65, 0], turret, undefined, true, true);
  // Corbeled overhanging timber gallery
  addMesh(new THREE.CylinderGeometry(1.7, 1.48, 0.55, 24), darkOakMat, [0, 3.55, 0], turret, undefined, true, true);
  addMesh(new THREE.CylinderGeometry(1.62, 1.62, 2.35, 24), plasterMat, [0, 4.95, 0], turret, undefined, true, true);
  // Exposed timber bands around turret gallery
  for (const by of [3.9, 5.1, 6.08]) {
    addMesh(new THREE.TorusGeometry(1.64, 0.08, 8, 28), darkOakMat, [0, by, 0], turret).rotation.x = Math.PI / 2;
  }

  // Swooping fairy-tale witch-cap spire roof (LatheGeometry!)
  const spirePts = [
    new THREE.Vector2(0.0, 4.65),
    new THREE.Vector2(0.18, 3.7),
    new THREE.Vector2(0.55, 2.6),
    new THREE.Vector2(1.08, 1.55),
    new THREE.Vector2(1.75, 0.62),
    new THREE.Vector2(2.38, 0.0),
    new THREE.Vector2(2.05, -0.18),
  ];
  const spireGeo = new THREE.LatheGeometry(spirePts, 28);
  const spire = addMesh(spireGeo, slateMat, [0, 6.05, 0], turret, undefined, true, true);
  spire.castShadow = true;

  // Crescent Moon & Star finial atop wizard spire
  addMesh(sharedGeos.cyl, brassMat, [0, 11.0, 0], turret, [0.04, 1.05, 0.04]);
  addMesh(sharedGeos.sphere, brassMat, [0, 10.72, 0], turret, [0.16, 0.16, 0.16]);
  const crescent = addMesh(new THREE.TorusGeometry(0.26, 0.055, 10, 20, Math.PI * 1.45), brassMat, [0.04, 11.55, 0], turret);
  crescent.rotation.z = 0.85;
  addMesh(sharedGeos.oct, makeEmissive(0xffe99a, 1.8), [0.1, 11.55, 0], turret, [0.08, 0.08, 0.08]);

  // Glowing lancet arched windows spiraling around the wizard turret
  const turretWins: THREE.Mesh[] = [];
  for (const [ang, wy] of [
    [0.15, 2.1],
    [0.85, 4.95],
    [-0.25, 4.95],
  ] as [number, number][]) {
    const wg = new THREE.Group();
    const r = wy < 3.5 ? 1.54 : 1.63;
    wg.position.set(Math.sin(ang) * r, wy, Math.cos(ang) * r);
    wg.rotation.y = ang;
    turret.add(wg);
    addMesh(sharedGeos.box, darkOakMat, [0, 0, 0], wg, [0.58, 0.96, 0.12]);
    const wPane = addMesh(sharedGeos.box, makeEmissive(0xffcc6a, 1.8), [0, 0, 0.04], wg, [0.42, 0.8, 0.08]);
    addMesh(sharedGeos.box, darkOakMat, [0, 0.04, 0.09], wg, [0.46, 0.06, 0.04]);
    addMesh(sharedGeos.box, darkOakMat, [0, 0.0, 0.09], wg, [0.05, 0.82, 0.04]);
    turretWins.push(wPane);
  }

  // 6) Enchanted Glass Conservatory / Sunroom Wing (right side)
  const sunroom = new THREE.Group();
  sunroom.position.set(3.45, 0, 0.15);
  hut.add(sunroom);
  addMesh(new THREE.CylinderGeometry(1.42, 1.52, 0.92, 8), masonryMat, [0, 0.46, 0], sunroom, undefined, true, true);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xb6ffea,
    emissive: 0xffd07d,
    emissiveIntensity: 0.68,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.82,
  });
  addMesh(new THREE.CylinderGeometry(1.36, 1.36, 1.85, 8), glassMat, [0, 1.82, 0], sunroom, undefined, false, false);
  // Delicate iron mullions framing glass panes
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addMesh(sharedGeos.cyl, ironMat, [Math.cos(a) * 1.38, 1.82, Math.sin(a) * 1.38], sunroom, [0.045, 1.92, 0.045]);
  }
  addMesh(new THREE.TorusGeometry(1.38, 0.06, 8, 24), ironMat, [0, 2.75, 0], sunroom).rotation.x = Math.PI / 2;
  // Bell-curved copper conservatory dome
  const domePts = [
    new THREE.Vector2(0, 1.68),
    new THREE.Vector2(0.28, 1.35),
    new THREE.Vector2(0.76, 0.88),
    new THREE.Vector2(1.22, 0.42),
    new THREE.Vector2(1.62, 0),
  ];
  addMesh(new THREE.LatheGeometry(domePts, 16), copperMat, [0, 2.76, 0], sunroom, undefined, true, true);
  addMesh(sharedGeos.sphere, brassMat, [0, 4.52, 0], sunroom, [0.1, 0.14, 0.1]);
  const conservLight = new THREE.PointLight(0xffd286, 1.35, 8);
  conservLight.position.set(0.2, 1.8, 1.0);
  sunroom.add(conservLight);

  // 7) Tall Tapered Masonry Chimney + twin clay pots + soft billowing smoke
  addMesh(sharedGeos.box, masonryMat, [2.1, 6.2, -0.95], hut, [0.95, 5.2, 0.95], true, true);
  addMesh(sharedGeos.box, masonryMat, [2.1, 8.92, -0.95], hut, [1.18, 0.34, 1.18], true, true);
  const potMat = makeMat(0x9a4d3c, { roughness: 0.85 });
  for (const px of [-0.24, 0.24]) {
    addMesh(sharedGeos.cyl, potMat, [2.1 + px, 9.36, -0.95], hut, [0.16, 0.56, 0.16], true);
  }
  const smokePuffs: { sprite: THREE.Sprite; phase: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glow,
        color: 0xe6e0f8,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      }),
    );
    sp.position.set(2.1, 9.7, -0.95);
    sp.scale.setScalar(0.8);
    hut.add(sp);
    smokePuffs.push({ sprite: sp, phase: i / 10 });
  }

  // 8) Grand Arched Porch, Heavy Oak Round-Top Door & Glowing Planter Boxes
  const porchGroup = new THREE.Group();
  porchGroup.position.set(0, 0.52, 2.02);
  hut.add(porchGroup);

  // Heavy oak door + stone arch voussoir
  addMesh(sharedGeos.box, oakMat, [0, 1.0, -0.02], porchGroup, [1.28, 1.98, 0.16]);
  addMesh(new THREE.CylinderGeometry(0.64, 0.64, 0.16, 20), oakMat, [0, 1.98, -0.02], porchGroup).rotation.x = Math.PI / 2;
  addMesh(new THREE.TorusGeometry(0.69, 0.12, 10, 22, Math.PI), masonryMat, [0, 1.98, 0.04], porchGroup);
  // Wrought-iron hinges & brass ring knocker
  for (const hy of [0.65, 1.48]) {
    addMesh(sharedGeos.box, ironMat, [-0.36, hy, 0.08], porchGroup, [0.56, 0.08, 0.04]);
  }
  addMesh(new THREE.TorusGeometry(0.085, 0.018, 8, 16), brassMat, [0.22, 1.18, 0.1], porchGroup);
  addMesh(sharedGeos.sphere, brassMat, [0.42, 1.05, 0.1], porchGroup, [0.07, 0.07, 0.07]);

  // Sculpted porch columns & overhanging slate hood roof
  for (const sx of [-1, 1]) {
    addMesh(sharedGeos.cyl, darkOakMat, [sx * 1.12, 1.15, 0.95], porchGroup, [0.11, 2.3, 0.11], true);
    addMesh(sharedGeos.box, masonryMat, [sx * 1.12, 0.22, 0.95], porchGroup, [0.34, 0.44, 0.34], true);
  }
  const hood = addMesh(new THREE.ConeGeometry(1.75, 0.95, 4), slateMat, [0, 2.68, 0.62], porchGroup, [1.2, 1.0, 0.72], true);
  hood.rotation.y = Math.PI / 4;

  // Swaying brass porch lantern
  const porchLantern = new THREE.Group();
  porchLantern.position.set(0, 2.15, 1.02);
  porchGroup.add(porchLantern);
  addMesh(sharedGeos.cyl, ironMat, [0, -0.05, 0], porchLantern, [0.02, 0.18, 0.02]);
  addMesh(sharedGeos.sphere, makeEmissive(0xffca6b, 2.2), [0, -0.22, 0], porchLantern, [0.14, 0.18, 0.14]);
  const warmPorchLight = new THREE.PointLight(0xffb85e, 3.1, 18);
  warmPorchLight.position.set(0, -0.25, 0.65);
  porchLantern.add(warmPorchLight);

  // 9) Recessed Warm Mullioned Windows + Shutters + Blooming Window Boxes
  const wins: THREE.Mesh[] = [...turretWins, roseGlass];
  const windowDefs: [number, number, number, number][] = [
    [-1.78, 1.72, 1.98, 0.95],
    [1.78, 1.72, 1.98, 0.95],
    [-1.55, 4.18, 2.16, 0.9],
    [0.0, 4.18, 2.16, 1.05],
    [1.55, 4.18, 2.16, 0.9],
  ];
  for (const [wx, wy, wz, sc] of windowDefs) {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    hut.add(wg);
    addMesh(sharedGeos.box, darkOakMat, [0, 0, 0], wg, [1.02 * sc, 1.06 * sc, 0.12]);
    const pane = addMesh(sharedGeos.box, makeEmissive(0xffca6c, 1.7), [0, 0, 0.04], wg, [0.84 * sc, 0.88 * sc, 0.08]);
    addMesh(sharedGeos.box, darkOakMat, [0, 0, 0.09], wg, [0.88 * sc, 0.06, 0.04]);
    addMesh(sharedGeos.box, darkOakMat, [0, 0, 0.09], wg, [0.06, 0.92 * sc, 0.04]);
    // Hinged timber shutters
    for (const s of [-1, 1]) {
      const sh = addMesh(sharedGeos.box, makeMat(0x4b2f45, { roughness: 0.78 }), [s * 0.62 * sc, 0, 0.08], wg, [0.24 * sc, 1.02 * sc, 0.05]);
      sh.rotation.y = -s * 0.2;
    }
    // Stone sill + blooming flower box
    addMesh(sharedGeos.box, masonryMat, [0, -0.58 * sc, 0.12], wg, [1.14 * sc, 0.12, 0.28]);
    addMesh(sharedGeos.box, oakMat, [0, -0.46 * sc, 0.2], wg, [0.9 * sc, 0.16, 0.22]);
    for (let f = -2; f <= 2; f++) {
      addMesh(
        sharedGeos.sphere,
        makeEmissive(f % 2 === 0 ? 0xff9ed6 : 0xb29cff, 0.65),
        [f * 0.16 * sc, -0.34 * sc, 0.22],
        wg,
        [0.09, 0.08, 0.09],
      );
    }
    wins.push(pane);
  }

  // Warm fairy string lights draped gracefully under the porch eaves
  const fairyLights: THREE.Mesh[] = [];
  for (let i = 0; i < 20; i++) {
    const frac = i / 19;
    const bulb = addMesh(
      sharedGeos.sphere,
      makeEmissive(i % 2 === 0 ? 0xffb3e4 : 0xffe49c, 1.65),
      [-3.15 + frac * 6.3, 3.05 - Math.sin(frac * Math.PI) * 0.28, 2.38],
      hut,
      [0.068, 0.068, 0.068],
    );
    fairyLights.push(bulb);
  }

  // 10) Shepherd's-crook iron garden lamp posts along the walkway
  const lanternHeads: THREE.Group[] = [
    porchLantern,
    addGardenLamp(scene, -2.15, -1.9, 2.35),
    addGardenLamp(scene, 2.15, -1.9, 2.35),
    addGardenLamp(scene, -5.0, -3.5, 2.2),
    addGardenLamp(scene, 5.2, -3.1, 2.2),
  ];

  // Low charming wooden garden fence segments flanking the manor yard
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const fx = side * (3.8 + i * 1.45);
      const fz = -2.2 - i * 0.22;
      addMesh(sharedGeos.cyl, darkOakMat, [fx, 0.42, fz], scene, [0.075, 0.88, 0.075], true);
      if (i < 3) {
        addMesh(sharedGeos.box, oakMat, [fx + side * 0.72, 0.56, fz - 0.11], scene, [1.46, 0.07, 0.05]);
        addMesh(sharedGeos.box, oakMat, [fx + side * 0.72, 0.28, fz - 0.11], scene, [1.46, 0.07, 0.05]);
      }
    }
  }

  // Gnarled ancient magical trees framing the manor
  const treeL = addGnarledMagicalTree(scene, textures, -10.8, -5.0, 1, 0xff9ee6, 0x26214e);
  const treeR = addGnarledMagicalTree(scene, textures, 10.6, -4.6, -1, 0x7ee8ff, 0x1c3a4c);
  const allBlossoms = [...treeL.blossoms, ...treeR.blossoms];
  const allPendants = [...treeL.pendants, ...treeR.pendants];

  // Distant rolling night hills + swaying pine forest silhouette
  for (const [hx, hz, hr, col] of [
    [-16, -24, 18, 0x151e3f],
    [16, -26, 20, 0x181c44],
    [0, -34, 26, 0x121738],
  ] as [number, number, number, number][]) {
    addMesh(sharedGeos.sphere, makeMat(col, { roughness: 0.95 }), [hx, -hr * 0.72, hz], scene, [hr, hr * 0.82, hr * 0.68]);
  }
  const swayPines: { group: THREE.Group; phase: number }[] = [];
  for (let i = 0; i < 48; i++) {
    const x = RAND(-44, 44);
    const z = RAND(-46, -15);
    const pine = addPine(scene, x, z, RAND(7, 14), [0x1c224f, 0x182546, 0x1b1a42][i % 3]);
    swayPines.push({ group: pine, phase: RAND(0, TAU) });
  }

  // Glowing fairy toadstool rings near the trees and pond
  for (const [mx, mz] of [
    [-4.3, -1.6],
    [-5.0, -0.8],
    [4.4, -1.2],
    [5.2, -0.4],
    [-8.2, -2.5],
    [7.8, 0.2],
  ]) {
    addMesh(sharedGeos.cyl, makeMat(0xefe8dc), [mx, 0.22, mz], scene, [0.065, 0.44, 0.065]);
    addMesh(sharedGeos.sphere, makeEmissive(0x76ffdf, 1.05), [mx, 0.44, mz], scene, [0.3, 0.16, 0.3]);
    const ml = new THREE.PointLight(0x76ffdf, 0.42, 4.2);
    ml.position.set(mx, 0.72, mz);
    scene.add(ml);
  }

  // Animated rippling moonlit pond on the left + charming arched wooden bridge
  const pondMat = new THREE.MeshPhysicalMaterial({
    color: 0x205a88,
    emissive: 0x12305c,
    emissiveIntensity: 0.48,
    roughness: 0.06,
    metalness: 0.5,
    clearcoat: 1.0,
    bumpMap: textures.waterRipple,
    bumpScale: 0.06,
  });
  const pond = addMesh(new THREE.CircleGeometry(3.1, 40), pondMat, [-11.6, 0.04, 0.0], scene, undefined, false, true);
  pond.rotation.x = -Math.PI / 2;
  // Stone pond rim boulders
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    addMesh(
      sharedGeos.ico,
      masonryMat,
      [-11.6 + Math.cos(a) * 3.05, 0.16, 0.0 + Math.sin(a) * 3.05],
      scene,
      [RAND(0.26, 0.5), RAND(0.18, 0.3), RAND(0.26, 0.5)],
      false,
      true,
    );
  }

  // Photorealistic cratered full moon + gentle halo
  const moon = addMesh(
    sharedGeos.sphere,
    new THREE.MeshBasicMaterial({ map: textures.moonSurface, fog: false }),
    [15, 18.5, -40],
    scene,
    [4.4, 4.4, 4.4],
  );
  const moonHalo = textures.createHalo(0xc2bdff, 30, 0.8);
  moonHalo.position.copy(moon.position);
  scene.add(moonHalo);

  const stars = addStarfield(scene, textures, 420);
  const updateAurora = addAurora(scene, textures, [0, 19, -56], 0x7affc6, 0xb07aff);

  // 4 Interactive glowing stone Sanctuary Pads for the living 3D pets!
  const portals: PortalEntry[] = [];
  const portalHits: THREE.Mesh[] = [];

  HOME_PET_SPOTS.forEach((spot, index) => {
    const meta = PETS[spot.id];
    const g = new THREE.Group();
    g.position.set(spot.x, 0.06, spot.z);
    scene.add(g);

    // Carved circular sanctuary medallion stone
    addMesh(
      sharedGeos.cyl,
      new THREE.MeshStandardMaterial({
        map: textures.stone,
        bumpMap: textures.stoneBump,
        bumpScale: 0.05,
        roughness: 0.82,
      }),
      [0, 0, 0],
      g,
      [1.42, 0.11, 1.42],
      false,
      true,
    );

    // Glowing biome rune ring embedded around the stone
    const ring = addMesh(
      new THREE.TorusGeometry(1.46, 0.052, 12, 44),
      makeEmissive(meta.color, 1.65),
      [0, 0.06, 0],
      g,
    );
    ring.rotation.x = Math.PI / 2;

    const outerRing = addMesh(
      new THREE.TorusGeometry(1.64, 0.025, 10, 44),
      makeEmissive(meta.color, 1.0),
      [0, 0.12, 0],
      g,
    );
    outerRing.rotation.x = Math.PI / 2;

    // Soft additive aura glow pool
    const disc = addMesh(
      new THREE.CircleGeometry(1.42, 32),
      new THREE.MeshBasicMaterial({
        color: meta.color,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      [0, 0.075, 0],
      g,
    );
    disc.rotation.x = -Math.PI / 2;

    // Tall invisible raycast cylinder covering both the pad AND the living 3D pet standing on it
    const hit = addMesh(
      new THREE.CylinderGeometry(1.5, 1.5, 2.8, 16),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      [0, 1.35, 0],
      g,
    );
    hit.userData.petId = spot.id;
    portalHits.push(hit);

    // Floating crisp nameplate neatly positioned at the front edge of the sanctuary pad
    const lbl = textures.createLabel(meta.name, 0.88);
    lbl.position.set(0, 0.56, 1.82);
    g.add(lbl);

    const halo = textures.createHalo(meta.color, 4.4, 0.38);
    halo.position.set(0, 0.8, 0);
    g.add(halo);

    const pl = new THREE.PointLight(meta.color, 1.15, 7.5);
    pl.position.set(0, 1.2, 0);
    g.add(pl);

    portals.push({ id: spot.id, group: g, ring, outerRing, disc, halo, index, scale: 1, baseY: 0.06 });
  });

  const upFireflies1 = addParticles(scene, textures, 120, 16, 6.5, 11, 0xfff3a0, 0.44, 'fly');
  const upFireflies2 = addParticles(scene, textures, 52, 16, 3.8, 12, 0xffb8ff, 0.3, 'fly', 0.65);

  return {
    id: 'home',
    scene,
    camPos: new THREE.Vector3(0, 4.85, 14.8),
    camLook: new THREE.Vector3(0, 2.75, -1.6),
    portalHits,
    hutGroup: hut,
    portals,
    update: (t, dt, hoveredPortal) => {
      textures.waterRipple.offset.x += dt * 0.04;
      textures.waterRipple.offset.y += dt * 0.025;
      warmPorchLight.intensity = 2.85 + Math.sin(t * 7.2) * 0.28 + Math.sin(t * 2.1) * 0.2;
      wins.forEach((w, i) => {
        (w.material as THREE.MeshStandardMaterial).emissiveIntensity =
          1.5 + Math.sin(t * 5.2 + i * 1.4) * 0.18;
      });
      fairyLights.forEach((o, i) => {
        (o.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.25 + Math.sin(t * 3.2 + i * 0.8) * 0.65;
      });
      lanternHeads.forEach((lh, i) => {
        lh.rotation.z = Math.sin(t * 1.35 + i * 1.8) * 0.065;
      });
      smokePuffs.forEach(({ sprite, phase }) => {
        const p = (t * 0.16 + phase) % 1;
        sprite.position.y = 9.75 + p * 4.2;
        sprite.position.x = 2.1 + Math.sin(t * 0.8 + phase * 6) * 0.65 * p + p * 0.45;
        const sc = 0.65 + p * 1.9;
        sprite.scale.set(sc, sc * 0.82, 1);
        (sprite.material as THREE.SpriteMaterial).opacity = Math.sin(p * Math.PI) * 0.28;
      });
      allBlossoms.forEach(({ mesh, base }, i) => {
        mesh.position.x = base.x + Math.sin(t * 0.65 + i) * 0.14;
        mesh.position.y = base.y + Math.cos(t * 0.55 + i) * 0.1;
        (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.55 + Math.sin(t * 1.4 + i) * 0.18;
      });
      allPendants.forEach((p, i) => {
        p.rotation.z = Math.sin(t * 1.2 + i * 1.1) * 0.09;
      });
      swayPines.forEach((sp, i) => {
        if (i % 2 === 0) sp.group.rotation.z = Math.sin(t * 0.9 + sp.phase) * 0.018;
      });
      portals.forEach((p) => {
        p.ring.rotation.z += dt * 0.42;
        p.outerRing.rotation.z -= dt * 0.68;
        p.outerRing.position.y = 0.14 + Math.sin(t * 1.8 + p.index) * 0.05;
        const targetHover = hoveredPortal === p.id;
        const targetScale = targetHover ? 1.1 : 1.0;
        p.scale += (targetScale - p.scale) * Math.min(1, dt * 10);
        p.group.scale.setScalar(p.scale);
        (p.disc.material as THREE.MeshBasicMaterial).opacity = targetHover ? 0.45 : 0.22 + Math.sin(t * 2 + p.index) * 0.05;
        (p.halo.material as THREE.SpriteMaterial).opacity = targetHover ? 0.68 : 0.34;
      });
      upGrass(t);
      updateAurora(t);
      stars.rotation.y = t * 0.0025;
      (moonHalo.material as THREE.SpriteMaterial).opacity = 0.76 + Math.sin(t) * 0.08;
      upFireflies1(t, dt);
      upFireflies2(t, dt);
    },
  };
}

/* ==================== BOBA: BAMBOO SANCTUARY ==================== */
function buildBoba(
  textures: TextureLibrary,
  envMap: THREE.Texture | null,
  enableShadows: boolean,
): WorldBundle {
  const scene = createBaseScene(0xcbe8bc, 0.032, 0xfffce4, 0x3b6c3a, 1.08, envMap);
  addStudioLights(scene, 0xfff1be, 1.75, [-6, 14, 7], 0xbef5d0, 0.65, enableShadows, 13);

  const groundTex = textures.createGroundTexture('#5d984e', '#467a3c', '#74b062');
  addGround(scene, groundTex, textures.createGroundBump(), 65, 0.94);

  const upGrass = addSwayingGrass(scene, 0x4ca64a, 28, 6, 4.5, 13);

  for (let i = 0; i < 14; i++) {
    addMesh(
      sharedGeos.sphere,
      makeMat(0x417e3c, { roughness: 0.95 }),
      [RAND(-12, 12), 0.01, RAND(-8, 4)],
      scene,
      [RAND(1, 2.8), 0.04, RAND(1, 2.4)],
    );
  }

  // Gently swaying bamboo grove group
  const bambooGroup = new THREE.Group();
  scene.add(bambooGroup);
  const count = 84;
  const stalks = new THREE.InstancedMesh(
    sharedGeos.cyl,
    new THREE.MeshStandardMaterial({ map: textures.bamboo, roughness: 0.62 }),
    count,
  );
  const leaves = new THREE.InstancedMesh(
    sharedGeos.ico,
    makeMat(0x4f9a44, { roughness: 0.78 }),
    count * 5,
  );
  const dummy = new THREE.Object3D();
  const stalkColor = new THREE.Color();
  const leafColor = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const x = RAND(-19, 19);
    const z = RAND(-17, -3.4);
    dummy.position.set(x, 8, z);
    dummy.rotation.set(0, 0, RAND(-0.04, 0.04));
    const th = RAND(0.88, 1.16);
    dummy.scale.set(0.15 * th, 16, 0.15 * th);
    dummy.updateMatrix();
    stalks.setMatrixAt(i, dummy.matrix);
    stalkColor.setHSL(0.28 + RAND(-0.02, 0.02), 0.35, 0.62 + RAND(-0.08, 0.08));
    stalks.setColorAt(i, stalkColor);

    for (let j = 0; j < 5; j++) {
      dummy.position.set(x + RAND(-0.9, 0.9), RAND(7.5, 15.5), z + RAND(-0.9, 0.9));
      dummy.rotation.set(RAND(-0.4, 0.4), RAND(0, TAU), RAND(-0.5, 0.5));
      dummy.scale.set(1.05, 0.075, 0.3);
      dummy.updateMatrix();
      leaves.setMatrixAt(i * 5 + j, dummy.matrix);
      leafColor.setHSL(0.3 + RAND(-0.04, 0.04), 0.42, 0.36 + RAND(-0.06, 0.09));
      leaves.setColorAt(i * 5 + j, leafColor);
    }
  }
  stalks.computeBoundingSphere();
  leaves.computeBoundingSphere();
  bambooGroup.add(stalks, leaves);

  // Rippling koi & lotus pond
  const pondMat = new THREE.MeshPhysicalMaterial({
    color: 0x46a2c4,
    roughness: 0.06,
    metalness: 0.25,
    clearcoat: 1.0,
    bumpMap: textures.waterRipple,
    bumpScale: 0.055,
  });
  addMesh(new THREE.CylinderGeometry(3, 3, 0.1, 36), pondMat, [6.6, 0.05, -1.6], scene);

  const lotuses: { g: THREE.Group; phase: number }[] = [];
  for (const [lx, lz] of [
    [5.1, -1.0],
    [7.5, -2.0],
    [6.8, -0.3],
  ]) {
    const lg = new THREE.Group();
    lg.position.set(lx, 0.12, lz);
    scene.add(lg);
    addMesh(sharedGeos.cyl, makeMat(0x4a9a45, { roughness: 0.65 }), [0, 0, 0], lg, [0.52, 0.03, 0.52]);
    addMesh(sharedGeos.sphere, makeMat(0xffc2e0, { roughness: 0.48 }), [0.1, 0.08, 0], lg, [0.13, 0.11, 0.13]);
    lotuses.push({ g: lg, phase: RAND(0, TAU) });
  }

  for (let i = 0; i < 9; i++) {
    const x = RAND(-14, 14);
    const z = RAND(-9, -1);
    if (Math.abs(x) < 3.2 && z > -3) continue;
    addMesh(
      sharedGeos.ico,
      new THREE.MeshStandardMaterial({ map: textures.stone, bumpMap: textures.stoneBump, bumpScale: 0.07, roughness: 0.9 }),
      [x, 0.3, z],
      scene,
      [RAND(0.5, 1.1), RAND(0.4, 0.7), RAND(0.5, 1.1)],
      true,
    );
    addMesh(sharedGeos.sphere, makeMat(0x4d983e, { roughness: 0.92 }), [x, 0.56, z], scene, [0.5, 0.12, 0.5]);
  }
  addMesh(
    sharedGeos.box,
    new THREE.MeshStandardMaterial({ map: textures.wood, bumpMap: textures.woodBump, bumpScale: 0.05, roughness: 0.8 }),
    [-6.6, 0.12, -1.2],
    scene,
    [4.0, 0.24, 2.4],
    true,
    true,
  );

  // Sunbeams
  const rays: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const r = addMesh(
      new THREE.PlaneGeometry(2.3, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfff2b0,
        transparent: true,
        opacity: 0.1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      [-10 + i * 5, 9, -4 - i],
      scene,
    );
    r.rotation.z = 0.35;
    rays.push(r);
  }

  const p1 = addParticles(scene, textures, 64, 12, 5, 9, 0xfff3a0, 0.4, 'fly');
  const p2 = addParticles(scene, textures, 48, 14, 14, 10, 0xd9a441, 0.28, 'fall', 0.7, false);
  const p3 = addParticles(scene, textures, 80, 12, 8, 9, 0xfffbd0, 0.16, 'fly', 0.4);

  return {
    id: 'boba',
    scene,
    camPos: new THREE.Vector3(0, 3.3, 9.6),
    camLook: new THREE.Vector3(0, 1.35, 0),
    portalHits: [],
    update: (t, dt) => {
      textures.waterRipple.offset.x += dt * 0.035;
      bambooGroup.rotation.z = Math.sin(t * 0.65) * 0.012;
      lotuses.forEach((l) => {
        l.g.position.y = 0.12 + Math.sin(t * 1.6 + l.phase) * 0.025;
      });
      rays.forEach((r, i) => {
        (r.material as THREE.MeshBasicMaterial).opacity = 0.07 + 0.05 * Math.sin(t * 0.8 + i);
      });
      upGrass(t);
      p1(t, dt);
      p2(t, dt);
      p3(t, dt);
    },
  };
}

/* ==================== TAETAE: TROPICAL JUNGLE ==================== */
function buildTaeTae(
  textures: TextureLibrary,
  envMap: THREE.Texture | null,
  enableShadows: boolean,
): WorldBundle {
  const scene = createBaseScene(0x0f5b35, 0.036, 0xbef5c0, 0x0b2c1a, 0.96, envMap);
  addStudioLights(scene, 0xffefad, 1.55, [4, 14, 5], 0x8ef0ff, 0.62, enableShadows, 13);

  const groundTex = textures.createGroundTexture('#2e7838', '#1e5826', '#429248');
  addGround(scene, groundTex, textures.createGroundBump(), 65, 0.92);

  const upGrass = addSwayingGrass(scene, 0x2d8d3f, 26, 6, 4.5, 13);

  const trunkMat = makeMat(0x4a3320, { bumpMap: textures.woodBump, bumpScale: 0.06, roughness: 0.92 });
  const vines: { mesh: THREE.Mesh; phase: number }[] = [];
  for (let i = 0; i < 16; i++) {
    const x = RAND(-18, 18);
    const z = RAND(-18, -4);
    if (Math.abs(x - 8) < 4.5 && z < -4) continue;
    addMesh(sharedGeos.cyl, trunkMat, [x, 7, z], scene, [RAND(0.5, 0.9), 14, RAND(0.5, 0.9)], true);
    for (let j = 0; j < 4; j++) {
      addMesh(sharedGeos.ico, makeMat(0x1f7a3a, { roughness: 0.86 }), [x + RAND(-2, 2), RAND(12.5, 15), z + RAND(-2, 2)], scene, [RAND(1.8, 3), 1.2, RAND(1.8, 3)]);
    }
    for (let j = 0; j < 3; j++) {
      const v = addMesh(sharedGeos.cyl, makeMat(0x3f9a45), [x + RAND(-0.6, 0.6), RAND(5, 9), z + 0.7], scene, [0.04, RAND(4, 7), 0.04]);
      vines.push({ mesh: v, phase: RAND(0, TAU) });
    }
  }

  // Rocky cliff & animated waterfall + shimmering pool
  const stoneMat = new THREE.MeshStandardMaterial({ map: textures.stone, bumpMap: textures.stoneBump, bumpScale: 0.08, color: 0x767c82, roughness: 0.92 });
  addMesh(sharedGeos.box, stoneMat, [8, 4.5, -8.5], scene, [8, 9, 2.6], true);
  addMesh(sharedGeos.box, stoneMat, [4.2, 2.5, -7.5], scene, [2.2, 5, 2.0], true);
  addMesh(sharedGeos.box, stoneMat, [11.8, 3.0, -7.5], scene, [2.2, 6, 2.0], true);

  addMesh(
    new THREE.PlaneGeometry(2.5, 8.6),
    new THREE.MeshBasicMaterial({ map: textures.waterfall, transparent: true, opacity: 0.92 }),
    [8, 4.5, -7.08],
    scene,
  );
  addMesh(
    new THREE.CylinderGeometry(3.6, 3.6, 0.1, 36),
    new THREE.MeshPhysicalMaterial({
      color: 0x3ec8e0,
      roughness: 0.06,
      metalness: 0.25,
      clearcoat: 1.0,
      bumpMap: textures.waterRipple,
      bumpScale: 0.07,
      emissive: 0x0a4a5a,
      emissiveIntensity: 0.45,
    }),
    [8, 0.05, -5],
    scene,
  );
  const poolLight = new THREE.PointLight(0x7fe8ff, 1.5, 15);
  poolLight.position.set(8, 2, -4);
  scene.add(poolLight);

  for (let i = 0; i < 5; i++) {
    const mist = textures.createHalo(0xe8fbff, 3.8, 0.45);
    mist.position.set(8 + RAND(-1.5, 1.5), 0.8, -6.2);
    scene.add(mist);
  }

  for (const [fx, fz] of [
    [-6, -2],
    [-9, -5],
    [5, -1],
    [-3, -6],
    [10, 0],
    [12, -3],
  ]) {
    for (let a = 0; a < 5; a++) {
      addMesh(sharedGeos.sphere, makeEmissive(0xff4f6e, 0.42), [fx + Math.cos(a * 1.26) * 0.22, 0.5, fz + Math.sin(a * 1.26) * 0.22], scene, [0.18, 0.1, 0.18]);
    }
    addMesh(sharedGeos.sphere, makeEmissive(0xffe27a, 0.65), [fx, 0.55, fz], scene, [0.1, 0.1, 0.1]);
  }

  const rain = addParticles(scene, textures, 380, 14, 14, 10, 0xbfe6ff, 0.1, 'rain', 1, false);
  const flies = addParticles(scene, textures, 56, 14, 5, 9, 0xfff3a0, 0.4, 'fly');
  const mistPts = addParticles(scene, textures, 38, 10, 4, 8, 0xffffff, 0.5, 'fly', 0.3);

  return {
    id: 'taetae',
    scene,
    camPos: new THREE.Vector3(0, 3.3, 9.6),
    camLook: new THREE.Vector3(0, 1.35, 0),
    portalHits: [],
    update: (t, dt) => {
      textures.waterfall.offset.y -= dt * 1.7;
      textures.waterRipple.offset.y -= dt * 0.08;
      poolLight.intensity = 1.2 + Math.sin(t * 3) * 0.25;
      vines.forEach((v) => {
        v.mesh.rotation.z = Math.sin(t * 1.1 + v.phase) * 0.06;
      });
      upGrass(t);
      rain(t, dt);
      flies(t, dt);
      mistPts(t, dt);
    },
  };
}

/* ==================== LUNA: MOONLIGHT KINGDOM ==================== */
function buildLuna(
  textures: TextureLibrary,
  envMap: THREE.Texture | null,
  enableShadows: boolean,
): WorldBundle {
  // Deep velvety indigo sky dome so Luna's luminous silver-white fur stands out dramatically
  const scene = createBaseScene(0x0b102c, 0.017, 0x8ea8f2, 0x111a34, 0.94, envMap);
  scene.add(createTwilightSkyDome());

  addStudioLights(scene, 0xdce6ff, 1.5, [-8, 15, 4], 0x9cf0ff, 0.82, enableShadows, 14);
  // Subtle warm-lavender front rim fill to sculpt Luna's bright white coat contours
  const lunaFill = new THREE.DirectionalLight(0xcab8ff, 0.45);
  lunaFill.position.set(8, 6, 12);
  scene.add(lunaFill);

  // Dark midnight slate-blue basalt & moss floor (HUGE contrast against a white wolf!)
  const groundTex = textures.createGroundTexture('#1b2640', '#10182d', '#28385c');
  addGround(scene, groundTex, textures.createGroundBump(), 68, 0.88);

  // Swaying deep twilight-blue heather grass clusters framing the clearing
  const upGrass = addSwayingGrass(scene, 0x263f66, 26, 6, 4.8, 14);

  // Carved dark slate sanctuary flagstones right beneath Luna
  const darkStoneMat = new THREE.MeshStandardMaterial({
    map: textures.masonry,
    bumpMap: textures.masonryBump,
    bumpScale: 0.06,
    color: 0x3b4868,
    roughness: 0.8,
  });
  addMesh(sharedGeos.cyl, darkStoneMat, [0, 0.03, 0.5], scene, [3.3, 0.06, 2.7], false, true);
  // Subtle glowing moon-silver rim ring on the dark stone floor
  const moonRing = addMesh(
    new THREE.TorusGeometry(3.38, 0.035, 10, 56),
    makeEmissive(0x7caeff, 0.72),
    [0, 0.065, 0.5],
    scene,
  );
  moonRing.rotation.x = Math.PI / 2;

  // Low dark rocky moonstone outcrops around the back perimeter
  for (let i = 0; i < 12; i++) {
    addMesh(
      sharedGeos.ico,
      darkStoneMat,
      [RAND(-16, 16), 0.05, RAND(-15, -4)],
      scene,
      [RAND(1.6, 3.2), RAND(0.45, 0.95), RAND(1.4, 2.8)],
      true,
      true,
    );
  }

  // Deep navy-indigo pines (no blinding white snow caps behind Luna)
  const pines: { group: THREE.Group; phase: number }[] = [];
  for (let i = 0; i < 38; i++) {
    const x = RAND(-24, 24);
    const z = RAND(-26, -6);
    if (Math.abs(x) < 4.5 && z > -8) continue;
    pines.push({
      group: addPine(scene, x, z, RAND(6, 12.5), [0x14223e, 0x101c34, 0x191d3e][i % 3], false),
      phase: RAND(0, TAU),
    });
  }

  // Textured cratered full moon + luminous halo high to the left
  const moon = addMesh(
    sharedGeos.sphere,
    new THREE.MeshBasicMaterial({ map: textures.moonSurface, fog: false }),
    [-11, 13.5, -32],
    scene,
    [4.4, 4.4, 4.4],
  );
  const moonHalo = textures.createHalo(0x9fb8ff, 30, 0.72);
  moonHalo.position.copy(moon.position);
  scene.add(moonHalo);

  addStarfield(scene, textures, 400);
  const updateAurora = addAurora(scene, textures, [0, 20, -50], 0x5effcb, 0x9b6eff);

  // Dark obsidian reflective mirror pool
  addMesh(
    new THREE.CylinderGeometry(3.9, 3.9, 0.1, 40),
    new THREE.MeshPhysicalMaterial({
      color: 0x0f2547,
      roughness: 0.04,
      metalness: 0.72,
      clearcoat: 1.0,
      bumpMap: textures.waterRipple,
      bumpScale: 0.045,
      emissive: 0x0e2046,
      emissiveIntensity: 0.42,
    }),
    [-7.2, 0.05, -2.0],
    scene,
  );

  // Deep sapphire-violet glowing crystal spires flanking the clearing
  const crystals: THREE.Mesh[] = [];
  for (const [cx, cz, ch] of [
    [7.2, -1.6, 2.7],
    [8.4, -0.4, 1.7],
    [6.4, 0.1, 1.3],
    [9.2, -2.2, 3.3],
    [8.0, -3.0, 2.1],
  ]) {
    crystals.push(
      addMesh(sharedGeos.oct, makeEmissive(0x6c8cff, 1.05), [cx, ch * 0.5, cz], scene, [0.5, ch * 0.6, 0.5], true),
    );
  }
  const crystalLight = new THREE.PointLight(0x7298ff, 1.85, 14);
  crystalLight.position.set(7.5, 1.8, -1.0);
  scene.add(crystalLight);

  // Sparse delicate pale-blue frost motes & violet fireflies (never clutters Luna's bright silhouette)
  const frostDust = addParticles(scene, textures, 120, 14, 11, 11, 0xb8d4ff, 0.13, 'fall', 0.65, false);
  const sparkles = addParticles(scene, textures, 54, 12, 5, 9, 0x9fc2ff, 0.32, 'fly');

  return {
    id: 'luna',
    scene,
    camPos: new THREE.Vector3(0, 3.3, 9.6),
    camLook: new THREE.Vector3(0, 1.35, 0),
    portalHits: [],
    update: (t, dt) => {
      textures.waterRipple.offset.x += dt * 0.025;
      updateAurora(t);
      crystals.forEach((c, i) => {
        (c.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.85 + 0.3 * Math.sin(t * 2 + i);
      });
      pines.forEach((p, i) => {
        if (i % 2 === 0) p.group.rotation.z = Math.sin(t * 0.8 + p.phase) * 0.014;
      });
      crystalLight.intensity = 1.55 + Math.sin(t * 2) * 0.3;
      (moonHalo.material as THREE.SpriteMaterial).opacity = 0.66 + Math.sin(t * 0.9) * 0.1;
      upGrass(t);
      frostDust(t, dt);
      sparkles(t, dt);
    },
  };
}

/* ==================== SUGAR: BLOSSOM MEADOW ==================== */
function buildSugar(
  textures: TextureLibrary,
  envMap: THREE.Texture | null,
  enableShadows: boolean,
): WorldBundle {
  // Cool serene blue-periwinkle backdrop so Sugar's warm orange tabby fur pops vividly!
  const scene = createBaseScene(0x4b74a8, 0.016, 0xd8ecff, 0x2d5e58, 1.05, envMap);

  // Smooth cool morning sky dome (deep cerulean zenith → crisp misty periwinkle horizon)
  const sugarSkyGeo = new THREE.SphereGeometry(140, 32, 20);
  const sugarSkyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x274d84) },
      midColor: { value: new THREE.Color(0x5282ba) },
      horizonColor: { value: new THREE.Color(0x9bc4e8) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.24, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(sugarSkyGeo, sugarSkyMat));

  // Crisp daylight key + cool sky rim light + warm fur-accent front bounce
  addStudioLights(scene, 0xf2f8ff, 1.65, [-10, 13, 6], 0xb8dcff, 0.72, enableShadows, 13);

  // Cool emerald-teal botanical meadow floor (complementary contrast to bright orange fur!)
  const groundTex = textures.createGroundTexture('#2e6f68', '#205652', '#428a80');
  addGround(scene, groundTex, textures.createGroundBump(), 65, 0.92);

  const upGrass = addSwayingGrass(scene, 0x2d8072, 28, 6, 4.6, 13);

  // Soft mossy garden patio stone right beneath Sugar to ground her paws cleanly
  addMesh(
    sharedGeos.cyl,
    new THREE.MeshStandardMaterial({
      map: textures.stone,
      bumpMap: textures.stoneBump,
      bumpScale: 0.05,
      color: 0x7b98a6,
      roughness: 0.82,
    }),
    [0, 0.03, 0.6],
    scene,
    [2.8, 0.06, 2.3],
    false,
    true,
  );

  // Cool misty teal-slate rolling hills in the distance
  const hills: [number, number, number, number][] = [
    [0x3a6f7f, -12, -20, 16],
    [0x2e5b73, 10, -24, 18],
    [0x254965, 0, -30, 24],
  ];
  hills.forEach(([c, x, z, r]) => {
    addMesh(sharedGeos.sphere, makeMat(c, { roughness: 0.92 }), [x, -r * 0.7, z], scene, [r, r * 0.9, r * 0.8]);
  });

  // Cool-toned flower meadow (ivory, lavender, periwinkle, sky-blue)
  const FN = 380;
  const heads = new THREE.InstancedMesh(sharedGeos.sphere, makeMat(0xffffff, { roughness: 0.62 }), FN);
  const stems = new THREE.InstancedMesh(sharedGeos.cyl, makeMat(0x287066), FN);
  const dummy = new THREE.Object3D();
  const colors = [0xe8f2ff, 0xc8c0ff, 0x9cd2ff, 0xf2f0ff, 0xb2e8ff].map((c) => new THREE.Color(c));
  for (let i = 0; i < FN; i++) {
    const x = RAND(-17, 17);
    const z = RAND(-14, 5);
    if (Math.hypot(x, z - 0.6) < 2.8) continue;
    const h = RAND(0.32, 0.76);
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(x, h, z);
    dummy.scale.set(0.15, 0.1, 0.15);
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);
    heads.setColorAt(i, colors[i % colors.length]);
    dummy.position.set(x, h / 2, z);
    dummy.scale.set(0.022, h, 0.022);
    dummy.updateMatrix();
    stems.setMatrixAt(i, dummy.matrix);
  }
  heads.computeBoundingSphere();
  stems.computeBoundingSphere();
  scene.add(heads, stems);

  // Dark-bark wisteria & cool lavender blossom trees framing the outer sides
  const blossomTrees: { group: THREE.Group; phase: number }[] = [];
  for (const [tx, tz] of [
    [10.2, -5.2],
    [14.2, -9.2],
    [-12.5, -7.8],
    [-8.8, -11.8],
    [15.6, -2.5],
  ]) {
    const tg = new THREE.Group();
    tg.position.set(tx, 0, tz);
    scene.add(tg);
    addMesh(
      sharedGeos.cyl,
      makeMat(0x3a3246, { bumpMap: textures.barkBump, bumpScale: 0.07, roughness: 0.9 }),
      [0, 1.8, 0],
      tg,
      [0.35, 3.6, 0.35],
      true,
    );
    for (let j = 0; j < 4; j++) {
      addMesh(
        sharedGeos.ico,
        makeMat(j % 2 === 0 ? 0xb4a4ee : 0x3b7d7c, { roughness: 0.8 }),
        [RAND(-1, 1), 4 + RAND(0, 1.2), RAND(-1, 1)],
        tg,
        [RAND(1.2, 1.8), RAND(1, 1.4), RAND(1.2, 1.8)],
        true,
      );
    }
    blossomTrees.push({ group: tg, phase: RAND(0, TAU) });
  }

  // Tiered slate stone fountain with deep sapphire-teal animated water
  const fountain = new THREE.Group();
  fountain.position.set(-6.8, 0, -2.6);
  scene.add(fountain);
  const fStone = new THREE.MeshStandardMaterial({
    map: textures.stone,
    bumpMap: textures.stoneBump,
    bumpScale: 0.05,
    color: 0x9aa8ba,
    roughness: 0.78,
  });
  addMesh(sharedGeos.cyl, fStone, [0, 0.25, 0], fountain, [1.8, 0.5, 1.8], true);
  addMesh(sharedGeos.cyl, fStone, [0, 1.1, 0], fountain, [0.45, 1.4, 0.45], true);
  addMesh(sharedGeos.cyl, fStone, [0, 1.9, 0], fountain, [1.1, 0.2, 1.1], true);
  addMesh(
    sharedGeos.cyl,
    new THREE.MeshPhysicalMaterial({
      color: 0x2a8fb8,
      roughness: 0.05,
      metalness: 0.32,
      clearcoat: 1.0,
      bumpMap: textures.waterRipple,
      bumpScale: 0.05,
    }),
    [0, 0.52, 0],
    fountain,
    [1.6, 0.05, 1.6],
  );

  const sprayCount = 72;
  const sprayArr = new Float32Array(sprayCount * 3);
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayArr, 3));
  const spray = new THREE.Points(
    sprayGeo,
    new THREE.PointsMaterial({
      color: 0xd0f0ff,
      size: 0.16,
      map: textures.glow,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  fountain.add(spray);

  // Soft misty morning clouds drifting across the cool sky
  const clouds: { group: THREE.Group; baseX: number; speed: number }[] = [];
  for (let i = 0; i < 5; i++) {
    const cloud = new THREE.Group();
    const baseX = RAND(-24, 24);
    cloud.position.set(baseX, RAND(11, 16), -30);
    scene.add(cloud);
    for (let j = 0; j < 4; j++) {
      addMesh(
        sharedGeos.sphere,
        makeEmissive(0xcde2f8, 0.35),
        [j * 2 - 3, RAND(-0.5, 0.5), 0],
        cloud,
        [RAND(1.6, 2.4), RAND(1, 1.4), RAND(1, 1.6)],
      );
    }
    clouds.push({ group: cloud, baseX, speed: RAND(0.25, 0.55) });
  }

  const butterflies: { g: THREE.Group; w1: THREE.Mesh; w2: THREE.Mesh; idx: number }[] = [];
  const bfColors = [0xd8c8ff, 0x92dcff, 0xffffff, 0xb8a8ff];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group();
    const wm = new THREE.MeshBasicMaterial({ color: bfColors[i % bfColors.length], side: THREE.DoubleSide });
    const w1 = addMesh(new THREE.PlaneGeometry(0.45, 0.36), wm, [0.22, 0, 0], g);
    const w2 = addMesh(new THREE.PlaneGeometry(0.45, 0.36), wm, [-0.22, 0, 0], g);
    scene.add(g);
    butterflies.push({ g, w1, w2, idx: i });
  }

  const upBirds = addGlidingBirds(scene, 0xe8f2ff, 4, 8.8);
  const petals = addParticles(scene, textures, 75, 14, 9, 9, 0xd4c8ff, 0.21, 'petal', 0.55, false);
  const motes = addParticles(scene, textures, 52, 12, 5, 9, 0xc2ecff, 0.28, 'fly');

  return {
    id: 'sugar',
    scene,
    camPos: new THREE.Vector3(0, 3.3, 9.6),
    camLook: new THREE.Vector3(0, 1.35, 0),
    portalHits: [],
    update: (t, dt) => {
      textures.waterRipple.offset.x += dt * 0.05;
      blossomTrees.forEach((bt) => {
        bt.group.rotation.z = Math.sin(t * 0.7 + bt.phase) * 0.015;
      });
      clouds.forEach((c) => {
        c.group.position.x = c.baseX + Math.sin(t * 0.08 * c.speed) * 8;
      });
      for (let i = 0; i < sprayCount; i++) {
        const p = (t * 0.7 + i / sprayCount) % 1;
        const a = i * 2.4;
        sprayArr[i * 3] = Math.cos(a) * p * 1.3;
        sprayArr[i * 3 + 1] = 2.1 + Math.sin(p * Math.PI) * 1.3 - p * p * 0.6;
        sprayArr[i * 3 + 2] = Math.sin(a) * p * 1.3;
      }
      sprayGeo.attributes.position.needsUpdate = true;
      butterflies.forEach((b) => {
        const k = b.idx;
        b.g.position.set(
          Math.cos(t * 0.4 + k * 1.3) * 6,
          2 + Math.sin(t * 0.9 + k) * 0.8,
          Math.sin(t * 0.35 + k * 1.7) * 3 - 1,
        );
        b.g.rotation.y = -(t * 0.4 + k * 1.3) + Math.PI / 2;
        const flap = Math.sin(t * 14 + k) * 0.9;
        b.w1.rotation.y = flap;
        b.w2.rotation.y = -flap;
      });
      upGrass(t);
      upBirds(t);
      petals(t, dt);
      motes(t, dt);
    },
  };
}
