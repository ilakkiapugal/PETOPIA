import * as THREE from 'three';
import type { PetAction, PetId } from './types';
import type { TextureLibrary } from './textures';

export interface LimbRig {
  hip: THREE.Group;
  knee: THREE.Group;
  hock?: THREE.Group; // Hind legs have an extra authentic backward-angled ankle joint
  paw: THREE.Group;
  isFront: boolean;
  side: -1 | 1;
}

export interface PetRig {
  root: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  pelvis: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  tongue: THREE.Mesh;
  nose: THREE.Group;
  tailSegments: THREE.Group[];
  legs: LimbRig[];
  eyes: THREE.Group[];
  eyeBalls: THREE.Group[];
  upperLids: THREE.Mesh[];
  lowerLids: THREE.Mesh[];
  ears: THREE.Group[];
  foam: THREE.Mesh[];
  dirt: THREE.Mesh[];
  shadow: THREE.Mesh;
  collarBell?: THREE.Mesh;
}

export interface PetEntity {
  id: PetId;
  rig: PetRig;
  x: number;
  z: number;
  yaw: number;
  yawTarget: number;
  speed: number;
  phase: number;
  lastStepHalf: number;
  tx: number;
  tz: number;
  running: boolean;
  wait: number;
  jumpY: number;
  vy: number;
  sleepBlend: number;
  sitBlend: number;
  bowBlend: number;
  stretchBlend: number;
  happyTimer: number;
  eatTimer: number;
  mouthTimer: number;
  wetTimer: number;
  cuddleTimer: number;
  foamAmount: number;
  cooldown: number;
  sniffTimer: number;
  landTimer: number;
  anticipateTimer: number;
  pendingJumpStrength: number;
  turnDelta: number;
  faceAngle: number | null;
  hold: boolean;
  hintedSoap: boolean;

  // Expressive action state machine
  activeAction: PetAction;
  actionTime: number;
  actionDuration: number;

  // Spring-damper secondary motion & eye-lead gaze tracking
  headYawSpring: number;
  headYawVel: number;
  headPitchSpring: number;
  headPitchVel: number;
  eyeYawSpring: number;
  eyePitchSpring: number;
  lookOffsetX: number;
  lookOffsetY: number;
  saccadeTimer: number;
  idleSeed: number;

  // Optional roaming bounds (used on the home courtyard so pets stay near their sanctuaries)
  roamCenter?: { x: number; z: number; radius: number };
}

const RAND = (a: number, b: number) => a + Math.random() * (b - a);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smoothDampVal = (cur: number, target: number, lambda: number, dt: number) =>
  THREE.MathUtils.lerp(cur, target, 1 - Math.exp(-lambda * dt));
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const sharedGeos = {
  sphere: new THREE.SphereGeometry(1, 24, 18),
  sphereLow: new THREE.SphereGeometry(1, 14, 10),
  cone: new THREE.ConeGeometry(1, 1, 14),
  lid: new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
  lowerLid: new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
  shadowDisc: new THREE.CircleGeometry(1, 32),
  pad: new THREE.SphereGeometry(1, 10, 8),
  tuftCard: new THREE.PlaneGeometry(1, 1),
};

// Tapered smooth anatomical limb segment (extends downward from 0 to -1)
function makeTaperBone(rTop: number, rMid: number, rBot: number): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.001, 0.06),
    new THREE.Vector2(rTop * 0.85, 0.02),
    new THREE.Vector2(rTop, -0.14),
    new THREE.Vector2(rMid, -0.52),
    new THREE.Vector2(rBot, -0.9),
    new THREE.Vector2(rBot * 0.72, -1.02),
    new THREE.Vector2(0.001, -1.04),
  ];
  return new THREE.LatheGeometry(pts, 14);
}

// Smooth tapered tail segment (extends backward along -Z from 0 to -1)
function makeTailSegGeo(rBase: number, rMid: number, rTip: number): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.001, 0.1),
    new THREE.Vector2(rBase * 0.9, 0.02),
    new THREE.Vector2(rBase, -0.15),
    new THREE.Vector2(rMid, -0.52),
    new THREE.Vector2(rTip, -0.92),
    new THREE.Vector2(0.001, -1.06),
  ];
  const g = new THREE.LatheGeometry(pts, 14);
  g.rotateX(Math.PI / 2); // Align +Y axis along -Z
  return g;
}

// Organic sculpted torso segment (rounded egg-like mass)
function makeTorsoLoft(rFront: number, rWaist: number, rRear: number, length: number): THREE.LatheGeometry {
  const h = length * 0.5;
  const pts = [
    new THREE.Vector2(0.001, -h),
    new THREE.Vector2(rRear * 0.55, -h * 0.88),
    new THREE.Vector2(rRear * 0.92, -h * 0.62),
    new THREE.Vector2(rRear, -h * 0.34),
    new THREE.Vector2(rWaist, 0),
    new THREE.Vector2(rFront * 0.98, h * 0.38),
    new THREE.Vector2(rFront, h * 0.66),
    new THREE.Vector2(rFront * 0.62, h * 0.9),
    new THREE.Vector2(0.001, h),
  ];
  const g = new THREE.LatheGeometry(pts, 24);
  g.rotateX(Math.PI / 2);
  return g;
}

function makeFurMat(
  color: number,
  textures: TextureLibrary,
  opts?: {
    map?: THREE.CanvasTexture;
    sheenColor?: number;
    roughness?: number;
    bumpScale?: number;
    sheen?: number;
  },
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    map: opts?.map,
    bumpMap: textures.furBump,
    bumpScale: opts?.bumpScale ?? 0.04,
    roughnessMap: textures.furRoughness,
    roughness: opts?.roughness ?? 0.9,
    metalness: 0.0,
    sheen: opts?.sheen ?? 0.95,
    sheenRoughness: 0.56,
    sheenColor: new THREE.Color(opts?.sheenColor ?? 0xfff8ee),
  });
}

function addPart(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number] | null,
  parent: THREE.Object3D,
  scale?: [number, number, number],
  castShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Add soft alpha-feathered fur tuft card to break up smooth silhouette edges */
