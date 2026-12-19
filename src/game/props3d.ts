import * as THREE from 'three';
import type { PetId } from './types';
import type { TextureLibrary } from './textures';

const shared = {
  sphere: new THREE.SphereGeometry(1, 18, 14),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  cone: new THREE.ConeGeometry(1, 1, 12),
  torus: new THREE.TorusGeometry(1, 0.16, 10, 24),
  box: new THREE.BoxGeometry(1, 1, 1),
  ico: new THREE.IcosahedronGeometry(1, 1),
};

function add(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number],
  parent: THREE.Object3D,
  scale?: [number, number, number],
  rot?: [number, number, number],
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function createFoodMesh(foodId: string, textures: TextureLibrary): THREE.Group {
  const g = new THREE.Group();

  if (foodId === 'bamboo') {
    const stalkMat = new THREE.MeshStandardMaterial({ map: textures.bamboo, roughness: 0.55 });
    add(shared.cyl, stalkMat, [0, 0, 0], g, [0.11, 0.92, 0.11], [0, 0, 0.35]);
    add(shared.cyl, stalkMat, [0.16, -0.08, 0.08], g, [0.09, 0.72, 0.09], [0.1, 0, 0.5]);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4ca848, roughness: 0.65 });
    add(shared.sphere, leafMat, [0.22, 0.38, 0.05], g, [0.24, 0.04, 0.09], [0, 0.4, 0.5]);
    add(shared.sphere, leafMat, [-0.12, 0.3, -0.04], g, [0.22, 0.04, 0.08], [0, -0.3, -0.6]);
  } else if (foodId === 'apple') {
    const appleMat = new THREE.MeshPhysicalMaterial({
      color: 0xd92638,
      roughness: 0.22,
      clearcoat: 0.85,
      clearcoatRoughness: 0.15,
    });
    add(shared.sphere, appleMat, [0, 0, 0], g, [0.34, 0.31, 0.34]);
    add(shared.cyl, new THREE.MeshStandardMaterial({ color: 0x5c381f, roughness: 0.85 }), [0, 0.32, 0], g, [0.03, 0.18, 0.03], [0, 0, 0.2]);
    add(shared.sphere, new THREE.MeshStandardMaterial({ color: 0x4a9e42, roughness: 0.6 }), [0.13, 0.36, 0], g, [0.14, 0.03, 0.07], [0, 0, 0.4]);
  } else if (foodId === 'carrot') {
    add(shared.cone, new THREE.MeshStandardMaterial({ color: 0xf47b20, roughness: 0.62 }), [0, -0.04, 0], g, [0.18, 0.78, 0.18], [Math.PI, 0, 0.25]);
    const topMat = new THREE.MeshStandardMaterial({ color: 0x3f9840, roughness: 0.75 });
    for (const a of [-0.4, 0, 0.4]) {
      add(shared.cone, topMat, [-0.09 + a * 0.1, 0.42, 0], g, [0.05, 0.28, 0.05], [0, 0, a]);
    }
  } else if (foodId === 'meat' || foodId === 'poultry' || foodId === 'chicken') {
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xf4ead8, roughness: 0.65 });
    const meatMat = new THREE.MeshPhysicalMaterial({
      color: foodId === 'meat' ? 0x9c3b28 : 0xc97b38,
      roughness: 0.42,
      clearcoat: 0.35,
    });
    add(shared.cyl, boneMat, [-0.22, 0, 0], g, [0.07, 0.68, 0.07], [0, 0, Math.PI / 2]);
    add(shared.sphere, boneMat, [-0.55, 0.06, 0], g, [0.09, 0.09, 0.09]);
    add(shared.sphere, boneMat, [-0.55, -0.06, 0], g, [0.09, 0.09, 0.09]);
    add(shared.sphere, meatMat, [0.16, 0, 0], g, [0.34, 0.26, 0.24]);
  } else if (foodId === 'steak' || foodId === 'venison') {
    const steakMat = new THREE.MeshPhysicalMaterial({
      color: foodId === 'venison' ? 0x8a282e : 0xa3322a,
      roughness: 0.46,
      clearcoat: 0.3,
    });
    const fatMat = new THREE.MeshStandardMaterial({ color: 0xf6dfd4, roughness: 0.65 });
    add(shared.cyl, steakMat, [0, 0, 0], g, [0.36, 0.18, 0.28], [Math.PI * 0.2, 0, 0.1]);
    add(shared.sphere, fatMat, [0.08, 0.02, 0.09], g, [0.14, 0.08, 0.07]);
  } else if (foodId === 'fish' || foodId === 'salmon') {
    const fishMat = new THREE.MeshPhysicalMaterial({
      color: foodId === 'salmon' ? 0xf27d62 : 0x7cb5dc,
      roughness: 0.24,
      metalness: 0.35,
      clearcoat: 0.8,
    });
    add(shared.sphere, fishMat, [0, 0, 0], g, [0.42, 0.18, 0.11]);
    add(shared.cone, fishMat, [-0.45, 0, 0], g, [0.16, 0.28, 0.06], [0, 0, -Math.PI / 2]);
    add(shared.cone, fishMat, [0.02, 0.2, 0], g, [0.1, 0.18, 0.04], [0, 0, 0.3]);
    add(shared.sphere, new THREE.MeshBasicMaterial({ color: 0x111111 }), [0.28, 0.05, 0.09], g, [0.035, 0.035, 0.02]);
  } else if (foodId === 'milk') {
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.15,
      clearcoat: 1.0,
    });
    add(shared.cyl, glassMat, [0, -0.05, 0], g, [0.2, 0.56, 0.2]);
    add(shared.cyl, glassMat, [0, 0.3, 0], g, [0.11, 0.2, 0.11]);
    add(shared.cyl, new THREE.MeshStandardMaterial({ color: 0x5ea6e8, roughness: 0.4 }), [0, 0.42, 0], g, [0.12, 0.08, 0.12]);
  }

  g.scale.setScalar(1.15);
  return g;
}

