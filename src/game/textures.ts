import * as THREE from 'three';

export interface TextureLibrary {
  glow: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  furBump: THREE.CanvasTexture;
  furRoughness: THREE.CanvasTexture;
  furTuftAlpha: THREE.CanvasTexture;
  pandaCoat: THREE.CanvasTexture;
  tigerCoat: THREE.CanvasTexture;
  tigerLegCoat: THREE.CanvasTexture;
  kittenCoat: THREE.CanvasTexture;
  wolfCoat: THREE.CanvasTexture;
  bamboo: THREE.CanvasTexture;
  waterfall: THREE.CanvasTexture;
  waterRipple: THREE.CanvasTexture;
  aurora: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  stone: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  slateShingle: THREE.CanvasTexture;
  slateShingleBump: THREE.CanvasTexture;
  plaster: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  masonry: THREE.CanvasTexture;
  masonryBump: THREE.CanvasTexture;
  stainedGlass: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  moonSurface: THREE.CanvasTexture;
  noseBump: THREE.CanvasTexture;
  createIrisTexture: (innerHex: string, outerHex: string, rimHex: string) => THREE.CanvasTexture;
  getEmoji: (emoji: string) => THREE.CanvasTexture;
  createLabel: (text: string, size?: number) => THREE.Sprite;
  createHalo: (color: number, size: number, opacity?: number) => THREE.Sprite;
  createEmojiSprite: (emoji: string, size?: number) => THREE.Sprite;
  createGroundTexture: (baseHex: string, spotHex: string, lightHex: string) => THREE.CanvasTexture;
  createGroundBump: () => THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  anisotropy: number,
  isColor = true,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createTextureLibrary(maxAnisotropy: number): TextureLibrary {
  const disposables: THREE.Texture[] = [];
  const emojiCache = new Map<string, THREE.CanvasTexture>();
  const aniso = Math.min(Math.max(maxAnisotropy || 1, 1), 8);

  const track = (t: THREE.CanvasTexture) => {
    disposables.push(t);
    return t;
  };

  const glow = track(
    makeCanvasTexture(
      64,
      64,
      (ctx) => {
        const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.28, 'rgba(255,255,255,0.55)');
        g.addColorStop(0.65, 'rgba(255,255,255,0.14)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 64, 64);
      },
      aniso,
    ),
  );

  const contactShadow = track(
    makeCanvasTexture(
      128,
      128,
      (ctx) => {
        const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
        g.addColorStop(0, 'rgba(8,6,18,0.6)');
        g.addColorStop(0.5, 'rgba(8,6,18,0.28)');
        g.addColorStop(1, 'rgba(8,6,18,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);
      },
      aniso,
    ),
  );

  // Micro-fur directional strand bump & roughness maps (linear space)
  const furBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 4200; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          const len = 5 + Math.random() * 14;
          const tilt = (Math.random() - 0.5) * 3.5;
          const shade = 75 + Math.floor(Math.random() * 135);
          ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
          ctx.lineWidth = 0.8 + Math.random() * 1.1;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + tilt, y + len);
          ctx.stroke();
        }
      },
      aniso,
      false,
    ),
  );
  furBump.wrapS = THREE.RepeatWrapping;
  furBump.wrapT = THREE.RepeatWrapping;
  furBump.repeat.set(3, 3);

  const furRoughness = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#c8c8c8';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 3000; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          const v = 165 + Math.floor(Math.random() * 80);
          ctx.strokeStyle = `rgb(${v},${v},${v})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (Math.random() - 0.5) * 2.5, y + 6 + Math.random() * 10);
          ctx.stroke();
        }
      },
      aniso,
      false,
    ),
  );
  furRoughness.wrapS = THREE.RepeatWrapping;
  furRoughness.wrapT = THREE.RepeatWrapping;
  furRoughness.repeat.set(3, 3);

  // Delicate feathered fur-tuft alpha card for realistic fluffy silhouettes
  const furTuftAlpha = track(
    makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        for (let i = 0; i < 28; i++) {
          const sx = w * (0.18 + Math.random() * 0.64);
          const lean = (Math.random() - 0.5) * 32;
          const tipY = h * (0.04 + Math.random() * 0.25);
          const g = ctx.createLinearGradient(sx, h, sx + lean, tipY);
          g.addColorStop(0, 'rgba(255,255,255,0.95)');
          g.addColorStop(0.55, 'rgba(255,255,255,0.72)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.strokeStyle = g;
          ctx.lineWidth = 4 + Math.random() * 6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, h + 4);
          ctx.quadraticCurveTo(sx + lean * 0.35, h * 0.52, sx + lean, tipY);
          ctx.stroke();
        }
      },
      aniso,
    ),
  );

  // Soft plush cream panda fur coat with subtle directional fiber shading
  const pandaCoat = track(
    makeCanvasTexture(
      512,
      256,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#ede7dc');
        g.addColorStop(0.5, '#f9f6f0');
        g.addColorStop(1, '#fffdf9');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 3600; i++) {
          const shade = Math.random() > 0.45 ? 'rgba(255,255,255,0.34)' : 'rgba(182,172,160,0.18)';
          ctx.strokeStyle = shade;
          ctx.lineWidth = 0.9 + Math.random() * 0.9;
          const x = Math.random() * w;
          const y = Math.random() * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (Math.random() - 0.5) * 3, y + 6 + Math.random() * 12);
          ctx.stroke();
        }
      },
      aniso,
    ),
  );
  pandaCoat.wrapS = THREE.RepeatWrapping;

  // Subtle leathery nose bump map
  const noseBump = track(
    makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) {
          const v = 85 + Math.floor(Math.random() * 90);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.beginPath();
          ctx.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      aniso,
      false,
    ),
  );

  // Painted tiger cub fur coat texture with organic tapered stripes
  const tigerCoat = track(
    makeCanvasTexture(
      512,
      256,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#c8681f');
        g.addColorStop(0.45, '#ec8f36');
        g.addColorStop(0.85, '#f6b25b');
        g.addColorStop(1, '#fff0d6');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        // Fine fur strokes
        for (let i = 0; i < 2200; i++) {
          ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(255,230,185,0.22)' : 'rgba(130,52,12,0.18)';
          ctx.lineWidth = 1;
          const x = Math.random() * w;
          const y = Math.random() * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 2, y + 6 + Math.random() * 10);
          ctx.stroke();
        }
        // Organic tiger stripes
        ctx.fillStyle = 'rgba(38, 19, 10, 0.88)';
        for (let i = 0; i < 12; i++) {
          const sx = (i + 0.5) * (w / 12) + (Math.random() - 0.5) * 16;
          ctx.beginPath();
          ctx.moveTo(sx - 6, 0);
          ctx.quadraticCurveTo(sx + (Math.random() - 0.5) * 28, h * 0.35, sx - 2, h * (0.45 + Math.random() * 0.3));
          ctx.quadraticCurveTo(sx + 10, h * 0.35, sx + 9, 0);
          ctx.closePath();
          ctx.fill();
        }
      },
      aniso,
    ),
  );
  tigerCoat.wrapS = THREE.RepeatWrapping;

  // Matching tiger striped limb coat texture
  const tigerLegCoat = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#dd7f2a');
        g.addColorStop(0.65, '#f2a44c');
        g.addColorStop(1, '#ffeed4');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(38, 19, 10, 0.84)';
        for (let y = 26; y < h - 42; y += 38) {
          ctx.beginPath();
          ctx.ellipse(w * 0.3, y, w * 0.42, 7 + Math.random() * 4, 0.08, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(w * 0.78, y + 16, w * 0.35, 6 + Math.random() * 4, -0.08, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = 0; i < 1200; i++) {
          ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(255,232,190,0.2)' : 'rgba(110,44,12,0.16)';
          const x = Math.random() * w;
          const y = Math.random() * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 1, y + 6 + Math.random() * 8);
          ctx.stroke();
        }
      },
      aniso,
    ),
  );
  tigerLegCoat.wrapS = THREE.RepeatWrapping;

  // Soft ginger tabby kitten coat texture
  const kittenCoat = track(
    makeCanvasTexture(
      512,
      256,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#d8823c');
        g.addColorStop(0.55, '#f2ac64');
        g.addColorStop(1, '#ffebd4');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 2000; i++) {
          ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(255,244,225,0.28)' : 'rgba(165,86,34,0.16)';
          const x = Math.random() * w;
          const y = Math.random() * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 1, y + 6 + Math.random() * 8);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(155, 76, 26, 0.38)';
        for (let i = 0; i < 10; i++) {
          const sx = i * (w / 10) + 18;
          ctx.beginPath();
          ctx.ellipse(sx, h * 0.25, 11, h * 0.28, (Math.random() - 0.5) * 0.25, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      aniso,
    ),
  );
  kittenCoat.wrapS = THREE.RepeatWrapping;

  // Silver-tipped arctic white wolf coat texture
  const wolfCoat = track(
    makeCanvasTexture(
      512,
      256,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#8ca0c2');
        g.addColorStop(0.32, '#c8d6ec');
        g.addColorStop(0.65, '#f0f4fc');
        g.addColorStop(1, '#ffffff');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 2600; i++) {
          ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.45)' : 'rgba(90,110,148,0.2)';
          const x = Math.random() * w;
          const y = Math.random() * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (Math.random() - 0.5) * 3, y + 8 + Math.random() * 14);
          ctx.stroke();
        }
      },
      aniso,
    ),
  );
  wolfCoat.wrapS = THREE.RepeatWrapping;

  const bamboo = track(
    makeCanvasTexture(
      64,
      256,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, '#4f8c42');
        g.addColorStop(0.35, '#86cc6c');
        g.addColorStop(0.55, '#a8e084');
        g.addColorStop(1, '#3d7434');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#33622d';
        ctx.fillRect(0, h - 14, w, 14);
        ctx.fillStyle = 'rgba(220,255,190,0.4)';
        ctx.fillRect(0, h - 18, w, 4);
      },
      aniso,
    ),
  );
  bamboo.wrapT = THREE.RepeatWrapping;
  bamboo.wrapS = THREE.RepeatWrapping;
  bamboo.repeat.set(1, 6);

  const waterfall = track(
    makeCanvasTexture(
      128,
      256,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, '#80d8f0');
        g.addColorStop(0.25, '#d8f6ff');
        g.addColorStop(0.5, '#f2fcff');
        g.addColorStop(0.75, '#c8f0ff');
        g.addColorStop(1, '#78d2ee');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 70; i++) {
          ctx.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.55})`;
          ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 6, 22 + Math.random() * 65);
        }
      },
      aniso,
    ),
  );
  waterfall.wrapT = THREE.RepeatWrapping;
  waterfall.wrapS = THREE.RepeatWrapping;
  waterfall.repeat.set(1, 2);

  // Water ripple bump texture (linear space)
  const waterRipple = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 36; i++) {
          const cx = Math.random() * w;
          const cy = Math.random() * h;
          const r = 14 + Math.random() * 44;
          const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
          g.addColorStop(0, 'rgba(220,220,220,0.22)');
          g.addColorStop(0.5, 'rgba(90,90,90,0.18)');
          g.addColorStop(1, 'rgba(128,128,128,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      aniso,
      false,
    ),
  );
  waterRipple.wrapS = THREE.RepeatWrapping;
  waterRipple.wrapT = THREE.RepeatWrapping;
  waterRipple.repeat.set(3, 3);

  const aurora = track(
    makeCanvasTexture(
      256,
      128,
      (ctx, w, h) => {
        const gr = ctx.createLinearGradient(0, h, 0, 0);
        gr.addColorStop(0, 'rgba(255,255,255,0)');
        gr.addColorStop(0.32, 'rgba(255,255,255,0.65)');
        gr.addColorStop(0.6, 'rgba(255,255,255,0.32)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gr;
        ctx.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 6) {
          ctx.fillStyle = `rgba(255,255,255,${0.08 + Math.random() * 0.14})`;
          ctx.fillRect(x, 0, 2, h);
        }
      },
      aniso,
    ),
  );

  const wood = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#6c452a';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 2) {
          const shade = Math.sin(y * 0.18) * 14 + (Math.random() - 0.5) * 18;
          ctx.fillStyle = `rgba(${shade > 0 ? 225 : 28},${shade > 0 ? 175 : 14},${shade > 0 ? 125 : 8},${Math.abs(shade) / 110})`;
          ctx.fillRect(0, y, w, 2);
        }
        for (let y = 42; y < h; y += 42) {
          ctx.fillStyle = 'rgba(28,16,10,0.5)';
          ctx.fillRect(0, y, w, 2);
        }
      },
      aniso,
    ),
  );
  wood.wrapS = THREE.RepeatWrapping;
  wood.wrapT = THREE.RepeatWrapping;

  const woodBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 2) {
          const v = 108 + Math.floor(Math.sin(y * 0.25) * 18 + (Math.random() - 0.5) * 28);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(0, y, w, 2);
        }
        for (let y = 42; y < h; y += 42) {
          ctx.fillStyle = '#303030';
          ctx.fillRect(0, y, w, 3);
        }
      },
      aniso,
      false,
    ),
  );
  woodBump.wrapS = THREE.RepeatWrapping;
  woodBump.wrapT = THREE.RepeatWrapping;

  const stone = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#8b8698';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 360; i++) {
          const light = Math.random() > 0.5;
          ctx.fillStyle = light
            ? `rgba(240,238,255,${0.06 + Math.random() * 0.12})`
            : `rgba(38,34,54,${0.08 + Math.random() * 0.14})`;
          ctx.beginPath();
          ctx.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 10, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      aniso,
    ),
  );
  stone.wrapS = THREE.RepeatWrapping;
  stone.wrapT = THREE.RepeatWrapping;

  const stoneBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 500; i++) {
          const v = 70 + Math.floor(Math.random() * 115);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.beginPath();
          ctx.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 9, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      aniso,
      false,
    ),
  );
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;

  // Scalloped dark plum-indigo slate roof shingles with subtle moss flecks
  const slateShingle = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#2d1f3c';
        ctx.fillRect(0, 0, w, h);
        const rows = 8;
        const cols = 6;
        const rw = w / cols;
        const rh = h / rows;
        for (let r = 0; r < rows + 1; r++) {
          const offset = (r % 2) * (rw * 0.5);
          for (let c = -1; c < cols + 1; c++) {
            const x = c * rw + offset;
            const y = r * rh;
            const hue = 258 + Math.floor((Math.random() - 0.5) * 42);
            const sat = 24 + Math.floor(Math.random() * 18);
            const light = 18 + Math.floor(Math.random() * 14);
            ctx.fillStyle = `hsl(${hue},${sat}%,${light}%)`;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + rw, y);
            ctx.lineTo(x + rw, y + rh * 0.66);
            ctx.quadraticCurveTo(x + rw * 0.5, y + rh * 1.15, x, y + rh * 0.66);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = 'rgba(10,6,20,0.62)';
            ctx.lineWidth = 2;
            ctx.stroke();
            // Subtle pale moonlight edge along bottom of shingle
            ctx.strokeStyle = 'rgba(180,165,220,0.16)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x + 2, y + rh * 0.62);
            ctx.quadraticCurveTo(x + rw * 0.5, y + rh * 1.04, x + rw - 2, y + rh * 0.62);
            ctx.stroke();
            // Occasional mossy glint
            if (Math.random() < 0.16) {
              ctx.fillStyle = 'rgba(65,130,90,0.32)';
              ctx.beginPath();
              ctx.arc(x + rw * Math.random(), y + rh * (0.4 + Math.random() * 0.4), 4 + Math.random() * 5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      },
      aniso,
    ),
  );
  slateShingle.wrapS = THREE.RepeatWrapping;
  slateShingle.wrapT = THREE.RepeatWrapping;
  slateShingle.repeat.set(3, 3);

  const slateShingleBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#404040';
        ctx.fillRect(0, 0, w, h);
        const rows = 8;
        const cols = 6;
        const rw = w / cols;
        const rh = h / rows;
        for (let r = 0; r < rows + 1; r++) {
          const offset = (r % 2) * (rw * 0.5);
          for (let c = -1; c < cols + 1; c++) {
            const x = c * rw + offset;
            const y = r * rh;
            const g = ctx.createLinearGradient(0, y, 0, y + rh);
            g.addColorStop(0, '#787878');
            g.addColorStop(0.8, '#dcdcdc');
            g.addColorStop(1, '#202020');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + rw, y);
            ctx.lineTo(x + rw, y + rh * 0.66);
            ctx.quadraticCurveTo(x + rw * 0.5, y + rh * 1.15, x, y + rh * 0.66);
            ctx.closePath();
            ctx.fill();
          }
        }
      },
      aniso,
      false,
    ),
  );
  slateShingleBump.wrapS = THREE.RepeatWrapping;
  slateShingleBump.wrapT = THREE.RepeatWrapping;
  slateShingleBump.repeat.set(3, 3);

  // Warm aged limewash stucco plaster for Tudor half-timber walls
  const plaster = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#e7dac6';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 620; i++) {
          const warm = Math.random() > 0.45;
          ctx.fillStyle = warm
            ? `rgba(255,248,232,${0.06 + Math.random() * 0.12})`
            : `rgba(148,124,96,${0.06 + Math.random() * 0.12})`;
          ctx.beginPath();
          ctx.ellipse(
            Math.random() * w,
            Math.random() * h,
            4 + Math.random() * 20,
            4 + Math.random() * 14,
            Math.random() * Math.PI,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        // Subtle base weathering shadow
        const gr = ctx.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, 'rgba(90,72,56,0.12)');
        gr.addColorStop(0.25, 'rgba(0,0,0,0)');
        gr.addColorStop(0.85, 'rgba(0,0,0,0)');
        gr.addColorStop(1, 'rgba(72,62,48,0.18)');
        ctx.fillStyle = gr;
        ctx.fillRect(0, 0, w, h);
      },
      aniso,
    ),
  );
  plaster.wrapS = THREE.RepeatWrapping;
  plaster.wrapT = THREE.RepeatWrapping;

  const plasterBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 1200; i++) {
          const v = 95 + Math.floor(Math.random() * 68);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.beginPath();
          ctx.arc(Math.random() * w, Math.random() * h, 1.5 + Math.random() * 5, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      aniso,
      false,
    ),
  );
  plasterBump.wrapS = THREE.RepeatWrapping;
  plasterBump.wrapT = THREE.RepeatWrapping;

  // Coursed cottage stone masonry with mortar joints
  const masonry = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#48434e';
        ctx.fillRect(0, 0, w, h);
        const rows = 8;
        const rh = h / rows;
        for (let r = 0; r < rows; r++) {
          let x = r % 2 === 0 ? 0 : -20;
          const y = r * rh;
          while (x < w) {
            const bw = 34 + Math.random() * 34;
            const tone = 104 + Math.floor((Math.random() - 0.45) * 44);
            const warm = Math.floor((Math.random() - 0.35) * 18);
            ctx.fillStyle = `rgb(${tone + warm},${tone},${tone + 6})`;
            ctx.beginPath();
            ctx.roundRect(x + 2, y + 2, bw - 4, rh - 4, 5);
            ctx.fill();
            // subtle highlight
            ctx.fillStyle = 'rgba(255,248,236,0.12)';
            ctx.fillRect(x + 4, y + 4, bw - 8, 4);
            // occasional moss speck
            if (Math.random() < 0.14) {
              ctx.fillStyle = 'rgba(72,126,74,0.28)';
              ctx.beginPath();
              ctx.arc(x + bw * 0.5, y + rh - 4, 6 + Math.random() * 5, 0, Math.PI * 2);
              ctx.fill();
            }
            x += bw;
          }
        }
      },
      aniso,
    ),
  );
  masonry.wrapS = THREE.RepeatWrapping;
  masonry.wrapT = THREE.RepeatWrapping;
  masonry.repeat.set(2, 2);

  const masonryBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#2c2c2c';
        ctx.fillRect(0, 0, w, h);
        const rows = 8;
        const rh = h / rows;
        for (let r = 0; r < rows; r++) {
          let x = r % 2 === 0 ? 0 : -20;
          const y = r * rh;
          while (x < w) {
            const bw = 34 + Math.random() * 34;
            const v = 160 + Math.floor(Math.random() * 75);
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            ctx.beginPath();
            ctx.roundRect(x + 3, y + 3, bw - 6, rh - 6, 5);
            ctx.fill();
            x += bw;
          }
        }
      },
      aniso,
      false,
    ),
  );
  masonryBump.wrapS = THREE.RepeatWrapping;
  masonryBump.wrapT = THREE.RepeatWrapping;
  masonryBump.repeat.set(2, 2);

  // Luminous leaded stained-glass rose window texture
  const stainedGlass = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const cx = w / 2;
        const cy = h / 2;
        const bg = ctx.createRadialGradient(cx, cy, 8, cx, cy, 126);
        bg.addColorStop(0, '#fff7cf');
        bg.addColorStop(0.32, '#ffd06b');
        bg.addColorStop(0.62, '#d88aff');
        bg.addColorStop(0.86, '#5f7dff');
        bg.addColorStop(1, '#26183f');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Leaded petal rings
        ctx.strokeStyle = '#1b1424';
        ctx.lineWidth = 6;
        for (const r of [34, 72, 114]) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * 34, cy + Math.sin(ang) * 34);
          ctx.lineTo(cx + Math.cos(ang) * 124, cy + Math.sin(ang) * 124);
          ctx.stroke();
          // Golden star gem
          ctx.fillStyle = i % 2 === 0 ? '#ffe79e' : '#ff9ee0';
          ctx.beginPath();
          ctx.arc(cx + Math.cos(ang + 0.39) * 53, cy + Math.sin(ang + 0.39) * 53, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      },
      aniso,
    ),
  );

  // Ancient furrowed oak bark
  const bark = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#3c2c24';
        ctx.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 3) {
          const tone = 42 + Math.floor(Math.sin(x * 0.32) * 16 + Math.random() * 20);
          ctx.fillStyle = `rgb(${tone + 14},${tone + 2},${tone - 4})`;
          ctx.fillRect(x, 0, 2 + Math.random() * 2, h);
        }
        for (let i = 0; i < 180; i++) {
          ctx.strokeStyle = 'rgba(20,12,10,0.45)';
          ctx.lineWidth = 1.5;
          const x = Math.random() * w;
          const y = Math.random() * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + (Math.random() - 0.5) * 10, y + 25, x + (Math.random() - 0.5) * 8, y + 55);
          ctx.stroke();
        }
      },
      aniso,
    ),
  );
  bark.wrapS = THREE.RepeatWrapping;
  bark.wrapT = THREE.RepeatWrapping;
  bark.repeat.set(2, 3);

  const barkBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#707070';
        ctx.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 3) {
          const v = 90 + Math.floor(Math.sin(x * 0.32) * 45 + (Math.random() - 0.5) * 40);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, 0, 3, h);
        }
      },
      aniso,
      false,
    ),
  );
  barkBump.wrapS = THREE.RepeatWrapping;
  barkBump.wrapT = THREE.RepeatWrapping;
  barkBump.repeat.set(2, 3);

  // Realistic soft-cratered full moon texture
  const moonSurface = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const g = ctx.createRadialGradient(w * 0.42, h * 0.4, 20, w * 0.5, h * 0.5, w * 0.52);
        g.addColorStop(0, '#fffef7');
        g.addColorStop(0.65, '#f0f1fa');
        g.addColorStop(1, '#cfd6f0');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 42; i++) {
          const cx = Math.random() * w;
          const cy = Math.random() * h;
          const r = 6 + Math.random() * 28;
          ctx.fillStyle = `rgba(145,152,188,${0.08 + Math.random() * 0.12})`;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      aniso,
    ),
  );

  const createIrisTexture = (innerHex: string, outerHex: string, rimHex: string) =>
    track(
      makeCanvasTexture(
        128,
        128,
        (ctx) => {
          const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 60);
          g.addColorStop(0, innerHex);
          g.addColorStop(0.6, outerHex);
          g.addColorStop(0.92, rimHex);
          g.addColorStop(1, '#120c14');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 128, 128);
          // Delicate iris fiber streaks
          ctx.save();
          ctx.translate(64, 64);
          for (let i = 0; i < 48; i++) {
            const ang = (i / 48) * Math.PI * 2;
            ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.22)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(Math.cos(ang) * 18, Math.sin(ang) * 18);
            ctx.lineTo(Math.cos(ang) * 56, Math.sin(ang) * 56);
            ctx.stroke();
          }
          ctx.restore();
        },
        aniso,
      ),
    );

  const getEmoji = (emoji: string): THREE.CanvasTexture => {
    const cached = emojiCache.get(emoji);
    if (cached) return cached;
    const t = track(
      makeCanvasTexture(
        128,
        128,
        (ctx) => {
          ctx.clearRect(0, 0, 128, 128);
          ctx.font = '88px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(emoji, 64, 68);
        },
        aniso,
      ),
    );
    emojiCache.set(emoji, t);
    return t;
  };

  const createEmojiSprite = (emoji: string, size = 1): THREE.Sprite => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getEmoji(emoji),
        transparent: true,
        depthWrite: false,
      }),
    );
    s.scale.set(size, size, 1);
    return s;
  };

  const createLabel = (text: string, size = 1.6): THREE.Sprite => {
    const t = track(
      makeCanvasTexture(
        320,
        80,
        (ctx) => {
          ctx.font = '700 42px Georgia, serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(0,0,0,0.9)';
          ctx.shadowBlur = 12;
          ctx.fillStyle = '#fff9f0';
          ctx.fillText(text, 160, 42);
        },
        aniso,
      ),
    );
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: t,
        transparent: true,
        depthWrite: false,
      }),
    );
    s.scale.set(size * 2.2, size * 0.55, 1);
    return s;
  };

  const createHalo = (color: number, size: number, opacity = 0.85): THREE.Sprite => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow,
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    s.scale.set(size, size, 1);
    return s;
  };

  const createGroundTexture = (baseHex: string, spotHex: string, lightHex: string) => {
    const t = track(
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = baseHex;
          ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 380; i++) {
            ctx.fillStyle = Math.random() > 0.45 ? spotHex : lightHex;
            ctx.globalAlpha = 0.08 + Math.random() * 0.16;
            ctx.beginPath();
            ctx.ellipse(
              Math.random() * w,
              Math.random() * h,
              5 + Math.random() * 20,
              4 + Math.random() * 14,
              Math.random() * Math.PI,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        },
        aniso,
      ),
    );
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(10, 10);
    return t;
  };

  const createGroundBump = () => {
    const t = track(
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#808080';
          ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 900; i++) {
            const v = 78 + Math.floor(Math.random() * 100);
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            ctx.beginPath();
            ctx.arc(Math.random() * w, Math.random() * h, 1.5 + Math.random() * 6, 0, Math.PI * 2);
            ctx.fill();
          }
        },
        aniso,
        false,
      ),
    );
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(12, 12);
    return t;
  };

  return {
    glow,
    contactShadow,
    furBump,
    furRoughness,
    furTuftAlpha,
    pandaCoat,
    tigerCoat,
    tigerLegCoat,
    kittenCoat,
    wolfCoat,
    bamboo,
    waterfall,
    waterRipple,
    aurora,
    wood,
    woodBump,
    stone,
    stoneBump,
    slateShingle,
    slateShingleBump,
    plaster,
    plasterBump,
    masonry,
    masonryBump,
    stainedGlass,
    bark,
    barkBump,
    moonSurface,
    noseBump,
    createIrisTexture,
    getEmoji,
    createLabel,
    createHalo,
    createEmojiSprite,
    createGroundTexture,
    createGroundBump,
    dispose: () => {
      disposables.forEach((t) => t.dispose());
      disposables.length = 0;
      emojiCache.clear();
    },
  };
}