function addFurTuft(
  parent: THREE.Object3D,
  mat: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial,
  pos: [number, number, number],
  rot: [number, number, number],
  size: [number, number],
): void {
  const m = new THREE.Mesh(sharedGeos.tuftCard, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  m.scale.set(size[0], size[1], 1);
  m.castShadow = false;
  m.receiveShadow = true;
  parent.add(m);
}

export function createPetEntity(id: PetId, textures: TextureLibrary): PetEntity {
  const isPanda = id === 'boba';
  const isTiger = id === 'taetae';
  const isWolf = id === 'luna';
  const isKitten = id === 'sugar';

  const darkColor = isPanda ? 0x1e1d24 : isTiger ? 0x26140b : isWolf ? 0x6f85ad : 0xa54f1f;
  const bellyColor = isPanda ? 0xfbf8f2 : isTiger ? 0xfff4e0 : isWolf ? 0xfcfdff : 0xffeedd;
  const tuftTint = isPanda ? 0xfaf7f2 : isTiger ? 0xffdfb0 : isWolf ? 0xf2f7ff : 0xffebd2;

  const furMain = makeFurMat(0xffffff, textures, {
    map: isPanda
      ? textures.pandaCoat
      : isTiger
        ? textures.tigerCoat
        : isKitten
          ? textures.kittenCoat
          : textures.wolfCoat,
    sheenColor: isWolf ? 0xddeaff : isPanda ? 0xfffaf2 : 0xffe4c2,
    bumpScale: isPanda ? 0.046 : isWolf ? 0.052 : 0.038,
  });
  const furLeg = isTiger
    ? makeFurMat(0xffffff, textures, {
        map: textures.tigerLegCoat,
        sheenColor: 0xffe0b2,
        bumpScale: 0.038,
      })
    : isPanda
      ? makeFurMat(darkColor, textures, { sheenColor: 0x605d6e, bumpScale: 0.042, sheen: 0.72 })
      : furMain;
  const furDark = makeFurMat(darkColor, textures, {
    sheenColor: isPanda ? 0x646072 : isWolf ? 0xc8daf6 : 0x7a482c,
    bumpScale: 0.044,
    sheen: isPanda ? 0.7 : 0.88,
  });
  const furBelly = makeFurMat(bellyColor, textures, {
    sheenColor: 0xffffff,
    bumpScale: 0.042,
    sheen: 1.0,
  });
  const tuftMat = new THREE.MeshStandardMaterial({
    color: tuftTint,
    alphaMap: textures.furTuftAlpha,
    transparent: true,
    alphaTest: 0.14,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
  });
  const furDarkTuftMat = new THREE.MeshStandardMaterial({
    color: isPanda ? 0x2a2730 : darkColor,
    alphaMap: textures.furTuftAlpha,
    transparent: true,
    alphaTest: 0.14,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
  });
  const furInnerEar = new THREE.MeshPhysicalMaterial({
    color: isPanda ? 0x423842 : isWolf ? 0xc9d5ea : 0xf4a4ac,
    roughness: 0.74,
    sheen: 0.65,
    sheenColor: new THREE.Color(0xffdae0),
  });
  const noseMat = new THREE.MeshPhysicalMaterial({
    color: isPanda ? 0x1a171c : isWolf ? 0x202536 : isTiger ? 0xc8666a : 0xf28c9f,
    roughness: 0.2,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
    bumpMap: textures.noseBump,
    bumpScale: 0.016,
  });
  const padMat = new THREE.MeshStandardMaterial({
    color: isPanda ? 0x2b262e : isWolf ? 0x353a4c : 0xd68492,
    roughness: 0.52,
  });
  const tongueMat = new THREE.MeshPhysicalMaterial({
    color: 0xe96b82,
    roughness: 0.2,
    clearcoat: 0.85,
  });
  const eyelidMat = isPanda
    ? furDark
    : isTiger
      ? makeFurMat(0xe68834, textures)
      : isWolf
        ? furBelly
        : makeFurMat(0xeea664, textures);

  const irisTex = isPanda
    ? textures.createIrisTexture('#7d5034', '#4a2e1c', '#1e1008')
    : isTiger
      ? textures.createIrisTexture('#ffe066', '#e08b1a', '#593004')
      : isWolf
        ? textures.createIrisTexture('#a0e6ff', '#3296ec', '#123e74')
        : textures.createIrisTexture('#8effa8', '#29b456', '#0c4e24');

  const root = new THREE.Group();
  const spine = new THREE.Group();
  const baseSpineY = isPanda ? 1.02 : isWolf ? 1.18 : isKitten ? 0.96 : 1.06;
  spine.position.set(0, baseSpineY, 0);
  root.add(spine);

  // ==================== SEAMLESS SCULPTED TORSO ====================
  const bodyLength = isPanda ? 1.68 : isWolf ? 1.88 : isKitten ? 1.54 : 1.76;
  const torsoGeo = makeTorsoLoft(
    isPanda ? 0.68 : isWolf ? 0.56 : isKitten ? 0.46 : 0.56,
    isPanda ? 0.64 : isWolf ? 0.46 : isKitten ? 0.41 : 0.49,
    isPanda ? 0.7 : isWolf ? 0.52 : isKitten ? 0.47 : 0.54,
    bodyLength,
  );
  const torsoMesh = addPart(torsoGeo, furMain, [0, 0, -0.02], spine, [0.95, 0.92, 1.0]);
  torsoMesh.castShadow = true;

  // Pelvis / Haunches group (pivots independently during bounding, bowing, sitting)
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.0, -0.46);
  spine.add(pelvis);

  // Soft plush hindquarter muscle blends
  for (const side of [-1, 1]) {
    addPart(
      sharedGeos.sphere,
      isPanda ? furDark : furMain,
      [side * (isPanda ? 0.34 : isWolf ? 0.25 : 0.28), -0.03, -0.22],
      pelvis,
      isPanda ? [0.38, 0.42, 0.46] : [0.31, 0.38, 0.45],
    );
  }

  // Ribcage / Chest group (expands softly when breathing & supports neck)
  const chest = new THREE.Group();
  chest.position.set(0, 0.03, 0.46);
  spine.add(chest);

  // Panda distinctive dark saddle-and-shoulder coat band
  if (isPanda) {
    addPart(sharedGeos.sphere, furDark, [0, 0.04, 0.06], chest, [0.68, 0.56, 0.5]);
  }

  // Fluffy soft cream chest brisket + feathered alpha fur cards
  addPart(
    sharedGeos.sphere,
    furBelly,
    [0, -0.1, 0.34],
    chest,
    isPanda ? [0.42, 0.42, 0.36] : isWolf ? [0.39, 0.46, 0.44] : [0.36, 0.4, 0.38],
  );
  // Real silhouetted fur tuft cards fanning across chest bib
  for (let i = -2; i <= 2; i++) {
    const yaw = i * 0.28;
    addFurTuft(
      chest,
      isPanda ? furDarkTuftMat : tuftMat,
      [i * 0.12, -0.14 - Math.abs(i) * 0.02, 0.62 - Math.abs(i) * 0.08],
      [Math.PI * 0.78, yaw, -i * 0.18],
      isWolf ? [0.42, 0.55] : isPanda ? [0.36, 0.42] : [0.32, 0.42],
    );
  }

  // Extra dorsal fluffy mane ridge on wolf
  if (isWolf) {
    for (let i = 0; i < 4; i++) {
      addFurTuft(
        spine,
        tuftMat,
        [0, 0.48 - i * 0.02, 0.42 - i * 0.28],
        [-0.35, 0, (i % 2 === 0 ? 1 : -1) * 0.15],
        [0.44, 0.52],
      );
    }
  }

  // Kitten velvet collar + tiny brass bell
  let collarBell: THREE.Mesh | undefined;
  if (isKitten) {
    const collar = addPart(
      new THREE.TorusGeometry(0.36, 0.04, 10, 28),
      new THREE.MeshPhysicalMaterial({ color: 0xe25690, roughness: 0.38, sheen: 0.7 }),
      [0, 0.28, 0.36],
      chest,
    );
    collar.rotation.x = Math.PI * 0.42;
    collarBell = addPart(
      sharedGeos.sphere,
      new THREE.MeshStandardMaterial({ color: 0xffd764, metalness: 0.94, roughness: 0.14 }),
      [0, 0.12, 0.71],
      chest,
      [0.08, 0.08, 0.08],
    );
  }

  // ==================== REAL S-CURVED MULTI-JOINT LEGS ====================
  const legs: LimbRig[] = [];
  const hipBaseY = isPanda ? 0.88 : isWolf ? 1.02 : isKitten ? 0.8 : 0.92;
  const shoulderX = isPanda ? 0.42 : isWolf ? 0.32 : isKitten ? 0.29 : 0.35;
  const frontZ = isPanda ? 0.48 : isWolf ? 0.56 : isKitten ? 0.44 : 0.52;
  const backZ = isPanda ? -0.48 : isWolf ? -0.56 : isKitten ? -0.44 : -0.52;

  const frontUpperLen = isPanda ? 0.38 : isWolf ? 0.46 : isKitten ? 0.35 : 0.42;
  const frontLowerLen = isPanda ? 0.38 : isWolf ? 0.44 : isKitten ? 0.35 : 0.4;
  const hindThighLen = isPanda ? 0.36 : isWolf ? 0.4 : isKitten ? 0.32 : 0.38;
  const hindShinLen = isPanda ? 0.3 : isWolf ? 0.36 : isKitten ? 0.28 : 0.34;
  const hindMetaLen = isPanda ? 0.24 : isWolf ? 0.28 : isKitten ? 0.22 : 0.26;
  const limbRad = isPanda ? 0.19 : isWolf ? 0.125 : isKitten ? 0.118 : 0.15;

  const frontUpperGeo = makeTaperBone(limbRad * 1.15, limbRad * 0.95, limbRad * 0.8);
  const frontLowerGeo = makeTaperBone(limbRad * 0.82, limbRad * 0.72, limbRad * 0.68);
  const hindThighGeo = makeTaperBone(limbRad * 1.48, limbRad * 1.12, limbRad * 0.84);
  const hindShinGeo = makeTaperBone(limbRad * 0.88, limbRad * 0.74, limbRad * 0.62);
  const hindMetaGeo = makeTaperBone(limbRad * 0.66, limbRad * 0.58, limbRad * 0.6);

  const pawMat = isTiger || isKitten ? furBelly : isPanda ? furDark : furMain;

  const legConfigs: { side: -1 | 1; isFront: boolean; x: number; z: number }[] = [
    { side: -1, isFront: true, x: -shoulderX, z: frontZ },
    { side: 1, isFront: true, x: shoulderX, z: frontZ },
    { side: -1, isFront: false, x: -shoulderX * 0.96, z: backZ },
    { side: 1, isFront: false, x: shoulderX * 0.96, z: backZ },
  ];

  for (const cfg of legConfigs) {
    const hip = new THREE.Group();
    hip.position.set(cfg.x, hipBaseY, cfg.z);
    root.add(hip);

    let knee: THREE.Group;
    let hock: THREE.Group | undefined;
    let paw: THREE.Group;

    if (cfg.isFront) {
      // Front leg: Shoulder blade -> elbow -> tapered forearm -> wrist/paw
      addPart(frontUpperGeo, furLeg, [0, 0, 0], hip, [1, frontUpperLen, 1.08]);
      // Subtle elbow fur tuft on wolf/tiger
      if (isWolf || isTiger) {
        addFurTuft(hip, tuftMat, [0, -frontUpperLen * 0.8, -limbRad * 0.85], [0.4, Math.PI, 0], [0.22, 0.28]);
      }

      knee = new THREE.Group();
      knee.position.set(0, -frontUpperLen * 0.94, 0);
      hip.add(knee);
      addPart(frontLowerGeo, furLeg, [0, 0, 0], knee, [1, frontLowerLen, 1.02]);

      paw = new THREE.Group();
      paw.position.set(0, -frontLowerLen * 0.94, 0.04);
      knee.add(paw);
    } else {
      // Authentic S-curved Hind Leg: Thigh -> Forward Stifle (knee) -> Angled Shin -> Backward Hock -> Paw!
      addPart(hindThighGeo, furLeg, [0, 0.02, 0], hip, [1.06, hindThighLen, 1.2]);
      if (isWolf || isKitten) {
        addFurTuft(hip, tuftMat, [0, -hindThighLen * 0.72, -limbRad * 1.1], [0.35, Math.PI, 0], [0.28, 0.34]);
      }

      knee = new THREE.Group();
      knee.position.set(0, -hindThighLen * 0.88, 0.06);
      hip.add(knee);
      addPart(hindShinGeo, furLeg, [0, 0, 0], knee, [1, hindShinLen, 1.05]);

      hock = new THREE.Group();
      hock.position.set(0, -hindShinLen * 0.92, -0.04);
      knee.add(hock);
      addPart(hindMetaGeo, furLeg, [0, 0, 0], hock, [1, hindMetaLen, 1.02]);

      paw = new THREE.Group();
      paw.position.set(0, -hindMetaLen * 0.92, 0.04);
      hock.add(paw);
    }

    // Sculpted arched cushioned paw with 4 cute toes + tiny pink/dark paw pads
    addPart(sharedGeos.sphere, pawMat, [0, -0.04, 0.07], paw, [limbRad * 1.06, 0.11, limbRad * 1.38]);
    for (const tx of [-0.09, -0.03, 0.03, 0.09]) {
      const toeFwd = Math.abs(tx) < 0.05 ? 0.21 : 0.17;
      addPart(sharedGeos.sphereLow, pawMat, [tx * (isPanda ? 1.25 : 0.95), -0.065, toeFwd], paw, [0.052, 0.062, 0.072], false);
      addPart(sharedGeos.pad, padMat, [tx * (isPanda ? 1.25 : 0.95), -0.118, toeFwd - 0.01], paw, [0.028, 0.018, 0.032], false);
    }
    addPart(sharedGeos.pad, padMat, [0, -0.125, 0.06], paw, [0.09, 0.022, 0.088], false);

    legs.push({ hip, knee, hock, paw, isFront: cfg.isFront, side: cfg.side });
  }

  // ==================== CONTINUOUS TAPERED FLUFFY TAIL ====================
  const tailSegments: THREE.Group[] = [];
  const segCount = isPanda ? 2 : 6;
  const segLen = isPanda ? 0.18 : isWolf ? 0.3 : isTiger ? 0.28 : 0.26;
  let parentTail: THREE.Object3D = pelvis;

  for (let i = 0; i < segCount; i++) {
    const seg = new THREE.Group();
    if (i === 0) {
      seg.position.set(0, isPanda ? 0.08 : 0.16, isPanda ? -0.62 : -0.6);
    } else {
      seg.position.set(0, isKitten ? 0.08 : isWolf ? -0.01 : 0.01, -segLen * 0.82);
    }
    parentTail.add(seg);
    tailSegments.push(seg);

    const t0 = i / segCount;
    const t1 = (i + 1) / segCount;
    const rProfile = (u: number) =>
      isPanda
        ? 0.2 * (1 - u * 0.35)
        : isWolf
          ? 0.12 + Math.sin(u * Math.PI) * 0.19
          : isTiger
            ? 0.12 * (1 - u * 0.38)
            : 0.095 * (1 - u * 0.18);

    const tailGeo = makeTailSegGeo(rProfile(t0), rProfile((t0 + t1) * 0.5), rProfile(t1));
    const tailMat = isPanda
      ? furMain
      : isTiger && i % 2 === 1
        ? furDark
        : isWolf && i >= segCount - 2
          ? furBelly
          : furMain;

    addPart(tailGeo, tailMat, [0, 0, 0], seg, [1, 1, segLen], true);

    // Extra feathered fur cards on wolf's lush brush tail & kitten's fluffy tail
    if (isWolf && i > 0) {
      addFurTuft(seg, i === segCount - 1 ? tuftMat : tuftMat, [0, -0.08, -segLen * 0.45], [0.9, 0, 0], [0.34, 0.36]);
    } else if (isKitten && i >= 3) {
      addFurTuft(seg, tuftMat, [0, 0.04, -segLen * 0.45], [-0.4, 0, 0], [0.22, 0.24]);
    }

    parentTail = seg;
  }

  // ==================== SCULPTED NECK & EXPRESSIVE HEAD ====================
  const neck = new THREE.Group();
  neck.position.set(0, isPanda ? 0.32 : 0.38, isWolf ? 0.34 : 0.32);
  chest.add(neck);
  addPart(
    makeTaperBone(isPanda ? 0.36 : 0.28, isPanda ? 0.4 : 0.31, isPanda ? 0.44 : 0.36),
    isPanda ? furDark : furMain,
    [0, isWolf ? 0.36 : 0.28, 0.04],
    neck,
    [1, isWolf ? 0.42 : 0.34, 1.08],
  );

  const head = new THREE.Group();
  head.position.set(0, isWolf ? 0.42 : isPanda ? 0.34 : 0.36, isWolf ? 0.22 : 0.16);
  neck.add(head);

  // Softly contoured species cranium
  const headScale: [number, number, number] = isPanda
    ? [0.68, 0.62, 0.62]
    : isWolf
      ? [0.54, 0.52, 0.62]
      : isKitten
        ? [0.58, 0.52, 0.54]
        : [0.62, 0.56, 0.58];
  addPart(sharedGeos.sphere, furMain, [0, 0.08, 0], head, headScale);

  // Plush rounded cheek ruffs + alpha-feathered cheek fluff tufts!
  for (const side of [-1, 1]) {
    addPart(
      sharedGeos.sphere,
      isWolf ? furBelly : furMain,
      [side * (isPanda ? 0.44 : 0.36), -0.08, 0.1],
      head,
      isPanda ? [0.34, 0.26, 0.3] : [0.28, 0.24, 0.28],
    );
    addFurTuft(
      head,
      isPanda ? tuftMat : tuftMat,
      [side * (isPanda ? 0.64 : isWolf ? 0.54 : 0.5), -0.09, 0.08],
      [0, side * 0.25, -side * 1.48],
      isWolf ? [0.38, 0.42] : [0.3, 0.34],
    );
  }

  // Upper wolf silver-blue crown mantle
  if (isWolf) {
    addPart(sharedGeos.sphere, furDark, [0, 0.24, -0.05], head, [0.5, 0.38, 0.52]);
  }
  // Cute soft tuft atop kitten & panda forehead
  if (isKitten || isPanda) {
    addFurTuft(head, tuftMat, [0, 0.62, 0.08], [0.2, 0, 0], [0.26, 0.24]);
  }

  // Articulated ears with rounded natural curves + fluffy ear tufts
  const ears: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(
      side * (isPanda ? 0.48 : isWolf ? 0.33 : 0.39),
      isPanda ? 0.56 : isWolf ? 0.5 : 0.46,
      -0.06,
    );
    const baseZ = isPanda ? -side * 0.34 : -side * 0.2;
    ear.userData.baseRotZ = baseZ;
    ear.rotation.z = baseZ;
    head.add(ear);
    ears.push(ear);

    if (isPanda) {
      addPart(sharedGeos.sphere, furDark, [0, 0.05, 0], ear, [0.22, 0.23, 0.12]);
      addPart(sharedGeos.sphere, furInnerEar, [0, 0.04, 0.075], ear, [0.12, 0.13, 0.045]);
    } else if (isTiger) {
      addPart(sharedGeos.sphere, furMain, [0, 0.06, 0], ear, [0.21, 0.22, 0.11]);
      addPart(sharedGeos.sphere, furInnerEar, [0, 0.05, 0.07], ear, [0.12, 0.12, 0.045]);
      addPart(sharedGeos.sphereLow, furDark, [0, 0.11, -0.055], ear, [0.17, 0.15, 0.045], false);
    } else {
      addPart(sharedGeos.cone, furMain, [0, 0.22, 0], ear, [0.21, 0.54, 0.14]);
      addPart(sharedGeos.cone, furInnerEar, [0, 0.17, 0.055], ear, [0.125, 0.38, 0.06]);
      addFurTuft(ear, tuftMat, [-side * 0.04, 0.1, 0.09], [0, 0, side * 0.3], [0.18, 0.2]);
    }
  }

  // ==================== REAL GAZE-TRACKING EYES + DUAL EYELIDS ====================
  const eyes: THREE.Group[] = [];
  const eyeBalls: THREE.Group[] = [];
  const upperLids: THREE.Mesh[] = [];
  const lowerLids: THREE.Mesh[] = [];

  const irisMat = new THREE.MeshPhysicalMaterial({ map: irisTex, roughness: 0.15, metalness: 0.06 });
  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.02,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.36,
  });

  for (const side of [-1, 1]) {
    // Panda signature soft teardrop eye patch
    if (isPanda) {
      const patch = addPart(
        sharedGeos.sphere,
        furDark,
        [side * 0.28, 0.11, 0.44],
        head,
        [0.22, 0.27, 0.12],
      );
      patch.rotation.z = side * 0.44;
      patch.rotation.y = side * 0.22;
    }

    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(
      side * (isPanda ? 0.27 : isWolf ? 0.23 : 0.25),
      0.12,
      isWolf ? 0.49 : 0.5,
    );
    eyeSocket.rotation.y = side * 0.14;
    head.add(eyeSocket);
    eyes.push(eyeSocket);

    // Rotatable eyeball group that smoothly tracks the gaze target BEFORE the head turns!
    const ball = new THREE.Group();
    eyeSocket.add(ball);
    eyeBalls.push(ball);

    addPart(sharedGeos.sphereLow, new THREE.MeshStandardMaterial({ color: 0xf7f4ef, roughness: 0.12 }), [0, 0, -0.02], ball, [0.138, 0.15, 0.088], false);
    addPart(sharedGeos.sphereLow, irisMat, [0, 0, 0.038], ball, [0.11, 0.125, 0.052], false);
    addPart(sharedGeos.sphereLow, new THREE.MeshBasicMaterial({ color: 0x07050a }), [0, 0, 0.072], ball, [0.062, isKitten ? 0.088 : 0.078, 0.034], false);
    // Double glossy eye catchlights
    addPart(sharedGeos.sphereLow, new THREE.MeshBasicMaterial({ color: 0xffffff }), [-0.04, 0.05, 0.106], ball, [0.03, 0.03, 0.018], false);
    addPart(sharedGeos.sphereLow, new THREE.MeshBasicMaterial({ color: 0xffffff }), [0.032, -0.04, 0.101], ball, [0.014, 0.014, 0.011], false);

    // Fixed corneal wet gloss shell
    addPart(sharedGeos.sphereLow, corneaMat, [0, 0, 0.026], eyeSocket, [0.142, 0.154, 0.095], false);

    // Upper eyelid
    const uLid = new THREE.Mesh(sharedGeos.lid, eyelidMat);
    uLid.scale.set(0.155, 0.165, 0.128);
    uLid.position.set(0, 0, 0.016);
    uLid.rotation.x = -1.38;
    eyeSocket.add(uLid);
    upperLids.push(uLid);

    // Lower eyelid (lifts upward when happily squinting/smiling!)
    const lLid = new THREE.Mesh(sharedGeos.lowerLid, eyelidMat);
    lLid.scale.set(0.154, 0.16, 0.124);
    lLid.position.set(0, 0, 0.016);
    lLid.rotation.x = 0.72; // open resting position
    eyeSocket.add(lLid);
    lowerLids.push(lLid);

    // Expressive soft brow tuft
    const brow = addPart(
      sharedGeos.sphereLow,
      isPanda || isWolf ? furDark : furMain,
      [side * (isPanda ? 0.27 : 0.24), 0.3, isWolf ? 0.45 : 0.47],
      head,
      [0.16, 0.05, 0.09],
      false,
    );
    brow.rotation.z = -side * 0.18;

    // Fine graceful whiskers
    if (!isPanda) {
      for (const offset of [-1, 0, 1]) {
        const w = addPart(
          sharedGeos.cone,
          new THREE.MeshBasicMaterial({ color: 0xfffbf6, transparent: true, opacity: 0.76 }),
          [side * 0.39, -0.11 + offset * 0.05, isWolf ? 0.68 : 0.6],
          head,
          [0.008, isKitten ? 0.56 : 0.6, 0.008],
          false,
        );
        w.rotation.z = -side * (Math.PI / 2 + offset * 0.16);
        w.rotation.y = side * 0.25;
      }
    }
  }

  // ==================== SCULPTED MUZZLE, TWITCHING NOSE & JAW ====================
  const muzzleLen = isWolf ? 0.48 : isTiger ? 0.32 : 0.27;
  addPart(sharedGeos.sphere, isPanda ? furMain : furBelly, [0, -0.07, 0.5 + (isWolf ? 0.14 : 0)], head, [isWolf ? 0.23 : 0.28, 0.19, muzzleLen]);
  for (const side of [-1, 1]) {
    addPart(sharedGeos.sphereLow, furBelly, [side * (isWolf ? 0.13 : 0.145), -0.11, 0.58 + (isWolf ? 0.1 : 0.02)], head, [0.145, 0.115, 0.165]);
  }
  addPart(sharedGeos.sphere, furMain, [0, 0.02, 0.53 + (isWolf ? 0.08 : 0)], head, [isWolf ? 0.18 : 0.22, 0.13, muzzleLen * 0.8]);

  // Animated twitching moist nose group
  const nose = new THREE.Group();
  nose.position.set(0, -0.035, 0.7 + (isWolf ? 0.32 : isTiger ? 0.09 : 0.02));
  head.add(nose);
  addPart(sharedGeos.sphere, noseMat, [0, 0, 0], nose, [isWolf ? 0.105 : 0.096, 0.072, 0.07]);
  const nostrilMat = new THREE.MeshBasicMaterial({ color: 0x160a0d });
  for (const side of [-1, 1]) {
    addPart(sharedGeos.sphereLow, nostrilMat, [side * 0.042, -0.015, 0.05], nose, [0.02, 0.017, 0.016], false);
  }

  // Inner dark velvet mouth cavity
  addPart(sharedGeos.sphereLow, new THREE.MeshStandardMaterial({ color: 0x3b121c, roughness: 0.88 }), [0, -0.17, 0.48 + (isWolf ? 0.14 : 0.02)], head, [isWolf ? 0.16 : 0.19, 0.075, 0.18], false);

  // Articulated lower jaw & tongue
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.18, 0.44);
  head.add(jaw);
  addPart(sharedGeos.sphere, furBelly, [0, -0.035, isWolf ? 0.22 : 0.13], jaw, [isWolf ? 0.17 : 0.21, 0.085, isWolf ? 0.32 : 0.22]);
  const tongue = addPart(sharedGeos.sphereLow, tongueMat, [0, 0.032, isWolf ? 0.25 : 0.16], jaw, [0.098, 0.032, 0.165], false);
  tongue.visible = false;

  // Forehead markings for tiger & tabby kitten
  if (isTiger || isKitten) {
    const markMat = makeFurMat(isTiger ? 0x26140a : 0xc25e24, textures, { bumpScale: 0.025 });
    for (const offset of [-0.14, 0, 0.14]) {
      const stripe = addPart(sharedGeos.sphereLow, markMat, [offset, 0.5, 0.3], head, [0.034, 0.13, 0.028]);
      stripe.rotation.x = -0.68;
      stripe.rotation.z = -offset * 0.8;
    }
  }

  // Iridescent soap foam bubbles
  const foam: THREE.Mesh[] = [];
  const foamMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.08,
    metalness: 0.04,
    clearcoat: 1.0,
    iridescence: 0.78,
    emissive: 0xdff4ff,
    emissiveIntensity: 0.16,
  });
  for (let i = 0; i < 44; i++) {
    const dir = new THREE.Vector3(RAND(-1, 1), RAND(-0.3, 1), RAND(-1, 1)).normalize();
    const onHead = i % 3 === 0;
    const m = new THREE.Mesh(sharedGeos.sphereLow, foamMat);
    m.scale.setScalar(RAND(0.09, 0.18));
    if (onHead) {
      m.position.set(dir.x * 0.62, 0.08 + dir.y * 0.56, dir.z * 0.58);
      head.add(m);
    } else {
      m.position.set(dir.x * 0.56, dir.y * 0.5, dir.z * 0.64);
      chest.add(m);
    }
    m.visible = false;
    foam.push(m);
  }

  // Mud / dirt smudges
  const dirt: THREE.Mesh[] = [];
  const dirtMat = new THREE.MeshStandardMaterial({ color: 0x5c3c1e, roughness: 0.96, transparent: true, opacity: 0.62 });
  for (let i = 0; i < 10; i++) {
    const dir = new THREE.Vector3(RAND(-1, 1), RAND(-0.2, 1), RAND(-1, 1)).normalize();
    const onHead = i % 3 === 0;
    const m = new THREE.Mesh(sharedGeos.sphereLow, dirtMat);
    m.scale.set(RAND(0.09, 0.17), RAND(0.045, 0.085), RAND(0.09, 0.17));
    if (onHead) {
      m.position.set(dir.x * 0.58, 0.08 + dir.y * 0.52, dir.z * 0.54);
      head.add(m);
    } else {
      m.position.set(dir.x * 0.56, dir.y * 0.48, dir.z * 0.62);
      pelvis.add(m);
    }
    m.visible = false;
    dirt.push(m);
  }

  // Grounded soft contact shadow
  const shadow = new THREE.Mesh(
    sharedGeos.shadowDisc,
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  shadow.position.set(0, 0.028, 0);
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1.48, 1.9, 1);
  root.add(shadow);

  root.scale.setScalar(isKitten ? 0.94 : isWolf ? 1.06 : 1.0);

  return {
    id,
    rig: {
      root,
      spine,
      chest,
      pelvis,
      neck,
      head,
      jaw,
      tongue,
      nose,
      tailSegments,
      legs,
      eyes,
      eyeBalls,
      upperLids,
      lowerLids,
      ears,
      foam,
      dirt,
      shadow,
      collarBell,
    },
    x: 0,
    z: 1,
    yaw: 0,
    yawTarget: 0,
    speed: 0,
    phase: 0,
    lastStepHalf: 0,
    tx: 0,
    tz: 1,
    running: false,
    wait: 2,
    jumpY: 0,
    vy: 0,
    sleepBlend: 0,
    sitBlend: 0,
    bowBlend: 0,
    stretchBlend: 0,
    happyTimer: 0,
    eatTimer: 0,
    mouthTimer: 0,
    wetTimer: 0,
    cuddleTimer: 0,
    foamAmount: 0,
    cooldown: 0,
    sniffTimer: 0,
    landTimer: 0,
    anticipateTimer: 0,
    pendingJumpStrength: 0,
    turnDelta: 0,
    faceAngle: null,
    hold: false,
    hintedSoap: false,
    activeAction: 'none',
    actionTime: 0,
    actionDuration: 0,
    headYawSpring: 0,
    headYawVel: 0,
    headPitchSpring: 0,
    headPitchVel: 0,
    eyeYawSpring: 0,
    eyePitchSpring: 0,
    lookOffsetX: 0,
    lookOffsetY: 0,
    saccadeTimer: 1.4,
    idleSeed: Math.random() * 100,
  };
}