export function createToyMesh(petId: PetId): THREE.Group {
  const g = new THREE.Group();

  if (petId === 'boba') {
    // Fuzzy tennis ball with white seam
    add(
      shared.sphere,
      new THREE.MeshPhysicalMaterial({
        color: 0xc2e635,
        roughness: 0.88,
        sheen: 0.8,
        sheenColor: new THREE.Color(0xeefca0),
      }),
      [0, 0, 0],
      g,
      [0.44, 0.44, 0.44],
    );
    add(
      shared.torus,
      new THREE.MeshStandardMaterial({ color: 0xfefefe, roughness: 0.7 }),
      [0, 0, 0],
      g,
      [0.44, 0.44, 0.44],
      [0.5, 0.6, 0],
    );
  } else if (petId === 'taetae') {
    // Soccer ball
    add(
      shared.sphere,
      new THREE.MeshPhysicalMaterial({ color: 0xf8f8f6, roughness: 0.36, clearcoat: 0.45 }),
      [0, 0, 0],
      g,
      [0.46, 0.46, 0.46],
    );
    const patchMat = new THREE.MeshStandardMaterial({ color: 0x1e2028, roughness: 0.55 });
    const dirs: [number, number, number][] = [
      [0, 1, 0],
      [0, -1, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    dirs.forEach(([x, y, z]) => {
      add(shared.sphere, patchMat, [x * 0.4, y * 0.4, z * 0.4], g, [0.16, 0.16, 0.16]);
    });
  } else if (petId === 'luna') {
    // Sculpted chew bone
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xf2e9dc, roughness: 0.58 });
    add(shared.cyl, boneMat, [0, 0, 0], g, [0.13, 0.78, 0.13], [0, 0, Math.PI / 2]);
    for (const sx of [-0.4, 0.4]) {
      for (const sy of [-0.11, 0.11]) {
        add(shared.sphere, boneMat, [sx, sy, 0], g, [0.15, 0.15, 0.14]);
      }
    }
  } else {
    // Pink yarn ball with wound coils
    const yarnMat = new THREE.MeshPhysicalMaterial({
      color: 0xf272b2,
      roughness: 0.9,
      sheen: 0.9,
      sheenColor: new THREE.Color(0xffcae4),
    });
    add(shared.sphere, yarnMat, [0, 0, 0], g, [0.4, 0.4, 0.4]);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xd94890, roughness: 0.88 });
    add(shared.torus, bandMat, [0, 0, 0], g, [0.4, 0.4, 0.35], [0.4, 0.3, 0]);
    add(shared.torus, bandMat, [0, 0, 0], g, [0.4, 0.4, 0.35], [-0.9, 0.5, 0.4]);
    add(shared.torus, bandMat, [0, 0, 0], g, [0.4, 0.4, 0.35], [0.2, 1.2, 0.7]);
  }

  return g;
}

export function createBathToolMesh(kind: 'sponge' | 'shower'): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'sponge') {
    const spongeMat = new THREE.MeshStandardMaterial({
      color: 0xf7d84c,
      roughness: 0.94,
    });
    add(shared.box, spongeMat, [0, 0, 0], g, [0.85, 0.42, 0.52]);
    // Soft green scrub layer
    add(
      shared.box,
      new THREE.MeshStandardMaterial({ color: 0x3b9c56, roughness: 0.98 }),
      [0, -0.22, 0],
      g,
      [0.86, 0.1, 0.53],
    );
    // Tiny bubbly suds on sponge
    const sudMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, clearcoat: 1 });
    for (let i = 0; i < 6; i++) {
      add(shared.sphere, sudMat, [-0.28 + i * 0.11, 0.24, (i % 2 === 0 ? 1 : -1) * 0.12], g, [0.1, 0.08, 0.1]);
    }
    g.rotation.set(0.35, -0.3, 0.12);
  } else {
    const chrome = new THREE.MeshStandardMaterial({
      color: 0xd8e0e8,
      metalness: 0.92,
      roughness: 0.18,
    });
    add(shared.cyl, chrome, [0, 0.38, 0.28], g, [0.075, 0.85, 0.075], [0.7, 0, 0]);
    add(shared.cone, chrome, [0, -0.05, -0.08], g, [0.42, 0.36, 0.42], [0.2, 0, 0]);
    add(
      shared.cyl,
      new THREE.MeshStandardMaterial({ color: 0x7ac5f0, roughness: 0.25 }),
      [0, -0.22, -0.1],
      g,
      [0.37, 0.05, 0.37],
      [0.2, 0, 0],
    );
  }
  return g;
}
