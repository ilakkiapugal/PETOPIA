import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PetopiaAudio } from './audio';
import {
  createPetEntity,
  makePetHop,
  pickPetTarget,
  triggerPetAction,
  updatePetKinematics,
  type PetEntity,
} from './pets';
import { createBathToolMesh, createFoodMesh, createToyMesh } from './props3d';
import { createTextureLibrary, type TextureLibrary } from './textures';
import {
  clampStats,
  loadSaveState,
  persistSaveState,
  PET_ORDER,
  PETS,
  type BathTool,
  type GameHudSnapshot,
  type InteractionMode,
  type PetAction,
  type PetId,
  type SaveState,
  type SceneId,
} from './types';
import { buildWorld, HOME_PET_SPOTS, type WorldBundle } from './worlds';

interface FxParticle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  gravity?: number;
}

interface RippleRing {
  mesh: THREE.Mesh;
  life: number;
}

interface FoodItem {
  group: THREE.Group;
  value: number;
  label: string;
  isFav: boolean;
  home: THREE.Vector3;
  active: boolean;
  respawnTimer: number;
  bobPhase: number;
}

interface ToyBall {
  group: THREE.Group;
  shadow: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  held: boolean;
}

interface MagicOrb {
  group: THREE.Group;
  gold: boolean;
  vel: THREE.Vector3;
  phase: number;
  life: number;
}

interface WaterDrops {
  positions: Float32Array;
  geo: THREE.BufferGeometry;
  index: number;
  count: number;
}

const RAND = (a: number, b: number) => a + Math.random() * (b - a);

// Pre-allocated scratch helpers to keep the render loop allocation-free
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _planeZ = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