export function triggerPetAction(pet: PetEntity, action: PetAction): void {
  if (action === 'none') {
    pet.activeAction = 'none';
    pet.actionTime = 0;
    pet.actionDuration = 0;
    return;
  }

  pet.activeAction = action;
  pet.actionTime = 0;
  if (action === 'sit') {
    pet.actionDuration = 4.2;
    pet.speed = 0;
    pet.tx = pet.x;
    pet.tz = pet.z;
  } else if (action === 'wave') {
    pet.actionDuration = 2.8;
    pet.faceAngle = 0;
    pet.happyTimer = 1.6;
  } else if (action === 'bow') {
    pet.actionDuration = 2.6;
    pet.happyTimer = 1.8;
  } else if (action === 'stretch') {
    pet.actionDuration = 3.0;
  } else if (action === 'spin') {
    pet.actionDuration = 1.15;
    pet.vy = 6.2;
    pet.happyTimer = 1.4;
  } else if (action === 'roll') {
    pet.actionDuration = 2.2;
    pet.happyTimer = 1.8;
  } else if (action === 'shake') {
    pet.actionDuration = 1.4;
    pet.wetTimer = 1.1;
  } else if (action === 'jump') {
    pet.actionDuration = 1.2;
    // Real crouch anticipation before leaping!
    pet.anticipateTimer = 0.14;
    pet.pendingJumpStrength = 9.0;
    pet.happyTimer = 1.2;
  }
}

export function pickPetTarget(pet: PetEntity, x: number, z: number, run: boolean): void {
  if (pet.roamCenter) {
    const dx = x - pet.roamCenter.x;
    const dz = z - pet.roamCenter.z;
    const d = Math.hypot(dx, dz);
    if (d > pet.roamCenter.radius) {
      pet.tx = pet.roamCenter.x + (dx / d) * pet.roamCenter.radius;
      pet.tz = pet.roamCenter.z + (dz / d) * pet.roamCenter.radius;
    } else {
      pet.tx = x;
      pet.tz = z;
    }
  } else {
    pet.tx = Math.max(-5.5, Math.min(5.5, x));
    pet.tz = Math.max(-3.0, Math.min(3.8, z));
  }
  pet.running = run;
  if (
    pet.activeAction === 'sit' ||
    pet.activeAction === 'wave' ||
    pet.activeAction === 'stretch' ||
    pet.activeAction === 'bow'
  ) {
    pet.activeAction = 'none';
  }
}

export function makePetHop(pet: PetEntity, strength = 7.6): void {
  if (pet.jumpY <= 0.02 && pet.vy <= 0 && pet.anticipateTimer <= 0) {
    pet.anticipateTimer = 0.08;
    pet.pendingJumpStrength = strength;
  }
}