export class PetopiaEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: GameHudSnapshot) => void;

  private renderer: THREE.WebGLRenderer | null = null;
  private camera: THREE.PerspectiveCamera;
  private textures: TextureLibrary | null = null;
  private envMap: THREE.Texture | null = null;
  private audio = new PetopiaAudio();
  private isSoftwareGl = false;

  private save: SaveState;
  private worlds: Partial<Record<SceneId, WorldBundle>> = {};
  private pets: Partial<Record<PetId, PetEntity>> = {};

  private sceneId: SceneId = 'home';
  private activeWorld: WorldBundle | null = null;
  private activePet: PetEntity | null = null;
  private homePets: PetEntity[] = [];
  private prevHoveredPortal: PetId | null = null;
  private mode: InteractionMode = 'idle';
  private bathTool: BathTool = 'sponge';
  private soaped = false;
  private fading = false;

  private extras: THREE.Object3D[] = [];
  private foodItems: FoodItem[] = [];
  private toolGroup: THREE.Group | null = null;
  private drops: WaterDrops | null = null;
  private toyBall: ToyBall | null = null;
  private magicGame: {
    timeLeft: number;
    score: number;
    spawnTimer: number;
    orbs: MagicOrb[];
  } | null = null;

  private fxs: FxParticle[] = [];
  private ripples: RippleRing[] = [];
  private draggedFood: FoodItem | null = null;
  private hoveredPortal: PetId | null = null;

  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2(0, 0);
  private pointerDown = false;
  private pointerButton = 0;
  private lastNdcX = 0;
  private lastNdcY = 0;
  private cursorGround = new THREE.Vector3(0, 0, 5);

  private orbitYaw = 0;
  private orbitPitch = 0;
  private zoomOffset = 0;
  private exposure = 1.06;
  private camShake = 0;

  private message = '';
  private messageTimer = 0;
  private webglError: string | null = null;

  private elapsed = 0;
  private lastTime = 0;
  private frameId = 0;
  private timeoutId = 0;
  private disposed = false;
  private decayTimer = 0;
  private hudTimer = 0;
  private transitionTimer = 0;
  private lastActionReported: PetAction = 'none';

  private resizeObserver: ResizeObserver | null = null;
  private sharedSphere = new THREE.SphereGeometry(1, 18, 14);
  private sharedBox = new THREE.BoxGeometry(1, 1, 1);
  private sharedShadowCircle = new THREE.CircleGeometry(0.45, 20);
  private sharedRippleGeo = new THREE.RingGeometry(0.28, 0.38, 28);

  constructor(container: HTMLElement, onSnapshot: (snap: GameHudSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.save = loadSaveState();

    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 300);
    this.initRenderer();
  }

  private initRenderer(): void {
    this.isSoftwareGl = detectSoftwareWebGL();
    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = this.exposure;
      renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = !this.isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const dom = renderer.domElement;
      dom.style.display = 'block';
      dom.style.width = '100%';
      dom.style.height = '100%';
      dom.style.touchAction = 'none';
      this.container.appendChild(dom);
      this.renderer = renderer;

      const pmrem = new THREE.PMREMGenerator(renderer);
      this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();

      this.textures = createTextureLibrary(renderer.capabilities.getMaxAnisotropy());

      dom.addEventListener('webglcontextlost', this.handleContextLost, false);
      dom.addEventListener('webglcontextrestored', this.handleContextRestored, false);
      dom.addEventListener('pointerdown', this.handlePointerDown);
      dom.addEventListener('pointermove', this.handlePointerMove);
      window.addEventListener('pointerup', this.handlePointerUp);
      dom.addEventListener('wheel', this.handleWheel, { passive: false });
      dom.addEventListener('contextmenu', this.handleContextMenu);

      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
      this.handleResize();

      this.enterScene('home');

      if (!this.isSoftwareGl && this.activeWorld) {
        renderer.compile(this.activeWorld.scene, this.camera);
      }

      this.decayTimer = window.setInterval(() => {
        for (const id of PET_ORDER) {
          const p = this.save.pets[id];
          p.hun -= 0.45;
          p.hap -= 0.25;
          p.ene -= 0.25;
          p.cle -= 0.25;
          clampStats(p);
        }
        this.save.u.secs += 4;
        persistSaveState(this.save);
        this.emitSnapshot();
      }, 4000);

      this.lastTime = performance.now();
      this.tick();
    } catch {
      this.webglError =
        'WebGL could not be initialized on this device. Please enable hardware acceleration or use a modern browser.';
      this.emitSnapshot();
    }
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.webglError = '3D graphics context paused. Restoring...';
    this.emitSnapshot();
  };

  private handleContextRestored = (): void => {
    this.webglError = null;
    this.emitSnapshot();
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleResize(): void {
    if (!this.renderer) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private scheduleNextFrame(): void {
    if (this.disposed || !this.renderer) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            this.timeoutId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.timeoutId = window.setTimeout(() => this.tick(), 65);
          }
        };
        this.timeoutId = window.setTimeout(poll, 5);
        return;
      }
      this.timeoutId = window.setTimeout(() => this.tick(), 80);
      return;
    }
    this.frameId = window.requestAnimationFrame(() => this.tick());
  }

  private getDustColor(): number {
    if (this.sceneId === 'luna') return 0x8ea8d8;
    if (this.sceneId === 'sugar') return 0xc2d8ee;
    if (this.sceneId === 'boba') return 0xd2e8b8;
    return 0xc6d8a8;
  }

  private tick(): void {
    if (this.disposed || !this.renderer) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    if (this.activeWorld) {
      this.activeWorld.update(this.elapsed, dt, this.hoveredPortal);

      if (this.sceneId === 'home' && this.homePets.length > 0) {
        this.updateHomePets(dt);
      } else if (this.activePet && this.sceneId !== 'home') {
        this.updateBrain(dt);
        // Smart gaze target: eagerly track dragged food or bouncing toy, else follow cursor!
        const gazeTarget = this.draggedFood
          ? this.draggedFood.group.position
          : this.mode === 'play' && this.toyBall
            ? this.toyBall.pos
            : this.cursorGround;

        updatePetKinematics(
          this.activePet,
          dt,
          this.elapsed,
          gazeTarget,
          this.save.pets[this.sceneId].cle,
          this.mode === 'sleep',
          (wx, wz, intense) => {
            const dustCol = this.getDustColor();
            this.spawnFx(_vecB.set(wx, 0.14, wz), intense ? 3 : 1, dustCol, undefined, 0.45, -1.5);
          },
          (wx, wz) => {
            this.camShake = Math.min(0.16, this.camShake + 0.08);
            this.spawnFx(_vecB.set(wx, 0.18, wz), 5, this.getDustColor(), undefined, 0.6, -2.5);
          },
        );

        // Subtle cold breath vapor puffs exhaled from Luna's nose in the snowy Moonlight Kingdom
        if (this.sceneId === 'luna' && Math.sin(this.elapsed * 2.3 + this.activePet.idleSeed) > 0.94 && Math.random() < 0.25) {
          this.activePet.rig.nose.getWorldPosition(_vecB);
          this.spawnFx(_vecB, 1, 0xe8f4ff, undefined, 0.36, 0.3);
        }

        if (this.activePet.activeAction !== this.lastActionReported) {
          this.lastActionReported = this.activePet.activeAction;
          this.emitSnapshot();
        }
      }

      // Gentle floating bob on resting food items
      for (const fi of this.foodItems) {
        if (fi.active && fi !== this.draggedFood) {
          fi.group.rotation.y += dt * 0.7;
          fi.group.position.y = fi.home.y + Math.sin(this.elapsed * 2.4 + fi.bobPhase) * 0.06;
        }
      }

      // Update floating FX particles
      for (let i = this.fxs.length - 1; i >= 0; i--) {
        const f = this.fxs[i];
        if (f.gravity) f.vel.y += f.gravity * dt;
        f.sprite.position.addScaledVector(f.vel, dt);
        f.vel.multiplyScalar(0.96);
        f.life -= dt * 1.05;
        (f.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, f.life);
        if (f.life <= 0) {
          f.sprite.parent?.remove(f.sprite);
          f.sprite.material.dispose();
          this.fxs.splice(i, 1);
        }
      }

      // Update ground ripples
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.life -= dt * 1.8;
        const sc = 1 + (1 - r.life) * 2.4;
        r.mesh.scale.set(sc, sc, 1);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, r.life * 0.7);
        if (r.life <= 0) {
          r.mesh.parent?.remove(r.mesh);
          (r.mesh.material as THREE.Material).dispose();
          this.ripples.splice(i, 1);
        }
      }

      // Smooth exponential camera damping + mode framing + subtle landing shake
      const basePos = this.activeWorld.camPos;
      const baseLook = this.activeWorld.camLook;
      let modeZoom = 0;
      let modeHeight = 0;
      if (this.sceneId !== 'home') {
        if (this.mode === 'feed' || this.mode === 'bathe') {
          modeZoom = -1.4;
          modeHeight = -0.3;
        } else if (this.mode === 'sleep') {
          modeZoom = -1.8;
          modeHeight = -0.55;
        } else if (this.mode === 'game' || this.mode === 'play') {
          modeZoom = 0.8;
          modeHeight = 0.35;
        }
      }

      const dist = Math.max(5.2, Math.min(18, basePos.z - baseLook.z + modeZoom + this.zoomOffset));
      const yaw = this.orbitYaw + (this.ndc.x || 0) * (this.sceneId === 'home' ? 0.08 : 0.14);
      const pitchOff = this.orbitPitch + (this.ndc.y || 0) * 0.06;

      _camTargetLook.copy(baseLook);
      if (this.activePet && this.sceneId !== 'home') {
        _camTargetLook.x = THREE.MathUtils.lerp(baseLook.x, this.activePet.x * 0.42, 0.65);
        _camTargetLook.y = baseLook.y + this.activePet.jumpY * 0.25;
      }

      this.camShake *= Math.exp(-12 * dt);
      const shakeX = Math.sin(this.elapsed * 48) * this.camShake;
      const shakeY = Math.cos(this.elapsed * 42) * this.camShake;

      _camTargetPos.set(
        _camTargetLook.x + Math.sin(yaw) * dist + shakeX,
        Math.max(1.4, basePos.y + modeHeight + pitchOff * 2.2 + shakeY),
        _camTargetLook.z + Math.cos(yaw) * dist,
      );

      const damp = 1 - Math.exp(-4.8 * dt);
      this.camera.position.lerp(_camTargetPos, damp);
      this.camera.lookAt(_camTargetLook);

      const targetExposure = this.mode === 'sleep' ? 0.54 : 1.08;
      this.exposure += (targetExposure - this.exposure) * Math.min(1, dt * 2.4);
      this.renderer.toneMappingExposure = this.exposure;

      if (this.messageTimer > 0) {
        this.messageTimer -= dt;
        if (this.messageTimer <= 0) {
          this.message = '';
          this.emitSnapshot();
        }
      }

      this.hudTimer += dt;
      if (this.hudTimer >= 0.15 && (this.magicGame || this.mode === 'sleep' || this.mode === 'bathe')) {
        this.hudTimer = 0;
        this.emitSnapshot();
      }

      this.renderer.render(this.activeWorld.scene, this.camera);
    }

    this.scheduleNextFrame();
  }

  /* ==================== PUBLIC UI ACTIONS ==================== */

  public goToScene(target: SceneId): void {
    this.audio.init(target);
    if (this.sceneId === target && this.activeWorld) return;
    this.audio.sfx(88, 0.4, 'sine', 0.1);
    this.fading = true;
    this.emitSnapshot();

    window.clearTimeout(this.transitionTimer);
    this.transitionTimer = window.setTimeout(() => {
      this.enterScene(target);
    }, 320);
  }

  public triggerAction(action: PetAction): void {
    this.audio.init(this.sceneId);
    if (!this.activePet || this.sceneId === 'home') return;

    if (this.mode === 'sleep') {
      this.mode = 'idle';
      this.activePet.hold = false;
    }

    const st = this.save.pets[this.sceneId];
    const meta = PETS[this.sceneId];
    triggerPetAction(this.activePet, action);
    st.hap += 2;
    st.bond += 0.35;
    clampStats(st);
    this.save.u.acts++;

    if (action === 'shake') {
      const hp = this.getPetHeadPos();
      this.spawnFx(hp, 12, 0xa8e0ff, undefined, 0.55, -8.5);
      this.audio.sfx(92, 0.2, 'sine', 0.08);
    } else if (action === 'jump') {
      this.audio.sfx(78, 0.22, 'triangle', 0.09);
    } else if (action === 'wave') {
      this.audio.sfx(84, 0.2, 'sine', 0.08);
      this.spawnFx(this.getPetHeadPos().add(_vecB.set(0, 0.7, 0)), 3, meta.color, '💖');
    } else if (action === 'roll' || action === 'spin') {
      this.audio.sfx(86, 0.28, 'triangle', 0.09);
    } else {
      this.audio.sfx(74, 0.18, 'sine', 0.07);
    }

    const labelMap: Record<PetAction, string> = {
      none: '',
      sit: `${meta.name} sits neatly!`,
      wave: `${meta.name} waves hello!`,
      bow: `${meta.name} does a playful bow!`,
      stretch: `${meta.name} takes a big stretch!`,
      jump: `Boing! Look at ${meta.name} jump!`,
      spin: `${meta.name} spins with joy!`,
      roll: `${meta.name} rolls right over!`,
      shake: `${meta.name} shakes off!`,
    };
    if (labelMap[action]) this.setMessage(labelMap[action]);
    persistSaveState(this.save);
    this.emitSnapshot();
  }

  public setMode(targetMode: InteractionMode): void {
    this.audio.init(this.sceneId);
    if (this.sceneId === 'home' || !this.activePet || !this.activeWorld || !this.textures) return;

    if (this.mode === 'sleep') {
      this.activePet.hold = false;
    }

    const toggleOff = this.mode === targetMode && targetMode !== 'idle';
    this.clearExtras();
    this.mode = toggleOff ? 'idle' : targetMode;
    this.activePet.faceAngle = null;
    this.activePet.hold = false;
    this.activePet.activeAction = 'none';
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.zoomOffset = 0;

    const meta = PETS[this.sceneId];

    if (this.mode === 'feed') {
      this.activePet.tx = 0;
      this.activePet.tz = 1.2;
      this.activePet.faceAngle = 0;
      const tray = new THREE.Mesh(
        this.sharedBox,
        new THREE.MeshStandardMaterial({
          map: this.textures.wood,
          bumpMap: this.textures.woodBump,
          bumpScale: 0.04,
          roughness: 0.78,
        }),
      );
      tray.position.set(-4.3, 0.28, 3.1);
      tray.scale.set(4.4, 0.28, 1.5);
      tray.castShadow = true;
      tray.receiveShadow = true;
      this.addExtra(tray);

      meta.foods.forEach((food, i) => {
        const group = createFoodMesh(food.id, this.textures!);
        group.position.set(-5.5 + i * 1.2, 0.92, 3.1);
        this.addExtra(group);
        this.foodItems.push({
          group,
          value: food.value,
          label: food.label,
          isFav: food.isFavourite,
          home: group.position.clone(),
          active: true,
          respawnTimer: 0,
          bobPhase: i * 1.4,
        });
      });
      this.setMessage(`Drag the 3D food to ${meta.name}'s mouth! ${meta.favName} is the favourite.`);
    } else if (this.mode === 'bathe') {
      this.activePet.tx = 0;
      this.activePet.tz = 1.0;
      this.activePet.faceAngle = 0;
      this.bathTool = 'sponge';
      this.soaped = false;
      this.activePet.hintedSoap = false;
      const tool = createBathToolMesh('sponge');
      tool.position.set(2.2, 2.2, 3.0);
      this.toolGroup = tool;
      this.addExtra(tool);
      this.drops = this.createDrops();
      this.setMessage(`Step 1: drag the sponge over ${meta.name} to lather bubbles!`);
    } else if (this.mode === 'play') {
      const group = createToyMesh(this.sceneId);
      const shadow = new THREE.Mesh(
        this.sharedShadowCircle,
        new THREE.MeshBasicMaterial({
          map: this.textures.contactShadow,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        }),
      );
      shadow.rotation.x = -Math.PI / 2;
      this.addExtra(group);
      this.addExtra(shadow);
      this.toyBall = {
        group,
        shadow,
        pos: new THREE.Vector3(-3, 3, 2),
        vel: new THREE.Vector3(3.4, 4.4, -1),
        spin: new THREE.Vector3(3, 5, 2),
        held: false,
      };
      this.setMessage(`Drag and throw the 3D toy — ${meta.name} will gallop after it!`);
    } else if (this.mode === 'game') {
      this.magicGame = { timeLeft: 25, score: 0, spawnTimer: 0.2, orbs: [] };
      this.setMessage('Magic Catch! Pop glowing orbs. Golden orbs are worth 5!');
    } else if (this.mode === 'sleep') {
      this.activePet.tx = 0;
      this.activePet.tz = 0.5;
      this.activePet.hold = true;
      this.setMessage(`${meta.name} is curling up to sleep... tap anywhere to wake.`);
    }

    this.emitSnapshot();
  }

  public setBathTool(tool: BathTool): void {
    this.audio.init(this.sceneId);
    this.bathTool = tool;
    if (this.toolGroup) {
      const prevPos = this.toolGroup.position.clone();
      this.toolGroup.parent?.remove(this.toolGroup);
      this.extras = this.extras.filter((o) => o !== this.toolGroup);
      const nextTool = createBathToolMesh(tool);
      nextTool.position.copy(prevPos);
      this.toolGroup = nextTool;
      this.addExtra(nextTool);
    }
    this.setMessage(
      tool === 'sponge'
        ? 'Scrub across your pet to make iridescent soap bubbles!'
        : 'Hold the shower over the foam to rinse sparkling clean!',
    );
    this.emitSnapshot();
  }

  public toggleMusic(): void {
    this.audio.init(this.sceneId);
    this.audio.toggle();
    this.emitSnapshot();
  }

  public resetCamera(): void {
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.zoomOffset = 0;
  }

  public updatePlayerName(name: string): void {
    this.save.u.name = name.slice(0, 14);
    persistSaveState(this.save);
    this.emitSnapshot();
  }

  public cycleAvatar(): void {
    this.save.u.av = (this.save.u.av + 1) % 6;
    persistSaveState(this.save);
    this.emitSnapshot();
  }

  /* ==================== INTERNAL SCENE MANAGEMENT ==================== */

  private enterScene(id: SceneId): void {
    this.clearExtras();
    if (this.activeWorld && this.activePet) {
      this.activeWorld.scene.remove(this.activePet.rig.root);
    }
    if (this.activeWorld && this.homePets.length > 0) {
      for (const hp of this.homePets) {
        this.activeWorld.scene.remove(hp.rig.root);
      }
      this.homePets = [];
    }

    for (const f of this.fxs) {
      f.sprite.parent?.remove(f.sprite);
      f.sprite.material.dispose();
    }
    this.fxs = [];
    for (const r of this.ripples) {
      r.mesh.parent?.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
    }
    this.ripples = [];

    this.sceneId = id;
    this.mode = 'idle';
    this.hoveredPortal = null;
    this.prevHoveredPortal = null;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.zoomOffset = 0;
    this.lastActionReported = 'none';

    let world = this.worlds[id];
    if (!world && this.textures) {
      world = buildWorld(id, this.textures, this.envMap, !this.isSoftwareGl);
      this.worlds[id] = world;
    }
    this.activeWorld = world ?? null;

    if (id === 'home' && this.textures && this.activeWorld) {
      this.activePet = null;
      HOME_PET_SPOTS.forEach((spot, i) => {
        let pet = this.pets[spot.id];
        if (!pet) {
          pet = createPetEntity(spot.id, this.textures!);
          this.pets[spot.id] = pet;
        }
        pet.roamCenter = { x: spot.x, z: spot.z, radius: spot.radius };
        pet.x = spot.x;
        pet.z = spot.z;
        pet.tx = spot.x;
        pet.tz = spot.z;
        pet.yaw = spot.faceAngle;
        pet.yawTarget = spot.faceAngle;
        pet.faceAngle = spot.faceAngle;
        pet.speed = 0;
        pet.sleepBlend = 0;
        pet.sitBlend = 0;
        pet.bowBlend = 0;
        pet.stretchBlend = 0;
        pet.foamAmount = 0;
        pet.hold = false;
        pet.activeAction = 'none';
        pet.wait = 1.0 + i * 0.9;
        // Scale pets harmoniously in the manor courtyard
        pet.rig.root.scale.setScalar(spot.id === 'sugar' ? 0.78 : spot.id === 'luna' ? 0.9 : 0.84);
        this.activeWorld!.scene.add(pet.rig.root);
        this.homePets.push(pet);
        if (i === 1 || i === 2) {
          triggerPetAction(pet, 'sit');
        }
      });
      this.setMessage('Click any pet in the garden to visit their magical world!');
    } else if (id !== 'home' && this.textures && this.activeWorld) {
      let pet = this.pets[id];
      if (!pet) {
        pet = createPetEntity(id, this.textures);
        this.pets[id] = pet;
      }
      pet.roamCenter = undefined;
      pet.rig.root.scale.setScalar(id === 'sugar' ? 0.94 : id === 'luna' ? 1.06 : 1.0);
      pet.x = 0;
      pet.z = 1;
      pet.tx = 0;
      pet.tz = 1;
      pet.speed = 0;
      pet.sleepBlend = 0;
      pet.sitBlend = 0;
      pet.bowBlend = 0;
      pet.stretchBlend = 0;
      pet.activeAction = 'none';
      pet.foamAmount = 0;
      pet.hold = false;
      pet.faceAngle = null;
      this.activeWorld.scene.add(pet.rig.root);
      this.activePet = pet;

      const meta = PETS[id];
      triggerPetAction(pet, 'wave');
      this.setMessage(`${meta.name} waves hello! Try the tricks below, tap to cuddle, or click the ground.`);
    }

    if (this.activeWorld) {
      this.camera.position.copy(this.activeWorld.camPos);
      this.camera.lookAt(this.activeWorld.camLook);
    }

    this.audio.playScene(id);
    this.fading = false;
    this.emitSnapshot();
  }

  private addExtra(obj: THREE.Object3D): void {
    this.activeWorld?.scene.add(obj);
    this.extras.push(obj);
  }

  private clearExtras(): void {
    for (const obj of this.extras) {
      obj.parent?.remove(obj);
    }
    this.extras = [];
    this.foodItems = [];
    this.toolGroup = null;
    this.drops = null;
    this.toyBall = null;
    this.magicGame = null;
    this.draggedFood = null;
  }

  private createDrops(): WaterDrops {
    const count = 180;
    const positions = new Float32Array(count * 3).fill(-100);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: 0xa6e0ff,
        size: 0.2,
        map: this.textures?.glow,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    points.frustumCulled = false;
    this.addExtra(points);
    return { positions, geo, index: 0, count };
  }

  private setMessage(text: string): void {
    this.message = text;
    this.messageTimer = 4.8;
  }

  private spawnFx(
    pos: THREE.Vector3,
    count: number,
    color: number,
    emoji?: string,
    size = 0.72,
    gravity = 0,
  ): void {
    if (!this.activeWorld || !this.textures) return;
    for (let i = 0; i < count; i++) {
      const sprite = emoji
        ? this.textures.createEmojiSprite(emoji, 0.56)
        : this.textures.createHalo(color, size, 0.9);
      sprite.position.set(
        pos.x + RAND(-0.38, 0.38),
        pos.y + RAND(-0.12, 0.32),
        pos.z + RAND(-0.38, 0.38),
      );
      this.activeWorld.scene.add(sprite);
      this.fxs.push({
        sprite,
        vel: new THREE.Vector3(RAND(-1.9, 1.9), RAND(1.2, 3.4), RAND(-1.9, 1.9)),
        life: 1.0,
        gravity,
      });
    }
  }

  private spawnRipple(pos: THREE.Vector3, color: number): void {
    if (!this.activeWorld) return;
    const mesh = new THREE.Mesh(
      this.sharedRippleGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    mesh.position.set(pos.x, 0.045, pos.z);
    mesh.rotation.x = -Math.PI / 2;
    this.activeWorld.scene.add(mesh);
    this.ripples.push({ mesh, life: 1.0 });
  }

  private getPetHeadPos(): THREE.Vector3 {
    if (!this.activePet) return _vecA.set(0, 2, 0);
    return this.activePet.rig.head.getWorldPosition(_vecA);
  }

  private cuddlePet(): void {
    if (!this.activePet || this.sceneId === 'home') return;
    const st = this.save.pets[this.sceneId];
    st.hap += 4;
    st.bond += 0.5;
    clampStats(st);
    this.activePet.happyTimer = 1.6;
    this.activePet.cuddleTimer = 1.4;
    this.activePet.mouthTimer = 0.5;
    makePetHop(this.activePet, 6.4);
    const hp = this.getPetHeadPos();
    _vecB.set(hp.x, hp.y + 0.75, hp.z);
    this.spawnFx(_vecB, 5, 0xff9ec4, '💖');
    this.audio.sfx(79, 0.28, 'sine', 0.11);
    persistSaveState(this.save);
    this.emitSnapshot();
  }

  /* ==================== PET BRAIN & MODES ==================== */

  private updateHomePets(dt: number): void {
    const justHovered =
      this.hoveredPortal !== this.prevHoveredPortal ? this.hoveredPortal : null;
    this.prevHoveredPortal = this.hoveredPortal;

    for (const pet of this.homePets) {
      if (pet.happyTimer > 0) pet.happyTimer -= dt;
      if (pet.sniffTimer > 0) pet.sniffTimer -= dt;
      if (pet.mouthTimer > 0) pet.mouthTimer -= dt;

      const isHovered = this.hoveredPortal === pet.id;
      if (justHovered === pet.id) {
        triggerPetAction(pet, 'wave');
        pet.happyTimer = 1.6;
        this.spawnFx(_vecB.set(pet.x, 1.85, pet.z), 3, PETS[pet.id].color, '💖');
        this.audio.sfx(84, 0.16, 'sine', 0.06);
      } else if (isHovered) {
        pet.happyTimer = Math.max(pet.happyTimer, 0.3);
      }

      const dist = Math.hypot(pet.tx - pet.x, pet.tz - pet.z);
      if (!isHovered && pet.activeAction === 'none' && pet.speed < 0.25 && dist < 0.25) {
        pet.wait -= dt;
        if (pet.wait <= 0) {
          pet.wait = RAND(2.2, 4.8);
          const rc = pet.roamCenter;
          const r = Math.random();
          if (rc && r < 0.32) {
            pickPetTarget(
              pet,
              rc.x + RAND(-rc.radius * 0.75, rc.radius * 0.75),
              rc.z + RAND(-rc.radius * 0.65, rc.radius * 0.65),
              false,
            );
          } else if (r < 0.48) {
            triggerPetAction(pet, 'sit');
          } else if (r < 0.62) {
            triggerPetAction(pet, 'bow');
          } else if (r < 0.74) {
            triggerPetAction(pet, 'stretch');
          } else if (r < 0.84) {
            triggerPetAction(pet, 'spin');
          } else if (r < 0.92) {
            triggerPetAction(pet, 'wave');
          } else {
            pet.sniffTimer = 1.9;
          }
        }
      }

      updatePetKinematics(
        pet,
        dt,
        this.elapsed,
        this.cursorGround,
        100, // always sparkling clean in the magical house garden
        false,
        undefined,
        undefined,
      );
    }
  }

  private updateBrain(dt: number): void {
    if (!this.activePet || this.sceneId === 'home' || !this.activeWorld || !this.textures) return;
    const pet = this.activePet;
    const st = this.save.pets[this.sceneId];
    const meta = PETS[this.sceneId];
    const dist = Math.hypot(pet.tx - pet.x, pet.tz - pet.z);

    if (pet.eatTimer > 0) pet.eatTimer -= dt;
    if (pet.happyTimer > 0) pet.happyTimer -= dt;
    if (pet.cooldown > 0) pet.cooldown -= dt;
    if (pet.wetTimer > 0) pet.wetTimer -= dt;
    if (pet.sniffTimer > 0) pet.sniffTimer -= dt;
    if (pet.mouthTimer > 0) pet.mouthTimer -= dt;
    if (pet.cuddleTimer > 0) pet.cuddleTimer -= dt;

    // Lively spontaneous idle choreography (walks, sprints, sits, bows, stretches, spins, rolls!)
    if (this.mode === 'idle' && pet.activeAction === 'none' && pet.speed < 0.3 && dist < 0.35) {
      pet.wait -= dt;
      if (pet.wait <= 0) {
        const r = Math.random();
        pet.wait = RAND(1.8, 3.8);
        if (r < 0.28) pickPetTarget(pet, RAND(-4.8, 4.8), RAND(-2.2, 3.0), false);
        else if (r < 0.44) pickPetTarget(pet, RAND(-4.8, 4.8), RAND(-2.2, 3.0), true);
        else if (r < 0.56) triggerPetAction(pet, 'sit');
        else if (r < 0.67) triggerPetAction(pet, 'bow');
        else if (r < 0.77) triggerPetAction(pet, 'stretch');
        else if (r < 0.85) triggerPetAction(pet, 'spin');
        else if (r < 0.92) triggerPetAction(pet, 'roll');
        else pet.sniffTimer = 2.0;
      }
    }

    // Sleep mode energy regeneration
    if (this.mode === 'sleep') {
      st.ene += dt * 3.5;
      if (st.ene >= 100) {
        st.ene = 100;
        this.mode = 'idle';
        pet.hold = false;
        triggerPetAction(pet, 'stretch');
        this.setMessage(`${meta.name} woke up and takes a big stretch!`);
        this.emitSnapshot();
      }
      clampStats(st);
    }

    // Play fetch 3D toy physics with rotational tumble
    if (this.mode === 'play' && this.toyBall) {
      const b = this.toyBall;
      if (!b.held) {
        b.vel.y -= 18 * dt;
        b.pos.addScaledVector(b.vel, dt);
        b.group.rotation.x += b.spin.x * dt;
        b.group.rotation.y += b.spin.y * dt;
        b.group.rotation.z += b.spin.z * dt;

        if (b.pos.y < 0.44) {
          b.pos.y = 0.44;
          b.vel.y *= -0.62;
          b.spin.multiplyScalar(0.86);
          if (Math.abs(b.vel.y) < 1.2) b.vel.y = 0;
          else this.spawnFx(_vecB.set(b.pos.x, 0.1, b.pos.z), 2, this.getDustColor(), undefined, 0.35);
          b.vel.x *= 0.93;
          b.vel.z *= 0.93;
        }
        const rr = Math.hypot(b.pos.x, b.pos.z);
        if (rr > 6.8) {
          b.vel.x *= -0.72;
          b.vel.z *= -0.72;
          b.pos.x *= 6.7 / rr;
          b.pos.z *= 6.7 / rr;
        }
        if (b.pos.z > 4.4) {
          b.pos.z = 4.4;
          b.vel.z *= -0.72;
        }
        if (b.pos.z < -4.0) {
          b.pos.z = -4.0;
          b.vel.z *= -0.72;
        }

        const dx = b.pos.x - pet.x;
        const dz = b.pos.z - pet.z;
        const d = Math.hypot(dx, dz);
        if (b.pos.y < 2.2 || d > 2.0) {
          pickPetTarget(pet, b.pos.x, b.pos.z, d > 1.8);
        }
        if (d < 1.5 && b.pos.y < 1.65 && pet.cooldown <= 0) {
          const a = pet.yaw + RAND(-0.7, 0.7);
          b.vel.set(Math.sin(a) * RAND(4.5, 8.5), RAND(6.2, 9.2), Math.cos(a) * RAND(3, 6) - 1);
          b.spin.set(RAND(-8, 8), RAND(-8, 8), RAND(-8, 8));
          pet.cooldown = 0.85;
          pet.happyTimer = 1.0;
          pet.mouthTimer = 0.45;
          makePetHop(pet, 7.6);
          st.hap += 2.5;
          st.ene -= 1;
          st.bond += 0.25;
          if (Math.random() < 0.35) {
            this.save.coins++;
            this.save.u.acts++;
          }
          clampStats(st);
          const hp = this.getPetHeadPos();
          _vecB.set(hp.x, hp.y + 0.7, hp.z);
          this.spawnFx(_vecB, 3, meta.color, '💖');
          this.audio.sfx(72, 0.15, 'triangle', 0.11);
          this.emitSnapshot();
        }
      }
      b.group.position.copy(b.pos);
      b.shadow.position.set(b.pos.x, 0.04, b.pos.z);
      b.shadow.scale.setScalar(Math.max(0.45, 1.35 - b.pos.y * 0.14));
    }

    // Respawn eaten food
    for (const item of this.foodItems) {
      if (!item.active) {
        item.respawnTimer -= dt;
        if (item.respawnTimer <= 0) {
          item.active = true;
          item.group.visible = true;
          item.group.position.copy(item.home);
        }
      }
    }

    // Bath shower particle emission + rinse logic + juicy shake-off!
    if (this.mode === 'bathe') {
      if (this.bathTool === 'shower' && this.pointerDown && this.drops && this.toolGroup) {
        for (let k = 0; k < 3; k++) {
          const j = this.drops.index++ % this.drops.count;
          this.drops.positions[j * 3] = this.toolGroup.position.x + RAND(-0.38, 0.38);
          this.drops.positions[j * 3 + 1] = this.toolGroup.position.y - 0.26;
          this.drops.positions[j * 3 + 2] = this.toolGroup.position.z + RAND(-0.22, 0.22);
        }
        if (this.hitPet()) {
          pet.wetTimer = 0.35;
          if (pet.foamAmount > 0) {
            pet.foamAmount = Math.max(0, pet.foamAmount - dt * 0.72);
            st.cle += dt * 6.5;
            if (Math.random() < 0.2) {
              const hp = this.getPetHeadPos();
              _vecB.set(hp.x + RAND(-1, 1), hp.y + RAND(-1.2, 0), hp.z + RAND(0, 0.8));
              this.spawnFx(_vecB, 1, 0xffffff, undefined, 0.5, -5);
            }
            if (Math.random() < 0.12) {
              this.audio.sfx(94 + Math.floor(RAND(0, 6)), 0.1, 'sine', 0.06);
            }
          } else if (this.soaped) {
            this.soaped = false;
            st.cle = 100;
            this.save.coins += 5;
            this.save.u.acts++;
            st.bond += 1.5;
            pet.happyTimer = 2.2;
            triggerPetAction(pet, 'shake');
            const hp = this.getPetHeadPos();
            this.spawnFx(hp, 16, 0xa8e2ff, undefined, 0.65, -8.5);
            _vecB.set(hp.x, hp.y + 0.75, hp.z);
            this.spawnFx(_vecB, 6, 0xff9ec4, '💖');
            this.setMessage('Sparkling clean! +5 coins!');
            this.audio.sfx(96, 0.5, 'sine', 0.12);
            persistSaveState(this.save);
            this.emitSnapshot();
          }
          clampStats(st);
        }
      }
      if (this.drops) {
        for (let j = 0; j < this.drops.count; j++) {
          if (this.drops.positions[j * 3 + 1] > -50) {
            this.drops.positions[j * 3 + 1] -= 9.5 * dt;
            if (this.drops.positions[j * 3 + 1] < 0.1) {
              this.drops.positions[j * 3 + 1] = -100;
            }
          }
        }
        this.drops.geo.attributes.position.needsUpdate = true;
      }
    }

    // Magic Catch mini-game
    if (this.magicGame) {
      const mg = this.magicGame;
      mg.timeLeft -= dt;
      mg.spawnTimer -= dt;
      if (mg.spawnTimer <= 0) {
        mg.spawnTimer = RAND(0.45, 0.82);
        const gold = Math.random() < 0.16;
        const col = gold ? 0xffd750 : meta.color;
        const g = new THREE.Group();
        const orbMesh = new THREE.Mesh(
          this.sharedSphere,
          new THREE.MeshStandardMaterial({
            color: col,
            emissive: col,
            emissiveIntensity: 1.35,
            roughness: 0.2,
          }),
        );
        g.add(orbMesh);
        g.add(this.textures.createHalo(col, 3.3, 0.85));
        const r = gold ? 0.5 : RAND(0.5, 0.72);
        g.scale.setScalar(r);
        g.position.set(RAND(-6, 6), RAND(1.2, 5.0), RAND(-3, 3));
        this.addExtra(g);
        mg.orbs.push({
          group: g,
          gold,
          vel: new THREE.Vector3(RAND(-1.1, 1.1), RAND(-0.6, 0.6), RAND(-0.4, 0.4)),
          phase: RAND(0, Math.PI * 2),
          life: 7,
        });
      }

      for (let i = mg.orbs.length - 1; i >= 0; i--) {
        const orb = mg.orbs[i];
        orb.group.position.addScaledVector(orb.vel, dt);
        orb.group.position.y += Math.sin(this.elapsed * 2.2 + orb.phase) * 0.012;
        if (Math.abs(orb.group.position.x) > 6.5) orb.vel.x *= -1;
        if (orb.group.position.y < 1.0 || orb.group.position.y > 5.4) orb.vel.y *= -1;
        orb.life -= dt;
        if (orb.life <= 0) {
          orb.group.parent?.remove(orb.group);
          mg.orbs.splice(i, 1);
        }
      }

      if (mg.timeLeft <= 0) {
        const score = mg.score;
        this.save.coins += score;
        st.hap += Math.min(30, score * 1.5);
        st.ene -= 8;
        st.bond += 2;
        this.save.u.acts++;
        if (score > this.save.u.best) this.save.u.best = score;
        clampStats(st);
        const hp = this.getPetHeadPos();
        this.spawnFx(hp, 8, meta.color, '💖');
        this.clearExtras();
        this.mode = 'idle';
        triggerPetAction(pet, 'spin');
        this.setMessage(`Magic Catch finished! Score ${score} (+${score} coins)`);
        this.audio.sfx(92, 0.45, 'triangle', 0.12);
        persistSaveState(this.save);
        this.emitSnapshot();
      }
    }
  }

  /* ==================== INPUT & RAYCASTING ==================== */

  private updateRay(e: PointerEvent): void {
    const dom = this.renderer?.domElement;
    if (!dom) return;
    const rect = dom.getBoundingClientRect();
    this.ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
  }

  private hitPet(): boolean {
    if (!this.activePet) return false;
    return this.raycaster.intersectObject(this.activePet.rig.root, true).length > 0;
  }

  private intersectZPlane(z: number, out: THREE.Vector3): boolean {
    _planeZ.constant = -z;
    return this.raycaster.ray.intersectPlane(_planeZ, out) !== null;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.audio.init(this.sceneId);
    this.updateRay(e);
    this.pointerDown = true;
    this.pointerButton = e.button;
    this.lastNdcX = this.ndc.x;
    this.lastNdcY = this.ndc.y;

    if (e.button === 2) return;
    if (!this.activeWorld) return;

    if (this.sceneId === 'home') {
      const hits = this.raycaster.intersectObjects(this.activeWorld.portalHits);
      if (hits.length > 0) {
        const pid = hits[0].object.userData.petId as PetId;
        this.goToScene(pid);
        return;
      }
      if (
        this.activeWorld.hutGroup &&
        this.raycaster.intersectObject(this.activeWorld.hutGroup, true).length > 0
      ) {
        this.setMessage('The Enchanted Manor glows warmly. Click any pet below to visit their world!');
        this.spawnFx(_vecA.set(0, 3.6, -3.4), 12, 0xffdc8c);
        this.audio.sfx(76, 0.25, 'sine', 0.08);
        this.emitSnapshot();
      }
      return;
    }

    if (this.mode === 'sleep' && this.activePet) {
      this.mode = 'idle';
      this.activePet.hold = false;
      triggerPetAction(this.activePet, 'stretch');
      this.setMessage(`Good morning, ${PETS[this.sceneId].name}!`);
      this.emitSnapshot();
      return;
    }

    if (this.mode === 'feed') {
      const activeGroups = this.foodItems.filter((f) => f.active).map((f) => f.group);
      const hits = this.raycaster.intersectObjects(activeGroups, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !activeGroups.includes(obj as THREE.Group)) {
          obj = obj.parent;
        }
        this.draggedFood = this.foodItems.find((f) => f.group === obj) ?? null;
      }
      return;
    }

    if (this.mode === 'play' && this.toyBall) {
      const hits = this.raycaster.intersectObject(this.toyBall.group, true);
      if (hits.length > 0) {
        this.toyBall.held = true;
        this.toyBall.vel.set(0, 0, 0);
        return;
      }
    }

    if (this.mode === 'game' && this.magicGame) {
      const orbGroups = this.magicGame.orbs.map((q) => q.group);
      const hits = this.raycaster.intersectObjects(orbGroups, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !orbGroups.includes(obj as THREE.Group)) {
          obj = obj.parent;
        }
        const idx = this.magicGame.orbs.findIndex((q) => q.group === obj);
        if (idx >= 0 && this.activePet) {
          const popped = this.magicGame.orbs[idx];
          this.magicGame.orbs.splice(idx, 1);
          popped.group.parent?.remove(popped.group);
          this.magicGame.score += popped.gold ? 5 : 1;
          this.spawnFx(
            popped.group.position,
            10,
            popped.gold ? 0xffd750 : PETS[this.sceneId].color,
          );
          this.audio.sfx(popped.gold ? 96 : 84 + Math.floor(RAND(0, 6)), 0.24, 'sine', 0.12);
          makePetHop(this.activePet, 7.8);
          this.activePet.happyTimer = 0.6;
          pickPetTarget(this.activePet, popped.group.position.x * 0.78, this.activePet.z, true);
          this.emitSnapshot();
        }
        return;
      }
    }

    if ((this.mode === 'idle' || this.mode === 'play') && this.activePet) {
      if (this.hitPet()) {
        this.cuddlePet();
        return;
      }
      if (
        this.raycaster.ray.intersectPlane(_groundPlane, _vecA) &&
        Math.abs(_vecA.x) < 7 &&
        _vecA.z > -4 &&
        _vecA.z < 5
      ) {
        const run = Math.hypot(_vecA.x - this.activePet.x, _vecA.z - this.activePet.z) > 3.8;
        pickPetTarget(this.activePet, _vecA.x, _vecA.z, run);
        this.activePet.wait = 3;
        this.spawnRipple(_vecA, PETS[this.sceneId].color);
        this.spawnFx(_vecB.set(_vecA.x, 0.25, _vecA.z), 4, PETS[this.sceneId].color);
      }
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    this.updateRay(e);
    const dom = this.renderer?.domElement;

    if (this.pointerDown && this.pointerButton === 2) {
      const dx = this.ndc.x - this.lastNdcX;
      const dy = this.ndc.y - this.lastNdcY;
      this.orbitYaw = Math.max(-0.95, Math.min(0.95, this.orbitYaw - dx * 2.2));
      this.orbitPitch = Math.max(-0.45, Math.min(0.65, this.orbitPitch - dy * 1.4));
      this.lastNdcX = this.ndc.x;
      this.lastNdcY = this.ndc.y;
      return;
    }

    if (this.raycaster.ray.intersectPlane(_groundPlane, _vecA) && _vecA.length() < 30) {
      this.cursorGround.copy(_vecA);
    }

    if (this.sceneId === 'home' && this.activeWorld) {
      const hits = this.raycaster.intersectObjects(this.activeWorld.portalHits);
      this.hoveredPortal = hits.length > 0 ? (hits[0].object.userData.petId as PetId) : null;
      if (dom) dom.style.cursor = this.hoveredPortal ? 'pointer' : 'default';
    } else if (dom) {
      dom.style.cursor =
        this.draggedFood || (this.toyBall && this.toyBall.held) ? 'grabbing' : 'default';
    }

    if (this.toolGroup && this.intersectZPlane(3.0, _vecA)) {
      this.toolGroup.position.set(_vecA.x, _vecA.y + 0.28, _vecA.z);
    }

    if (this.draggedFood && this.intersectZPlane(this.draggedFood.home.z, _vecA)) {
      this.draggedFood.group.position.copy(_vecA);
    }

    if (this.toyBall && this.toyBall.held && this.intersectZPlane(this.toyBall.pos.z, _vecA)) {
      this.toyBall.vel.copy(_vecA).sub(this.toyBall.pos).multiplyScalar(14);
      this.toyBall.vel.z = -Math.abs(this.toyBall.vel.x + this.toyBall.vel.y) * 0.4;
      this.toyBall.spin.set(this.toyBall.vel.y * 0.8, this.toyBall.vel.x * 0.8, 0);
      this.toyBall.pos.copy(_vecA);
    }

    if (
      this.mode === 'bathe' &&
      this.bathTool === 'sponge' &&
      this.pointerDown &&
      this.activePet &&
      this.sceneId !== 'home' &&
      this.hitPet()
    ) {
      const delta = Math.hypot(this.ndc.x - this.lastNdcX, this.ndc.y - this.lastNdcY);
      const st = this.save.pets[this.sceneId];
      this.activePet.foamAmount = Math.min(1, this.activePet.foamAmount + delta * 1.15);
      if (this.activePet.foamAmount > 0.3) this.soaped = true;
      st.cle += delta * 3.5;
      st.hap += delta * 1.5;
      clampStats(st);

      if (Math.random() < delta * 12) {
        const hp = this.getPetHeadPos();
        _vecB.set(hp.x + RAND(-1, 1), hp.y + RAND(-1.6, 0), hp.z + RAND(0, 1));
        this.spawnFx(_vecB, 1, 0xffffff, undefined, 0.55);
      }
      if (Math.random() < 0.08) {
        this.audio.sfx(90 + Math.floor(RAND(0, 8)), 0.12, 'sine', 0.07);
      }
      if (this.soaped && !this.activePet.hintedSoap) {
        this.activePet.hintedSoap = true;
        this.setMessage('So bubbly! Step 2: switch to Rinse Shower and hold over the foam.');
        this.emitSnapshot();
      }
    }

    this.lastNdcX = this.ndc.x;
    this.lastNdcY = this.ndc.y;
  };

  private handlePointerUp = (): void => {
    this.pointerDown = false;

    if (this.draggedFood && this.activePet && this.sceneId !== 'home') {
      const item = this.draggedFood;
      const st = this.save.pets[this.sceneId];
      const meta = PETS[this.sceneId];
      this.draggedFood = null;
      const hp = this.getPetHeadPos();
      if (hp.distanceTo(item.group.position) < 2.4) {
        if (st.hun >= 98) {
          this.setMessage(`${meta.name} is already full!`);
          item.group.position.copy(item.home);
        } else {
          st.hun += item.value;
          st.hap += item.isFav ? 10 : 3;
          st.bond += item.isFav ? 1.5 : 0.7;
          this.save.coins += 2;
          this.save.u.acts++;
          this.activePet.eatTimer = 1.45;
          this.activePet.happyTimer = 1.1;
          makePetHop(this.activePet, 5.4);
          item.active = false;
          item.group.visible = false;
          item.respawnTimer = 1.6;
          clampStats(st);
          this.spawnFx(hp, 5, 0xff9ec4, '💖');
          this.audio.sfx(52, 0.1, 'square', 0.06);
          this.setMessage(
            item.isFav ? `Yum! It's ${meta.name}'s favourite! (+2 coins)` : 'Nom nom! (+2 coins)',
          );
          persistSaveState(this.save);
        }
        this.emitSnapshot();
      } else {
        item.group.position.copy(item.home);
      }
    }

    if (this.toyBall && this.toyBall.held) {
      this.toyBall.held = false;
      this.toyBall.vel.clampLength(0, 16);
    }

    if (this.mode === 'bathe') {
      persistSaveState(this.save);
      this.emitSnapshot();
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.zoomOffset = Math.max(-3.0, Math.min(4.5, this.zoomOffset + e.deltaY * 0.004));
  };

  /* ==================== SNAPSHOT & CLEANUP ==================== */

  private emitSnapshot(): void {
    const totalBond = PET_ORDER.reduce((sum, id) => sum + this.save.pets[id].bond, 0);
    const trainerLevel = 1 + Math.floor(totalBond / 20);
    const daysPlayed = Math.max(1, Math.ceil((Date.now() - this.save.u.joined) / 86_400_000));
    const stats = this.sceneId === 'home' ? null : { ...this.save.pets[this.sceneId] };

    this.onSnapshot({
      scene: this.sceneId,
      mode: this.mode,
      activeAction: this.activePet ? this.activePet.activeAction : 'none',
      bathTool: this.bathTool,
      coins: this.save.coins,
      musicOn: this.audio.isEnabled(),
      message: this.message,
      fading: this.fading,
      stats,
      profile: { ...this.save.u },
      totalBond,
      trainerLevel,
      daysPlayed,
      magicGame: this.magicGame
        ? {
            score: this.magicGame.score,
            timeLeft: Math.max(0, Math.ceil(this.magicGame.timeLeft)),
          }
        : null,
      webglError: this.webglError,
    });
  }

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.timeoutId);
    window.clearTimeout(this.transitionTimer);
    window.clearInterval(this.decayTimer);
    window.removeEventListener('pointerup', this.handlePointerUp);

    this.resizeObserver?.disconnect();
    this.audio.dispose();

    const dom = this.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('webglcontextlost', this.handleContextLost);
      dom.removeEventListener('webglcontextrestored', this.handleContextRestored);
      dom.removeEventListener('pointerdown', this.handlePointerDown);
      dom.removeEventListener('pointermove', this.handlePointerMove);
      dom.removeEventListener('wheel', this.handleWheel);
      dom.removeEventListener('contextmenu', this.handleContextMenu);
      dom.parentElement?.removeChild(dom);
    }

    this.textures?.dispose();
    this.envMap?.dispose();
    this.renderer?.dispose();
    this.renderer = null;
  }
}