export function updatePetKinematics(
  pet: PetEntity,
  dt: number,
  elapsed: number,
  cursorGround: THREE.Vector3,
  cleanStat: number,
  isSleeping: boolean,
  onFootstep?: (worldX: number, worldZ: number, intense: boolean) => void,
  onLand?: (worldX: number, worldZ: number) => void,
): void {
  const { rig } = pet;
  const isPanda = pet.id === 'boba';
  const isTiger = pet.id === 'taetae';
  const isWolf = pet.id === 'luna';
  const isKitten = pet.id === 'sugar';

  const baseSpineY = isPanda ? 1.02 : isWolf ? 1.18 : isKitten ? 0.96 : 1.06;
  const dx = pet.tx - pet.x;
  const dz = pet.tz - pet.z;
  const dist = Math.hypot(dx, dz);

  // Advance timed trick/action
  if (pet.activeAction !== 'none') {
    pet.actionTime += dt;
    if (pet.actionTime >= pet.actionDuration) {
      pet.activeAction = 'none';
      pet.actionTime = 0;
      pet.actionDuration = 0;
    }
  }

  // Brief anticipation crouch before jumping!
  let anticipateDip = 0;
  if (pet.anticipateTimer > 0) {
    pet.anticipateTimer -= dt;
    anticipateDip = Math.sin(clamp01(pet.anticipateTimer / 0.14) * Math.PI) * 0.22;
    if (pet.anticipateTimer <= 0 && pet.pendingJumpStrength > 0) {
      pet.vy = pet.pendingJumpStrength;
      pet.pendingJumpStrength = 0;
    }
  }

  const actionLocked =
    pet.activeAction === 'sit' ||
    pet.activeAction === 'wave' ||
    pet.activeAction === 'bow' ||
    pet.activeAction === 'stretch' ||
    pet.activeAction === 'roll' ||
    pet.activeAction === 'shake';

  let desiredSpeed = 0;
  if (!pet.hold && !actionLocked && dist > 0.25) {
    // Species-authentic walk/run speeds
    const walkSpd = isPanda ? 1.5 : isTiger ? 1.9 : isWolf ? 2.1 : 1.85;
    const runSpd = isPanda ? 3.9 : isTiger ? 5.2 : isWolf ? 5.5 : 4.8;
    desiredSpeed = pet.running ? runSpd : walkSpd;
    if (dist < 1.5) desiredSpeed = Math.min(desiredSpeed, 0.75 + dist * 0.9);
    pet.yawTarget = Math.atan2(dx, dz);
  } else if (pet.faceAngle !== null) {
    pet.yawTarget = pet.faceAngle;
  }

  pet.speed = smoothDampVal(pet.speed, desiredSpeed, desiredSpeed > pet.speed ? 6.8 : 9.5, dt);

  let spinRoll = 0;
  if (pet.activeAction === 'spin') {
    const p = clamp01(pet.actionTime / Math.max(0.1, pet.actionDuration));
    const eased = 1 - Math.pow(1 - p, 3);
    pet.yaw += dt * Math.PI * 2 * (1.28 - eased * 0.42) * 1.15;
    pet.yawTarget = pet.yaw;
    pet.turnDelta = 0.35;
  } else {
    const diff = wrapAngle(pet.yawTarget - pet.yaw);
    pet.yaw += diff * Math.min(1, dt * (pet.speed > 0.4 ? 8.8 : 5.6));
    pet.turnDelta = diff;
  }

  if (pet.activeAction === 'roll') {
    const p = clamp01(pet.actionTime / Math.max(0.1, pet.actionDuration));
    if (p < 0.12) spinRoll = (p / 0.12) * 0.35;
    else if (p > 0.88) spinRoll = Math.PI * 2 - ((1 - p) / 0.12) * 0.15;
    else spinRoll = 0.35 + ((p - 0.12) / 0.76) * (Math.PI * 2 - 0.5);
  }

  pet.x += Math.sin(pet.yaw) * pet.speed * dt;
  pet.z += Math.cos(pet.yaw) * pet.speed * dt;
  if (pet.roamCenter) {
    const rdx = pet.x - pet.roamCenter.x;
    const rdz = pet.z - pet.roamCenter.z;
    const rd = Math.hypot(rdx, rdz);
    const maxR = pet.roamCenter.radius + 0.35;
    if (rd > maxR) {
      pet.x = pet.roamCenter.x + (rdx / rd) * maxR;
      pet.z = pet.roamCenter.z + (rdz / rd) * maxR;
    }
  } else {
    pet.x = Math.max(-6, Math.min(6, pet.x));
    pet.z = Math.max(-3.8, Math.min(4.0, pet.z));
  }

  // Smooth pose blends
  const wantSit = pet.activeAction === 'sit' || pet.activeAction === 'wave' ? 1 : 0;
  const wantBow = pet.activeAction === 'bow' ? 1 : 0;
  const wantStretch = pet.activeAction === 'stretch' ? 1 : 0;
  const wantSleep = isSleeping && dist < 0.55 ? 1 : 0;

  pet.sitBlend = smoothDampVal(pet.sitBlend, wantSit, 6.2, dt);
  pet.bowBlend = smoothDampVal(pet.bowBlend, wantBow, 7.6, dt);
  pet.stretchBlend = smoothDampVal(pet.stretchBlend, wantStretch, 5.2, dt);
  pet.sleepBlend = smoothDampVal(pet.sleepBlend, wantSleep, 2.8, dt);

  const moveBlend = Math.min(1, pet.speed / 1.4);
  const runBlend = THREE.MathUtils.clamp((pet.speed - 2.3) / 2.2, 0, 1);

  pet.phase += pet.speed * dt * (isPanda ? 3.1 : isKitten ? 3.9 : 3.45) + dt * 0.2;
  if (moveBlend > 0.35 && pet.jumpY <= 0.04) {
    const stepHalf = Math.floor(pet.phase / Math.PI);
    if (stepHalf !== pet.lastStepHalf) {
      pet.lastStepHalf = stepHalf;
      onFootstep?.(pet.x, pet.z, runBlend > 0.45);
    }
  }

  // Jump physics + landing squash
  if (pet.jumpY > 0 || pet.vy > 0) {
    pet.vy -= 24 * dt;
    pet.jumpY += pet.vy * dt;
    if (pet.jumpY <= 0) {
      pet.jumpY = 0;
      pet.vy = 0;
      pet.landTimer = 0.28;
      onLand?.(pet.x, pet.z);
    }
  }
  if (pet.landTimer > 0) pet.landTimer -= dt;

  // Breathing + subtle living idle weight shift
  const breathRate = isSleeping ? 1.25 : runBlend > 0.5 ? 5.2 : 2.3;
  const breath = Math.sin(elapsed * breathRate + pet.idleSeed);
  const idleWeightShift =
    (1 - moveBlend) * (1 - pet.sleepBlend) * Math.sin(elapsed * 0.85 + pet.idleSeed) * 0.045;

  // Wet shake wave propagating head → tail
  let shakeWave = 0;
  if (pet.activeAction === 'shake' || pet.wetTimer > 0) {
    const amp =
      pet.activeAction === 'shake'
        ? Math.sin(clamp01(pet.actionTime / Math.max(0.1, pet.actionDuration)) * Math.PI)
        : 0.45;
    shakeWave = Math.sin(elapsed * 39) * 0.3 * amp;
  }

  // ==================== BIOMECHANICAL S-CURVE LEG ARTICULATION ====================
  const poseSuppress = 1 - Math.max(pet.sleepBlend, pet.sitBlend, pet.bowBlend * 0.88, pet.stretchBlend * 0.88);
  const waveProg = pet.activeAction === 'wave' ? clamp01(pet.actionTime / Math.max(0.1, pet.actionDuration)) : 0;
  const rollKick = pet.activeAction === 'roll' ? Math.sin(elapsed * 15) * 0.7 : 0;

  for (let idx = 0; idx < rig.legs.length; idx++) {
    const leg = rig.legs[idx];
    const trotPhase = (leg.isFront ? 0 : Math.PI) + (leg.side > 0 ? Math.PI : 0);
    const gallopPhase = leg.isFront
      ? leg.side > 0
        ? 0.32
        : 0
      : Math.PI + (leg.side > 0 ? 0.32 : 0);
    const legPhase = pet.phase + THREE.MathUtils.lerp(trotPhase, gallopPhase, runBlend);

    const strideSin = Math.sin(legPhase);
    const liftCos = Math.max(0, Math.cos(legPhase));

    // Resting athletic mammal stance (hind leg naturally holds slight S-curve!)
    let hipX = leg.isFront ? -0.06 : -0.34;
    let hipZ = 0;
    let kneeX = leg.isFront ? 0.14 : 0.78;
    let hockX = -0.58; // Hind ankle angles forward under the body
    let pawX = leg.isFront ? -0.08 : 0.12;

    // Add stride motion
    hipX += strideSin * (0.5 + 0.38 * runBlend) * moveBlend * poseSuppress;
    if (leg.isFront) {
      kneeX += (liftCos * (0.72 + 0.44 * runBlend) + 0.08) * moveBlend * poseSuppress;
      pawX += (-liftCos * 0.42 - strideSin * 0.18) * moveBlend * poseSuppress;
    } else {
      kneeX += -liftCos * (0.48 + 0.35 * runBlend) * moveBlend * poseSuppress;
      hockX += (liftCos * 0.56 - strideSin * 0.25) * moveBlend * poseSuppress;
      pawX += (-liftCos * 0.36) * moveBlend * poseSuppress;
    }

    // Crouch anticipation tuck before leap
    if (anticipateDip > 0.01) {
      const k = anticipateDip / 0.22;
      hipX += leg.isFront ? -0.45 * k : -0.52 * k;
      kneeX += 0.75 * k;
      if (!leg.isFront) hockX -= 0.42 * k;
    }

    // Mid-air joyful tuck/reach
    if (pet.jumpY > 0.08) {
      hipX += leg.isFront ? -0.55 : 0.58;
      kneeX += leg.isFront ? 0.6 : -0.38;
      hockX += -0.25;
    }

    // Sit pose
    if (pet.sitBlend > 0.01) {
      if (leg.isFront) {
        hipX = THREE.MathUtils.lerp(hipX, -0.18, pet.sitBlend);
        kneeX = THREE.MathUtils.lerp(kneeX, 0.12, pet.sitBlend);
        pawX = THREE.MathUtils.lerp(pawX, 0.06, pet.sitBlend);
      } else {
        hipX = THREE.MathUtils.lerp(hipX, -1.25, pet.sitBlend);
        kneeX = THREE.MathUtils.lerp(kneeX, 1.55, pet.sitBlend);
        hockX = THREE.MathUtils.lerp(hockX, -0.55, pet.sitBlend);
        pawX = THREE.MathUtils.lerp(pawX, -0.22, pet.sitBlend);
      }
    }

    // Play bow pose
    if (pet.bowBlend > 0.01) {
      if (leg.isFront) {
        hipX = THREE.MathUtils.lerp(hipX, -1.02, pet.bowBlend);
        kneeX = THREE.MathUtils.lerp(kneeX, 1.42, pet.bowBlend);
        pawX = THREE.MathUtils.lerp(pawX, -0.42, pet.bowBlend);
      } else {
        hipX = THREE.MathUtils.lerp(hipX, -0.18, pet.bowBlend);
        kneeX = THREE.MathUtils.lerp(kneeX, 0.52, pet.bowBlend);
        hockX = THREE.MathUtils.lerp(hockX, -0.45, pet.bowBlend);
      }
    }

    // Full-body cat/dog stretch
    if (pet.stretchBlend > 0.01) {
      const sp = clamp01(pet.actionTime / Math.max(0.1, pet.actionDuration));
      const arch = Math.sin(sp * Math.PI);
      if (leg.isFront) {
        hipX = THREE.MathUtils.lerp(hipX, -1.16 * arch, pet.stretchBlend);
        kneeX = THREE.MathUtils.lerp(kneeX, 0.36 * arch, pet.stretchBlend);
      } else {
        hipX = THREE.MathUtils.lerp(hipX, 0.25 * arch, pet.stretchBlend);
        kneeX = THREE.MathUtils.lerp(kneeX, 0.32 * arch, pet.stretchBlend);
      }
    }

    // Expressive front-paw wave hello
    if (pet.activeAction === 'wave' && leg.isFront && leg.side === 1) {
      const lift = Math.sin(waveProg * Math.PI);
      hipX = -1.68 * lift;
      hipZ = 0.24 * lift + Math.sin(elapsed * 12) * 0.3 * lift;
      kneeX = 0.42 * lift;
      pawX = -0.25 * lift + Math.sin(elapsed * 12 + 0.5) * 0.25 * lift;
    }

    // Cuddle kneading
    if (pet.cuddleTimer > 0 && leg.isFront) {
      const knead = Math.sin(elapsed * 9.5 + (leg.side > 0 ? Math.PI : 0));
      hipX += Math.max(0, knead) * -0.24;
      kneeX += Math.max(0, knead) * 0.34;
    }

    // Playful belly-up roll kicking
    if (pet.activeAction === 'roll') {
      hipX += rollKick * leg.side;
      kneeX += -0.5;
    }

    // Curled sleep tuck
    if (pet.sleepBlend > 0.01) {
      hipX = THREE.MathUtils.lerp(hipX, leg.isFront ? -1.15 : -1.25, pet.sleepBlend);
      kneeX = THREE.MathUtils.lerp(kneeX, 1.55, pet.sleepBlend);
      hockX = THREE.MathUtils.lerp(hockX, -0.55, pet.sleepBlend);
      pawX = THREE.MathUtils.lerp(pawX, -0.35, pet.sleepBlend);
    }

    leg.hip.rotation.x = smoothDampVal(leg.hip.rotation.x, hipX, 14, dt);
    leg.hip.rotation.z = smoothDampVal(leg.hip.rotation.z, hipZ, 14, dt);
    leg.knee.rotation.x = smoothDampVal(leg.knee.rotation.x, kneeX, 16, dt);
    if (leg.hock) leg.hock.rotation.x = smoothDampVal(leg.hock.rotation.x, hockX, 16, dt);
    leg.paw.rotation.x = smoothDampVal(leg.paw.rotation.x, pawX, 16, dt);
  }

  // ==================== SPINE, BREATHING, WEIGHT SHIFT & LANDING SQUASH ====================
  const stretchFactor =
    pet.jumpY > 0
      ? 1 + Math.min(0.12, Math.abs(pet.vy) * 0.013)
      : pet.landTimer > 0
        ? 1 - 0.15 * (pet.landTimer / 0.28)
        : anticipateDip > 0
          ? 1 - anticipateDip * 0.45
          : 1;

  const pandaWaddle = isPanda ? Math.sin(pet.phase) * 0.07 * moveBlend : 0;
  const tigerProwl = isTiger && moveBlend > 0.2 && runBlend < 0.35 ? -0.1 : 0;
  const gallopBounce = Math.abs(Math.sin(pet.phase)) * (isKitten ? 0.12 : 0.09) * moveBlend * (1 + runBlend * 0.85);
  const sitDrop = pet.sitBlend * 0.26;
  const sleepDrop = pet.sleepBlend * 0.52;
  const rollDrop =
    pet.activeAction === 'roll'
      ? Math.sin(clamp01(pet.actionTime / Math.max(0.1, pet.actionDuration)) * Math.PI) * 0.34
      : 0;

  rig.root.position.set(pet.x + idleWeightShift * 0.4, pet.jumpY - sleepDrop - sitDrop - rollDrop - anticipateDip * 0.55, pet.z);
  rig.root.rotation.y = pet.yaw;

  const spPitch =
    -0.05 * moveBlend -
    0.1 * runBlend * Math.cos(pet.phase) +
    (pet.jumpY > 0 ? -pet.vy * 0.025 : 0) -
    pet.sitBlend * 0.5 +
    pet.bowBlend * 0.42 +
    pet.stretchBlend * 0.32 * Math.sin(clamp01(pet.actionTime / Math.max(0.1, pet.actionDuration)) * Math.PI);

  rig.spine.position.y = baseSpineY + gallopBounce + tigerProwl - pet.bowBlend * 0.12;
  rig.spine.rotation.x = smoothDampVal(rig.spine.rotation.x, spPitch, 10, dt);
  rig.spine.rotation.z = smoothDampVal(
    rig.spine.rotation.z,
    -pet.turnDelta * 0.24 * moveBlend + Math.sin(pet.phase) * 0.04 * moveBlend + pandaWaddle + idleWeightShift + shakeWave * 0.72 + spinRoll,
    14,
    dt,
  );
  rig.spine.scale.set(1 / Math.sqrt(stretchFactor), stretchFactor * (1 - 0.12 * pet.sleepBlend), 1 / Math.sqrt(stretchFactor));

  const chestScale = 1 + breath * (isSleeping ? 0.05 : 0.026);
  rig.chest.scale.set(chestScale, chestScale, 1 + breath * 0.016);
  rig.chest.position.y =
    0.03 +
    breath * 0.015 +
    Math.sin(pet.phase) * 0.022 * moveBlend -
    pet.bowBlend * 0.24 -
    pet.stretchBlend * 0.22 * Math.sin(clamp01(pet.actionTime / Math.max(0.1, pet.actionDuration)) * Math.PI);
  rig.chest.rotation.z = shakeWave;
  rig.pelvis.rotation.z = -shakeWave * 0.65;
  rig.pelvis.position.y =
    pet.bowBlend * 0.2 + pet.stretchBlend * 0.15 * Math.sin(clamp01(pet.actionTime / Math.max(0.1, pet.actionDuration)) * Math.PI);

  // ==================== EYES LEAD THE HEAD! (REAL ANIMAL GAZE TRACKING) ====================
  pet.saccadeTimer -= dt;
  if (pet.saccadeTimer <= 0) {
    pet.saccadeTimer = RAND(1.1, 3.1);
    pet.lookOffsetX = RAND(-0.22, 0.22);
    pet.lookOffsetY = RAND(-0.1, 0.12);
  }

  const lookAngle = wrapAngle(Math.atan2(cursorGround.x - pet.x, cursorGround.z - pet.z) - pet.yaw);
  const trackYaw =
    Math.abs(lookAngle) < 2.2 && !isSleeping ? Math.max(-0.78, Math.min(0.78, lookAngle)) : pet.lookOffsetX;

  // Eyeballs snap faster toward gaze target (creates uncanny living intelligence!)
  const desiredEyeYaw = Math.max(-0.34, Math.min(0.34, trackYaw * 0.55));
  const desiredEyePitch = Math.max(-0.24, Math.min(0.24, pet.lookOffsetY * 0.7));
  pet.eyeYawSpring = smoothDampVal(pet.eyeYawSpring, desiredEyeYaw, 24, dt);
  pet.eyePitchSpring = smoothDampVal(pet.eyePitchSpring, desiredEyePitch, 24, dt);
  rig.eyeBalls.forEach((eb) => {
    eb.rotation.y = pet.eyeYawSpring;
    eb.rotation.x = pet.eyePitchSpring;
  });

  // Neck & Head follow behind with soft spring-damper inertia
  const targetNeckYaw = trackYaw * 0.36;
  const targetHeadYaw = trackYaw * 0.64 + (pet.activeAction === 'wave' ? Math.sin(elapsed * 4) * 0.14 : 0);
  pet.headYawVel += ((targetHeadYaw - pet.headYawSpring) * 62 - pet.headYawVel * 9.2) * dt;
  pet.headYawSpring += pet.headYawVel * dt;

  let targetHeadPitch = pet.lookOffsetY - spPitch * 0.58 + Math.sin(elapsed * 1.1 + pet.idleSeed) * 0.032 + pet.sleepBlend * 0.52;
  if (pet.eatTimer > 0) targetHeadPitch += 0.4 + Math.sin(elapsed * 14) * 0.14;
  if (pet.sniffTimer > 0) targetHeadPitch += 0.48 + Math.sin(elapsed * 12) * 0.09;
  if (pet.cuddleTimer > 0) targetHeadPitch -= 0.16;

  pet.headPitchVel += ((targetHeadPitch - pet.headPitchSpring) * 68 - pet.headPitchVel * 10.2) * dt;
  pet.headPitchSpring += pet.headPitchVel * dt;

  rig.neck.rotation.y = smoothDampVal(rig.neck.rotation.y, targetNeckYaw, 8.5, dt);
  rig.neck.rotation.x = smoothDampVal(rig.neck.rotation.x, pet.sitBlend * 0.25 + pet.bowBlend * -0.38 + (pet.eatTimer > 0 ? 0.22 : 0), 8, dt);

  const curiousTilt =
    pet.activeAction === 'wave'
      ? 0.2
      : isPanda
        ? Math.sin(elapsed * 0.75 + pet.idleSeed) * 0.11
        : Math.sin(elapsed * 0.9 + pet.idleSeed) * 0.055;

  rig.head.rotation.y = pet.headYawSpring;
  rig.head.rotation.x = pet.headPitchSpring;
  rig.head.rotation.z = smoothDampVal(
    rig.head.rotation.z,
    curiousTilt + (pet.happyTimer > 0 ? Math.sin(elapsed * 9) * 0.1 : 0) + shakeWave * 1.4,
    14,
    dt,
  );

  // Subtle living nose twitch when sniffing or awake
  const twitchAmt = pet.sniffTimer > 0 ? 0.03 : 0.008;
  rig.nose.position.y = -0.035 + Math.sin(elapsed * (pet.sniffTimer > 0 ? 22 : 4.5)) * twitchAmt;

  // Articulated jaw chomp, happy pant, tongue peek
  const mouthOpen = pet.eatTimer > 0 || pet.mouthTimer > 0 || pet.happyTimer > 0.35;
  const jawTarget =
    pet.eatTimer > 0
      ? 0.24 + Math.abs(Math.sin(elapsed * 13)) * 0.32
      : pet.happyTimer > 0.35
        ? 0.17 + Math.abs(Math.sin(elapsed * 8.5)) * 0.08
        : pet.mouthTimer > 0
          ? 0.22
          : 0.02;
  rig.jaw.rotation.x = smoothDampVal(rig.jaw.rotation.x, jawTarget, 18, dt);
  rig.tongue.visible = mouthOpen && !isSleeping;
  if (rig.tongue.visible) {
    rig.tongue.position.z = (isWolf ? 0.25 : 0.16) + Math.sin(elapsed * 9.5) * 0.025;
  }

  // ==================== FLOWING SEAMLESS TAIL WAVE ====================
  const tailSpeed =
    pet.happyTimer > 0 || pet.bowBlend > 0.3
      ? isKitten
        ? 11
        : 14
      : isSleeping
        ? 1.0
        : moveBlend > 0.3
          ? 8.4
          : 3.1;
  const tailAmp = pet.happyTimer > 0 || pet.bowBlend > 0.3 ? 0.4 : isSleeping ? 0.04 : 0.18;

  rig.tailSegments.forEach((seg, idx) => {
    const wave = Math.sin(elapsed * tailSpeed - idx * 0.72 + pet.idleSeed) * tailAmp * (1 + idx * 0.12);
    seg.rotation.y = wave + shakeWave * 0.65;
    // Kitten holds an adorable high upright question-mark curve!
    const basePitch = isKitten ? (idx < 3 ? 0.38 : -0.18) : isWolf ? -0.1 : isTiger ? 0.08 : 0.06;
    seg.rotation.x =
      basePitch +
      Math.cos(elapsed * (tailSpeed * 0.48) - idx * 0.5) * 0.06 -
      runBlend * 0.14 +
      pet.sitBlend * 0.08;
  });

  // ==================== EXPRESSIVE SWIVEL EARS ====================
  rig.ears.forEach((ear, idx) => {
    const baseZ = (ear.userData.baseRotZ as number) || 0;
    const flick = Math.sin(elapsed * 0.55 + idx * 4.7 + pet.idleSeed) > 0.96 ? 0.34 : 0;
    const happyPerk = pet.happyTimer > 0 || pet.bowBlend > 0.3 ? -0.14 * (idx === 0 ? -1 : 1) : 0;
    const sleepFlatten = pet.sleepBlend * (idx === 0 ? -0.36 : 0.36);
    const targetZ = baseZ + Math.sin(elapsed * 1.8 + idx * 2) * 0.05 + happyPerk + sleepFlatten + flick + shakeWave * 1.1;
    ear.rotation.z = smoothDampVal(ear.rotation.z, targetZ, 16, dt);
    ear.rotation.x = smoothDampVal(ear.rotation.x, pet.cuddleTimer > 0 ? -0.28 : pet.sniffTimer > 0 ? 0.22 : 0, 11, dt);
    ear.rotation.y = smoothDampVal(ear.rotation.y, trackYaw * 0.16, 10, dt);
  });

  // ==================== DUAL UPPER + LOWER EYELIDS (SMILING SQUINT & BLINK!) ====================
  const isBlinking = ((elapsed + pet.idleSeed) * 1000) % 3800 < 135;
  const happySquint = pet.happyTimer > 0.38 || pet.cuddleTimer > 0;
  const targetUpperX = pet.sleepBlend > 0.45 || isBlinking ? 0.06 : happySquint ? -0.68 : -1.38;
  const targetLowerX = pet.sleepBlend > 0.45 ? 0.12 : happySquint ? 0.22 : 0.72;
  rig.upperLids.forEach((lid) => {
    lid.rotation.x = smoothDampVal(lid.rotation.x, targetUpperX, 24, dt);
  });
  rig.lowerLids.forEach((lid) => {
    lid.rotation.x = smoothDampVal(lid.rotation.x, targetLowerX, 18, dt);
  });

  if (rig.collarBell) {
    rig.collarBell.rotation.z = Math.sin(pet.phase * 1.5) * 0.25 * moveBlend + shakeWave;
  }

  // Soap foam & dirt
  const foamCount = Math.floor(pet.foamAmount * rig.foam.length);
  rig.foam.forEach((f, i) => {
    f.visible = i < foamCount;
    if (f.visible) f.scale.setScalar(0.12 + Math.sin(elapsed * 3 + i) * 0.018);
  });
  const dirtCount = Math.ceil((100 - cleanStat) / 10);
  rig.dirt.forEach((d, i) => {
    d.visible = i < dirtCount && pet.foamAmount < 0.26;
  });

  // Grounded contact shadow
  const shFactor = Math.max(0.48, 1 - 0.16 * pet.jumpY);
  rig.shadow.scale.set(1.48 * shFactor, 1.9 * shFactor, 1);
  rig.shadow.position.y = 0.028 - (pet.jumpY - sleepDrop - sitDrop - rollDrop - anticipateDip * 0.55);
}
