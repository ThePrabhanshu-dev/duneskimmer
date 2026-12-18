// Procedural 3D world for DUNESKIMMER, drawn with Three.js.
// All geometry, textures and particle effects are generated at runtime.

import * as THREE from 'three';
import type { SkimRun } from './core';
import { Rng } from './rng';
import type { Actor, ActorKind, Mode, RunEvent, Trail } from './types';

const TAU = Math.PI * 2;
const VIEW_AHEAD = 322;
const VIEW_BEHIND = 16;
const RIBBON_BACK = 56;
const RIBBON_LENGTH = 440;
const RIBBON_STEP = 5;
const RIBBON_SNAP = 5;
const RIBBON_SEGS = Math.ceil(RIBBON_LENGTH / RIBBON_STEP);
const COLS = 13;
const MAX_PARTICLES = 280;

function clampNum(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Trail centreline: two slow sine waves make the road wind through the dunes. */
function centerX(d: number): number {
  return 5.6 * Math.sin(d * 0.0052 + 0.7) + 2.3 * Math.sin(d * 0.0113 + 2.1);
}

function duneHeight(d: number): number {
  return 6.6 + 2.6 * Math.sin(d * 0.011 + 1.3) + 1.8 * Math.sin(d * 0.027 + 0.4);
}

/** Height of the terrain at a lateral offset from the centreline. */
function groundY(off: number, d: number, hw: number): number {
  const a = Math.abs(off);
  if (a <= hw) return 0;
  if (a <= hw + 1.3) return (0.04 * (a - hw)) / 1.3;
  if (a <= hw + 4.5) return 0.04 + (0.41 * (a - hw - 1.3)) / 3.2;
  const t = Math.min(1, (a - (hw + 4.5)) / (50 - hw - 4.5));
  return 0.45 + (duneHeight(d) - 0.45) * t ** 1.25;
}

function columnOffsets(hw: number): number[] {
  return [-52, -36, -25, -(hw + 4.5), -(hw + 1.3), -hw, 0, hw, hw + 1.3, hw + 4.5, 25, 36, 52];
}

// ------------------------------------------------------------------ textures

function drawCanvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (g) draw(g);
  return canvas;
}

function makeGlowTexture(): HTMLCanvasElement {
  return drawCanvas(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.22, 'rgba(255,255,255,0.64)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.2)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}

function makeCloudTexture(): HTMLCanvasElement {
  return drawCanvas(256, 128, (g) => {
    const blobs: Array<[number, number, number]> = [
      [58, 74, 48],
      [102, 60, 58],
      [152, 68, 52],
      [198, 80, 36],
      [88, 88, 44],
      [136, 90, 42],
    ];
    for (const [x, y, r] of blobs) {
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.5)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
}

function makeShadowTexture(): HTMLCanvasElement {
  return drawCanvas(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,0.72)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.35)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}

function makeRailTexture(): HTMLCanvasElement {
  return drawCanvas(16, 64, (g) => {
    g.clearRect(0, 0, 16, 64);
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.roundRect(3, 6, 10, 36, 5);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.roundRect(3, 48, 10, 8, 4);
    g.fill();
  });
}

function makeSpireTexture(rock: string, rockDeep: string): HTMLCanvasElement {
  return drawCanvas(32, 128, (g) => {
    g.fillStyle = rockDeep;
    g.fillRect(0, 0, 32, 128);
    const rng = new Rng(0x5eed11);
    const bands = [0, 9, 20, 29, 42, 56, 65, 78, 92, 103, 114, 128];
    for (let i = 0; i < bands.length - 1; i++) {
      const y0 = bands[i]!;
      const y1 = bands[i + 1]!;
      g.globalAlpha = i % 2 === 0 ? 0.75 : 0.4;
      g.fillStyle = rock;
      g.fillRect(0, y0, 32, y1 - y0);
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(0,0,0,0.2)';
      g.fillRect(0, y1 - 1, 32, 1);
    }
    for (let i = 0; i < 46; i++) {
      g.fillStyle = rng.chance(0.5) ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.16)';
      g.fillRect(rng.int(0, 31), rng.int(0, 127), 2, rng.int(1, 4));
    }
  });
}

function makeRiftTexture(glow: string, hot: string, wide: boolean): HTMLCanvasElement {
  const W = wide ? 512 : 384;
  const H = 256;
  return drawCanvas(W, H, (g) => {
    const rng = new Rng(wide ? 0x77aa11 : 0x55cc22);
    const steps = wide ? 26 : 15;
    const top: Array<[number, number]> = [];
    const bottom: Array<[number, number]> = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = t * W;
      const env = Math.sin(t * Math.PI) ** 0.35;
      const depth = wide ? 1.25 : 1;
      top.push([x, 74 - env * 12 + Math.sin(i * 1.9) * 10 + rng.range(-13, 13) * depth]);
      bottom.push([x, 184 + env * 12 + Math.sin(i * 2.3 + 1.2) * 10 + rng.range(-13, 13) * depth]);
    }
    const outline = (points: Array<[number, number]>): void => {
      g.beginPath();
      points.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    };
    // Dark void core.
    g.beginPath();
    top.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    for (let i = bottom.length - 1; i >= 0; i--) g.lineTo(bottom[i]![0], bottom[i]![1]);
    g.closePath();
    g.fillStyle = '#090513';
    g.fill();
    // Glowing lips.
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.shadowColor = glow;
    g.shadowBlur = 26;
    g.strokeStyle = glow;
    g.lineWidth = wide ? 11 : 9;
    outline(top);
    g.stroke();
    outline(bottom);
    g.stroke();
    g.shadowBlur = 8;
    g.strokeStyle = hot;
    g.lineWidth = 3.5;
    outline(top);
    g.stroke();
    outline(bottom);
    g.stroke();
    g.shadowBlur = 0;
    // Inner fissures.
    g.globalAlpha = 0.55;
    g.strokeStyle = glow;
    g.lineWidth = 2;
    for (let k = 0; k < (wide ? 7 : 4); k++) {
      const x0 = (k + 0.5) / (wide ? 7 : 4) * W + rng.range(-20, 20);
      g.beginPath();
      g.moveTo(x0, 108 + rng.range(-8, 8));
      g.lineTo(x0 + rng.range(-26, 26), 132 + rng.range(-12, 12));
      g.lineTo(x0 + rng.range(-40, 40), 152 + rng.range(-8, 8));
      g.stroke();
    }
    g.globalAlpha = 1;
  });
}

function makePlanetTexture(colors: [string, string, string]): HTMLCanvasElement {
  return drawCanvas(512, 512, (g) => {
    const cx = 256;
    const cy = 256;
    const tilt = -0.36;
    const ringHalf = (front: boolean): void => {
      g.save();
      g.translate(cx, cy);
      g.rotate(tilt);
      g.scale(1, 0.3);
      g.beginPath();
      g.arc(0, 0, 212, front ? 0 : Math.PI, front ? Math.PI : TAU);
      g.strokeStyle = colors[2];
      g.globalAlpha = 0.55;
      g.lineWidth = 44;
      g.stroke();
      g.beginPath();
      g.arc(0, 0, 230, front ? 0 : Math.PI, front ? Math.PI : TAU);
      g.strokeStyle = colors[0];
      g.globalAlpha = 0.5;
      g.lineWidth = 10;
      g.stroke();
      g.beginPath();
      g.arc(0, 0, 190, front ? 0 : Math.PI, front ? Math.PI : TAU);
      g.strokeStyle = colors[1];
      g.globalAlpha = 0.45;
      g.lineWidth = 12;
      g.stroke();
      g.restore();
      g.globalAlpha = 1;
    };

    ringHalf(false);

    // Planet body.
    g.save();
    g.beginPath();
    g.arc(cx, cy, 132, 0, TAU);
    g.clip();
    const grad = g.createRadialGradient(cx + 72, cy - 86, 8, cx, cy, 150);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(0.45, colors[1]);
    grad.addColorStop(1, colors[2]);
    g.fillStyle = grad;
    g.fillRect(cx - 140, cy - 140, 280, 280);
    // Soft cloud bands.
    g.globalAlpha = 0.22;
    for (let i = 0; i < 7; i++) {
      g.strokeStyle = i % 2 === 0 ? colors[0] : colors[2];
      g.lineWidth = 10 + (i % 3) * 6;
      g.beginPath();
      const y = cy - 86 + i * 28;
      g.ellipse(cx, y, 160, 26 + (i % 2) * 12, -0.08, 0, TAU);
      g.stroke();
    }
    g.globalAlpha = 1;
    // Night side.
    const shade = g.createLinearGradient(cx - 120, cy + 110, cx + 30, cy - 20);
    shade.addColorStop(0, 'rgba(8,6,28,0.78)');
    shade.addColorStop(0.55, 'rgba(8,6,28,0.18)');
    shade.addColorStop(1, 'rgba(8,6,28,0)');
    g.fillStyle = shade;
    g.fillRect(cx - 140, cy - 140, 280, 280);
    g.restore();

    ringHalf(true);
  });
}

// ------------------------------------------------------------------ particles

class Particles {
  readonly points: THREE.Points;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;

  private readonly px = new Float32Array(MAX_PARTICLES);
  private readonly py = new Float32Array(MAX_PARTICLES);
  private readonly pz = new Float32Array(MAX_PARTICLES);
  private readonly vx = new Float32Array(MAX_PARTICLES);
  private readonly vy = new Float32Array(MAX_PARTICLES);
  private readonly vz = new Float32Array(MAX_PARTICLES);
  private readonly life = new Float32Array(MAX_PARTICLES);
  private readonly maxLife = new Float32Array(MAX_PARTICLES);
  private readonly baseSize = new Float32Array(MAX_PARTICLES);
  private readonly gravity = new Float32Array(MAX_PARTICLES);
  private readonly drag = new Float32Array(MAX_PARTICLES);
  private cursor = 0;

  constructor() {
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3).setUsage(
      THREE.DynamicDrawUsage,
    );
    this.colAttr = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3).setUsage(
      THREE.DynamicDrawUsage,
    );
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES), 1).setUsage(
      THREE.DynamicDrawUsage,
    );
    this.alphaAttr = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES), 1).setUsage(
      THREE.DynamicDrawUsage,
    );
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('aColor', this.colAttr);
    this.geo.setAttribute('aSize', this.sizeAttr);
    this.geo.setAttribute('aAlpha', this.alphaAttr);

    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uScale;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(1.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.06, d) * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vColor, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  setScale(scale: number): void {
    this.mat.uniforms.uScale!.value = scale;
  }

  spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    color: THREE.Color,
    gravity = 0,
    drag = 1.4,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.baseSize[i] = size;
    this.gravity[i] = gravity;
    this.drag[i] = drag;
    this.posAttr.setXYZ(i, x, y, z);
    this.colAttr.setXYZ(i, color.r, color.g, color.b);
    this.sizeAttr.setX(i, size);
    this.alphaAttr.setX(i, 1);
  }

  update(dt: number): void {
    const pos = this.posAttr.array as Float32Array;
    const size = this.sizeAttr.array as Float32Array;
    const alpha = this.alphaAttr.array as Float32Array;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        alpha[i] = 0;
        size[i] = 0;
        pos[i * 3 + 1] = -999;
        continue;
      }
      const d = Math.exp(-dt * this.drag[i]!);
      this.vx[i] *= d;
      this.vy[i] = this.vy[i] * d - this.gravity[i]! * dt;
      this.vz[i] *= d;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      pos[i * 3] = this.px[i]!;
      pos[i * 3 + 1] = this.py[i]!;
      pos[i * 3 + 2] = this.pz[i]!;
      const k = this.life[i] / this.maxLife[i];
      alpha[i] = k * k * (3 - 2 * k);
      size[i] = this.baseSize[i]! * (0.6 + 0.4 * k);
    }
    this.posAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ------------------------------------------------------------------ scene

interface DecorItem {
  mesh: THREE.Mesh;
  d: number;
}

interface ActorKit {
  crystalGeo: THREE.BufferGeometry;
  crystalMat: THREE.MeshStandardMaterial;
  boulderGeo: THREE.BufferGeometry;
  boulderMat: THREE.MeshStandardMaterial;
  shardGeo: THREE.BufferGeometry;
  shardMat: THREE.MeshStandardMaterial;
  barGeo: THREE.BufferGeometry;
  barMat: THREE.MeshStandardMaterial;
  hoopGeo: THREE.BufferGeometry;
  hoopMat: THREE.MeshStandardMaterial;
  wispGeo: THREE.BufferGeometry;
  wispMat: THREE.MeshBasicMaterial;
  riftPlaneGeo: THREE.BufferGeometry;
  riftNarrowMat: THREE.MeshBasicMaterial;
  riftWideMat: THREE.MeshBasicMaterial;
  goldGlow: THREE.SpriteMaterial;
  mintGlow: THREE.SpriteMaterial;
  hoopGlow: THREE.SpriteMaterial;
  hazardGlow: THREE.SpriteMaterial;
}

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uBottom;
  uniform vec3 uSunColor;
  uniform vec3 uSunDisc;
  uniform vec3 uSunDir;
  uniform vec3 uAuroraA;
  uniform vec3 uAuroraB;
  uniform float uTime;
  uniform float uStars;
  uniform float uAurora;
  uniform float uFlash;
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.48));
    col = mix(col, uBottom, smoothstep(0.0, -0.38, h));

    vec3 sunN = normalize(uSunDir);
    float sd = max(dot(d, sunN), 0.0);
    col += uSunColor * (pow(sd, 8.0) * 0.3 + pow(sd, 64.0) * 0.48);
    float disc = smoothstep(0.9976, 0.9984, sd);
    col = mix(col, uSunDisc, disc);
    float ring = smoothstep(0.9948, 0.996, sd) * (1.0 - smoothstep(0.9962, 0.9972, sd));
    col += uSunColor * ring * 0.3;

    if (uStars > 0.001 && h > 0.02) {
      vec2 uv = vec2(atan(d.z, d.x) * 1.55, asin(clamp(h, -1.0, 1.0)) * 3.1) * 15.0;
      vec2 id = floor(uv);
      vec2 f = fract(uv) - 0.5;
      float rnd = hash21(id);
      if (rnd > 0.87) {
        vec2 off = (vec2(hash21(id + 1.3), hash21(id + 7.1)) - 0.5) * 0.6;
        float dist = length(f - off);
        float tw = 0.6 + 0.4 * sin(uTime * (1.0 + rnd * 2.5) + rnd * 40.0);
        col += vec3(1.0, 0.94, 0.86) * smoothstep(0.06, 0.0, dist) * tw * uStars * smoothstep(0.03, 0.22, h);
      }
    }

    if (uAurora > 0.001) {
      float band = smoothstep(0.04, 0.2, h) * (1.0 - smoothstep(0.4, 0.75, h));
      float x = atan(d.x, -d.z);
      float w1 = 0.5 + 0.5 * sin(x * 4.2 + uTime * 0.2 + sin(x * 2.1 + uTime * 0.12) * 1.9);
      float w2 = 0.5 + 0.5 * sin(x * 3.1 - uTime * 0.15 + 1.7 + sin(x * 1.3) * 1.2);
      float curtain = pow(w1, 3.0) * smoothstep(0.0, 0.3, h);
      float curtain2 = pow(w2, 4.0) * smoothstep(0.08, 0.4, h);
      col += (uAuroraA * curtain + uAuroraB * curtain2) * band * uAurora * 0.8;
    }

    col += vec3(0.66, 0.64, 1.0) * uFlash * (0.35 * smoothstep(0.0, 0.6, h) + 0.12);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class GameScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly trail: Trail;
  private readonly palette: Trail['palette'];
  private readonly mode: Mode;
  private readonly hw: number;

  private readonly skyGroup = new THREE.Group();
  private readonly farGroup = new THREE.Group();
  private readonly dynamicGroup = new THREE.Group();
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly hemi: THREE.HemisphereLight;

  private readonly disposables: Array<{ dispose(): void }> = [];

  private time = 0;
  private flash = 0;
  private flashTimer = 2.5;
  private shake = 0;
  private height = 1;
  private aspect = 1;
  private portrait = false;
  private baseFov = 60;
  private fov = 60;
  private camX = 0;
  private camY = 4.5;

  // Ground
  private readonly ribbonGeo: THREE.BufferGeometry;
  private readonly colOffsets: number[];
  private readonly colColors: THREE.Color[];
  private ribbonBase = NaN;
  private readonly railGeo: THREE.BufferGeometry;
  private readonly railTex: THREE.CanvasTexture;
  private readonly railMat: THREE.MeshBasicMaterial;

  // Craft
  private readonly craft = new THREE.Group();
  private readonly craftGlowMat: THREE.SpriteMaterial;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly shadow: THREE.Mesh;
  private readonly wingMat: THREE.MeshStandardMaterial;
  private readonly hullMat: THREE.MeshStandardMaterial;
  private readonly accentMat: THREE.MeshStandardMaterial;
  private readonly scarf: THREE.Mesh;
  private wakeTimer = 0;

  // Actors
  private readonly kit: ActorKit;
  private readonly views = new Map<number, THREE.Group>();
  private readonly pools = new Map<ActorKind, THREE.Group[]>();
  private scanCursor = 0;

  // Decor
  private readonly decorRng: Rng;
  private readonly spires: DecorItem[] = [];
  private readonly rocks: DecorItem[] = [];
  private readonly shards: DecorItem[] = [];
  private spireCursor = 14;
  private rockCursor = 8;
  private shardCursor = 26;
  private readonly decorate: {
    placeSpire: (item: DecorItem) => void;
    placeRock: (item: DecorItem) => void;
    placeShard: (item: DecorItem) => void;
  };

  // Finish gate
  private finishHalo: THREE.Mesh | null = null;
  private finishHaloInner: THREE.Mesh | null = null;

  private readonly particles: Particles;
  private readonly colors: Record<
    'gold' | 'goldGlow' | 'hazard' | 'hazardGlow' | 'hoop' | 'wisp' | 'glow' | 'particle' | 'white',
    THREE.Color
  >;
  private readonly clouds: Array<{ sprite: THREE.Sprite; speed: number }> = [];

  constructor(canvas: HTMLCanvasElement, trail: Trail, mode: Mode) {
    this.trail = trail;
    this.palette = trail.palette;
    this.mode = mode;
    this.hw = trail.width;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setClearColor(this.palette.fog, 1);

    this.scene.fog = new THREE.Fog(this.palette.fog, 75, 330);
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2600);
    this.scene.add(this.skyGroup, this.farGroup, this.dynamicGroup);

    this.hemi = new THREE.HemisphereLight(
      this.palette.hemiSky,
      this.palette.hemiGround,
      this.palette.hemiIntensity,
    );
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(this.palette.dirColor, this.palette.dirIntensity);
    sun.position.set(...this.palette.dirFrom).multiplyScalar(60);
    this.scene.add(sun);

    this.colors = {
      gold: new THREE.Color(this.palette.crystal),
      goldGlow: new THREE.Color(this.palette.crystalGlow),
      hazard: new THREE.Color(this.palette.hazard),
      hazardGlow: new THREE.Color(this.palette.hazardGlow),
      hoop: new THREE.Color(this.palette.hoop),
      wisp: new THREE.Color(this.palette.wisp),
      glow: new THREE.Color(this.palette.craftGlow),
      particle: new THREE.Color(this.palette.particle),
      white: new THREE.Color('#fff6e8'),
    };

    this.colOffsets = columnOffsets(this.hw);
    this.colColors = this.buildColumnColors();

    // Shared soft textures (glow halos and cloud puffs).
    this.sharedGlow = this.tex(this.makeTexture(makeGlowTexture()));
    this.sharedCloud = this.tex(this.makeTexture(makeCloudTexture()));

    // Sky shader.
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(this.palette.skyTop) },
        uHorizon: { value: new THREE.Color(this.palette.skyHorizon) },
        uBottom: { value: new THREE.Color(this.palette.skyBottom) },
        uSunColor: { value: new THREE.Color(this.palette.sunColor) },
        uSunDisc: { value: new THREE.Color(this.palette.sunDisc) },
        uSunDir: { value: new THREE.Vector3(...this.palette.sunDir).normalize() },
        uAuroraA: { value: new THREE.Color(this.palette.auroraA) },
        uAuroraB: { value: new THREE.Color(this.palette.auroraB) },
        uTime: { value: 0 },
        uStars: { value: this.palette.stars },
        uAurora: { value: this.palette.aurora },
        uFlash: { value: 0 },
      },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    const skyGeo = this.geo(new THREE.SphereGeometry(1000, 40, 24));
    const skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    skyMesh.renderOrder = -100;
    skyMesh.frustumCulled = false;
    this.skyGroup.add(skyMesh);
    this.disposables.push(this.skyMat);

    this.buildSkyDressing();
    this.buildMountains();

    // Ground ribbon.
    const { geo: ribbonGeo, mesh: ribbonMesh } = this.buildRibbon();
    this.ribbonGeo = ribbonGeo;
    this.scene.add(ribbonMesh);

    // Glowing rails.
    this.railTex = this.tex(this.makeTexture(makeRailTexture()));
    this.railMat = this.mat(
      new THREE.MeshBasicMaterial({
        map: this.railTex,
        color: this.palette.rail,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true,
        toneMapped: false,
      }),
    );
    const rails = this.buildRails();
    this.railGeo = rails.geo;
    this.scene.add(rails.mesh);

    // Actor templates.
    this.kit = this.buildActorKit();

    // Decor.
    this.decorRng = new Rng(this.trail.seed ^ 0x3c6ef3);
    this.decorate = this.buildDecor();

    // Craft.
    this.craftGlowMat = this.mat(
      new THREE.SpriteMaterial({
        map: this.sharedGlow,
        color: this.palette.craftGlow,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
        fog: false,
      }),
    );
    this.hullMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: this.palette.craftHull,
        roughness: 0.45,
        metalness: 0.15,
        flatShading: true,
      }),
    );
    this.accentMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: this.palette.craftAccent,
        roughness: 0.4,
        metalness: 0.1,
        emissive: this.palette.craftAccent,
        emissiveIntensity: 0.18,
        flatShading: true,
      }),
    );
    this.wingMat = this.mat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.55,
        metalness: 0.05,
        flatShading: true,
        side: THREE.DoubleSide,
        emissive: this.palette.craftSail,
        emissiveIntensity: 0.14,
      }),
    );
    this.scarf = this.buildCraft();
    this.scene.add(this.craft);

    // Ground shadow blob.
    const shadowTex = this.tex(this.makeTexture(makeShadowTexture()));
    this.shadowMat = this.mat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.42,
        fog: false,
      }),
    );
    const shadowGeo = this.geo(new THREE.PlaneGeometry(1, 1));
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(shadowGeo, this.shadowMat);
    this.shadow.scale.set(2.3, 1, 3.4);
    this.shadow.renderOrder = 1;
    this.scene.add(this.shadow);

    // Finish gate.
    if (this.mode === 'trail') this.buildFinish();

    // Particles.
    this.particles = new Particles();
    this.scene.add(this.particles.points);

    // Start with a sensible default camera framing until resize() is called.
    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
    this.camX = centerX(4);
    this.camY = this.portrait ? 5.4 : 4.5;
    this.camera.position.set(this.camX, this.camY, 9);
    this.camera.lookAt(centerX(24), 1.4, -26);
  }

  private readonly sharedGlow: THREE.Texture;
  private readonly sharedCloud: THREE.Texture;

  // ------------------------------------------------------------- helpers

  private track<T extends { dispose(): void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    return this.track(g);
  }

  private mat<T extends THREE.Material>(m: T): T {
    return this.track(m);
  }

  private tex<T extends THREE.Texture>(t: T): T {
    t.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(t);
    return t;
  }

  private makeTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return tex;
  }

  // ---------------------------------------------------------------- build

  private buildColumnColors(): THREE.Color[] {
    const p = this.palette;
    const deep = new THREE.Color(p.duneDeep);
    const dune = new THREE.Color(p.dune);
    const edge = new THREE.Color(p.pathEdge);
    const center = new THREE.Color(p.pathCenter);
    return [
      deep.clone(),
      deep.clone().lerp(dune, 0.5),
      dune.clone(),
      dune.clone().lerp(deep, 0.18),
      dune.clone().lerp(edge, 0.6),
      edge.clone(),
      center.clone(),
      edge.clone(),
      dune.clone().lerp(edge, 0.6),
      dune.clone(),
      dune.clone(),
      deep.clone().lerp(dune, 0.5),
      deep.clone(),
    ];
  }

  private buildSkyDressing(): void {
    const p = this.palette;
    // Stars.
    if (p.stars > 0.001) {
      const rng = new Rng(this.trail.seed ^ 0x57a25);
      const count = 420;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const az = rng.range(0, TAU);
        const el = Math.asin(rng.range(0.04, 1));
        const r = 1400;
        positions[i * 3] = Math.cos(el) * Math.cos(az) * r;
        positions[i * 3 + 1] = Math.sin(el) * r;
        positions[i * 3 + 2] = Math.cos(el) * Math.sin(az) * r;
      }
      const starGeo = this.geo(new THREE.BufferGeometry());
      starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const starMat = this.mat(
        new THREE.PointsMaterial({
          color: '#fff3dc',
          size: 2.4,
          sizeAttenuation: false,
          transparent: true,
          opacity: p.stars,
          depthWrite: false,
          fog: false,
          toneMapped: false,
        }),
      );
      const stars = new THREE.Points(starGeo, starMat);
      stars.frustumCulled = false;
      this.skyGroup.add(stars);
    }

    // Ringed planet.
    if (p.planet) {
      const planetTex = this.tex(this.makeTexture(makePlanetTexture(p.planet.colors)));
      const planetMat = this.mat(
        new THREE.SpriteMaterial({
          map: planetTex,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          fog: false,
        }),
      );
      const planet = new THREE.Sprite(planetMat);
      const dir = new THREE.Vector3(...p.planet.dir).normalize();
      planet.position.copy(dir.multiplyScalar(1250));
      planet.scale.setScalar(p.planet.size * 2.05);
      this.skyGroup.add(planet);
    }

    // Warm sun flare.
    const flareMat = this.mat(
      new THREE.SpriteMaterial({
        map: this.sharedGlow,
        color: p.sunColor,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        fog: false,
      }),
    );
    const flare = new THREE.Sprite(flareMat);
    const sunDir = new THREE.Vector3(...p.sunDir).normalize();
    flare.position.copy(sunDir.multiplyScalar(1150));
    flare.scale.setScalar(520);
    this.skyGroup.add(flare);
  }

  private buildMountains(): void {
    const p = this.palette;
    const rng = new Rng(this.trail.seed ^ 0x77aa33);
    const farMat = this.mat(new THREE.MeshBasicMaterial({ color: p.mountainFar, fog: false }));
    const nearMat = this.mat(new THREE.MeshBasicMaterial({ color: p.mountainNear, fog: false }));
    const peakGeo = this.geo(new THREE.ConeGeometry(1, 1, 5, 1));
    const mesaGeo = this.geo(new THREE.CylinderGeometry(0.72, 1, 1, 6, 1));

    const addPeak = (
      mat: THREE.MeshBasicMaterial,
      angle: number,
      radius: number,
      height: number,
      width: number,
    ): void => {
      const mesh = new THREE.Mesh(peakGeo, mat);
      mesh.position.set(Math.sin(angle) * radius, height / 2 - 16, -Math.cos(angle) * radius);
      mesh.scale.set(width, height, width * 0.85);
      mesh.rotation.y = rng.range(0, TAU);
      this.farGroup.add(mesh);
    };

    // Far ridge.
    for (let i = 0; i < 19; i++) {
      const angle = -1.35 + (i / 18) * 2.7 + rng.range(-0.07, 0.07);
      addPeak(farMat, angle, rng.range(620, 780), rng.range(120, 235), rng.range(75, 150));
    }
    // Near ridge.
    for (let i = 0; i < 15; i++) {
      const angle = -1.4 + (i / 14) * 2.8 + rng.range(-0.09, 0.09);
      addPeak(nearMat, angle, rng.range(390, 500), rng.range(60, 128), rng.range(46, 88));
    }
    // Flat-topped mesas on the near ridge.
    for (let i = 0; i < 6; i++) {
      const angle = -1.25 + (i / 5) * 2.5 + rng.range(-0.12, 0.12);
      const radius = rng.range(300, 380);
      const height = rng.range(46, 82);
      const width = rng.range(34, 62);
      const mesh = new THREE.Mesh(mesaGeo, nearMat);
      mesh.position.set(Math.sin(angle) * radius, height / 2 - 14, -Math.cos(angle) * radius);
      mesh.scale.set(width, height, width * 0.8);
      mesh.rotation.y = rng.range(0, TAU);
      this.farGroup.add(mesh);
    }

    // Soft clouds.
    for (let i = 0; i < p.cloudCount; i++) {
      const cloudMat = this.mat(
        new THREE.SpriteMaterial({
          map: this.sharedCloud,
          color: p.cloud,
          transparent: true,
          opacity: 0.36 + rng.range(0, 0.14),
          depthWrite: false,
          fog: false,
        }),
      );
      const sprite = new THREE.Sprite(cloudMat);
      sprite.position.set(rng.range(-620, 620), rng.range(58, 140), rng.range(-720, -380));
      const w = rng.range(260, 470);
      sprite.scale.set(w, w * rng.range(0.3, 0.42), 1);
      this.farGroup.add(sprite);
      this.clouds.push({ sprite, speed: rng.range(2.5, 7) });
    }
  }

  private buildRibbon(): { geo: THREE.BufferGeometry; mesh: THREE.Mesh } {
    const vertCount = (RIBBON_SEGS + 1) * COLS;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const indices: number[] = [];
    for (let i = 0; i < RIBBON_SEGS; i++) {
      for (let c = 0; c < COLS - 1; c++) {
        const a = i * COLS + c;
        const b = a + 1;
        const d = a + COLS;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }
    const geo = this.geo(new THREE.BufferGeometry());
    const posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', colAttr);
    geo.setIndex(indices);
    const mat = this.mat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 1,
        metalness: 0,
        flatShading: true,
        side: THREE.DoubleSide,
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return { geo, mesh };
  }

  private rebuildRibbon(base: number): void {
    const pos = this.ribbonGeo.getAttribute('position') as THREE.BufferAttribute;
    const col = this.ribbonGeo.getAttribute('color') as THREE.BufferAttribute;
    const hw = this.hw;
    let vi = 0;
    for (let i = 0; i <= RIBBON_SEGS; i++) {
      const dd = base + i * RIBBON_STEP;
      const cx = centerX(dd);
      const shade = 0.94 + 0.06 * Math.sin(dd * 0.06 + 0.5);
      for (let c = 0; c < COLS; c++) {
        const off = this.colOffsets[c]!;
        pos.setXYZ(vi, cx + off, groundY(off, dd, hw), -dd);
        const bc = this.colColors[c]!;
        const stripe = shade + 0.02 * Math.sin(dd * 0.21 + c * 1.7);
        col.setXYZ(vi, bc.r * stripe, bc.g * stripe, bc.b * stripe);
        vi++;
      }
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.ribbonGeo.computeVertexNormals();
  }

  private buildRails(): { geo: THREE.BufferGeometry; mesh: THREE.Mesh } {
    const rows = RIBBON_SEGS + 1;
    const positions = new Float32Array(rows * 4 * 3);
    const uvs = new Float32Array(rows * 4 * 2);
    const indices: number[] = [];
    for (let i = 0; i < RIBBON_SEGS; i++) {
      const b = i * 4;
      const n = b + 4;
      // Left rail: outer 0, inner 1. Right rail: inner 2, outer 3.
      indices.push(b, n, b + 1, b + 1, n, n + 1);
      indices.push(b + 2, n + 2, b + 3, b + 3, n + 2, n + 3);
    }
    const geo = this.geo(new THREE.BufferGeometry());
    const posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(uvs, 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('uv', uvAttr);
    geo.setIndex(indices);
    const mesh = new THREE.Mesh(geo, this.railMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    return { geo, mesh };
  }

  private rebuildRails(base: number): void {
    const pos = this.railGeo.getAttribute('position') as THREE.BufferAttribute;
    const uv = this.railGeo.getAttribute('uv') as THREE.BufferAttribute;
    const hw = this.hw;
    const half = 0.13;
    let vi = 0;
    for (let i = 0; i <= RIBBON_SEGS; i++) {
      const dd = base + i * RIBBON_STEP;
      const cx = centerX(dd);
      const y = 0.055;
      const xs = [cx - hw - half, cx - hw + half, cx + hw - half, cx + hw + half];
      for (let k = 0; k < 4; k++) {
        pos.setXYZ(vi, xs[k]!, y, -dd);
        uv.setXY(vi, k === 0 || k === 3 ? 0 : 1, dd / 7);
        vi++;
      }
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
  }

  private buildActorKit(): ActorKit {
    const p = this.palette;
    const glow = this.sharedGlow;
    const glowMat = (color: string, opacity: number): THREE.SpriteMaterial =>
      this.mat(
        new THREE.SpriteMaterial({
          map: glow,
          color,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity,
          fog: false,
        }),
      );
    const crystalGeo = this.geo(new THREE.OctahedronGeometry(0.42, 0));
    crystalGeo.scale(1, 1.55, 1);
    const crystalMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: p.crystal,
        emissive: p.crystalGlow,
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.1,
        flatShading: true,
      }),
    );
    const boulderGeo = this.geo(new THREE.DodecahedronGeometry(0.95, 0));
    const boulderMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: p.hazard,
        emissive: p.hazardGlow,
        emissiveIntensity: 0.12,
        roughness: 0.9,
        metalness: 0.05,
        flatShading: true,
      }),
    );
    const shardGeo = this.geo(new THREE.ConeGeometry(0.2, 0.95, 4));
    const shardMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: p.hazardGlow,
        emissive: p.hazardGlow,
        emissiveIntensity: 1.15,
        roughness: 0.4,
        flatShading: true,
      }),
    );
    const barGeo = this.geo(new THREE.BoxGeometry(1.9, 0.95, 0.55));
    const barMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: p.hazard,
        emissive: p.hazardGlow,
        emissiveIntensity: 0.45,
        roughness: 0.4,
        flatShading: true,
      }),
    );
    const hoopGeo = this.geo(new THREE.TorusGeometry(1.65, 0.12, 8, 30));
    const hoopMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: p.hoop,
        emissive: p.hoop,
        emissiveIntensity: 1.0,
        roughness: 0.3,
        metalness: 0.2,
      }),
    );
    const wispGeo = this.geo(new THREE.SphereGeometry(0.34, 14, 10));
    const wispMat = this.mat(new THREE.MeshBasicMaterial({ color: p.wisp, fog: false, toneMapped: false }));
    const riftPlaneGeo = this.geo(new THREE.PlaneGeometry(1, 1, 1, 1));
    riftPlaneGeo.rotateX(-Math.PI / 2);
    const narrowTex = this.tex(this.makeTexture(makeRiftTexture(p.rift, p.riftHot, false)));
    const wideTex = this.tex(this.makeTexture(makeRiftTexture(p.rift, p.riftHot, true)));
    const riftNarrowMat = this.mat(
      new THREE.MeshBasicMaterial({
        map: narrowTex,
        transparent: true,
        depthWrite: false,
        fog: true,
        toneMapped: false,
      }),
    );
    const riftWideMat = this.mat(
      new THREE.MeshBasicMaterial({
        map: wideTex,
        transparent: true,
        depthWrite: false,
        fog: true,
        toneMapped: false,
      }),
    );
    return {
      crystalGeo,
      crystalMat,
      boulderGeo,
      boulderMat,
      shardGeo,
      shardMat,
      barGeo,
      barMat,
      hoopGeo,
      hoopMat,
      wispGeo,
      wispMat,
      riftPlaneGeo,
      riftNarrowMat,
      riftWideMat,
      goldGlow: glowMat(p.crystalGlow, 0.8),
      mintGlow: glowMat(p.wispGlow, 0.75),
      hoopGlow: glowMat(p.hoopGlow, 0.42),
      hazardGlow: glowMat(p.hazardGlow, 0.4),
    };
  }

  private makeActorView(kind: ActorKind, actor: Actor): THREE.Group {
    const k = this.kit;
    const group = new THREE.Group();
    switch (kind) {
      case 'crystal': {
        group.add(new THREE.Mesh(k.crystalGeo, k.crystalMat));
        const g = new THREE.Sprite(k.goldGlow);
        g.scale.setScalar(1.9);
        group.add(g);
        break;
      }
      case 'wisp': {
        group.add(new THREE.Mesh(k.wispGeo, k.wispMat));
        const g = new THREE.Sprite(k.mintGlow);
        g.scale.setScalar(2.8);
        group.add(g);
        break;
      }
      case 'hoop': {
        group.add(new THREE.Mesh(k.hoopGeo, k.hoopMat));
        const g = new THREE.Sprite(k.hoopGlow);
        g.scale.setScalar(5.8);
        group.add(g);
        break;
      }
      case 'boulder': {
        const body = new THREE.Mesh(k.boulderGeo, k.boulderMat);
        body.scale.set(1.05, 1.75, 1.05);
        body.position.y = 1.15;
        group.add(body);
        const configs: Array<[number, number, number, number, number]> = [
          [0.58, 1.15, 0.42, 0.55, 1.0],
          [-0.62, 1.05, 0.3, -0.6, 0.85],
          [0.05, 2.55, -0.1, 0.2, 0.75],
        ];
        for (const [x, y, z, rz, scale] of configs) {
          const shard = new THREE.Mesh(k.shardGeo, k.shardMat);
          shard.position.set(x, y, z);
          shard.rotation.z = rz;
          shard.scale.setScalar(scale);
          group.add(shard);
        }
        const g = new THREE.Sprite(k.hazardGlow);
        g.scale.setScalar(3.6);
        g.position.y = 0.5;
        group.add(g);
        break;
      }
      case 'bar': {
        const body = new THREE.Mesh(k.barGeo, k.barMat);
        body.position.y = 0.48;
        group.add(body);
        const scales = [1.05, 0.8, 0.95];
        [-0.62, 0, 0.62].forEach((x, i) => {
          const spike = new THREE.Mesh(k.shardGeo, k.shardMat);
          spike.position.set(x, 1.28 + i * 0.04, 0);
          spike.rotation.z = i === 1 ? 0 : i === 0 ? 0.18 : -0.18;
          spike.scale.setScalar(scales[i]!);
          group.add(spike);
        });
        const g = new THREE.Sprite(k.hazardGlow);
        g.scale.setScalar(3.1);
        g.position.y = 0.7;
        group.add(g);
        break;
      }
      case 'rift':
      case 'chasm': {
        const mat = kind === 'chasm' ? k.riftWideMat : k.riftNarrowMat;
        const mesh = new THREE.Mesh(k.riftPlaneGeo, mat);
        mesh.scale.set(actor.radius * 2 + 1.9, 1, 5.4);
        mesh.position.y = 0.07;
        group.add(mesh);
        break;
      }
    }
    return group;
  }

  private acquireView(actor: Actor): THREE.Group {
    const pool = this.pools.get(actor.kind);
    let view = pool?.pop();
    if (!view) {
      view = this.makeActorView(actor.kind, actor);
    }
    view.scale.setScalar(1);
    view.rotation.set(0, 0, 0);
    this.dynamicGroup.add(view);
    return view;
  }

  private releaseView(kind: ActorKind, view: THREE.Group): void {
    this.dynamicGroup.remove(view);
    const pool = this.pools.get(kind);
    if (pool) pool.push(view);
    else this.pools.set(kind, [view]);
  }

  private buildDecor(): GameScene['decorate'] {
    const p = this.palette;
    const rng = this.decorRng;
    const hw = this.hw;

    const spireGeo = this.geo(new THREE.CylinderGeometry(0.62, 1.0, 1, 6, 4, false));
    spireGeo.translate(0, 0.5, 0);
    const spireMat = this.mat(
      new THREE.MeshStandardMaterial({
        map: this.tex(this.makeTexture(makeSpireTexture(p.rock, p.rockDeep))),
        roughness: 0.95,
        flatShading: true,
      }),
    );
    const rockGeo = this.geo(new THREE.DodecahedronGeometry(0.8, 0));
    const rockMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: p.rock,
        roughness: 0.95,
        flatShading: true,
      }),
    );
    const shardGeo = this.geo(new THREE.OctahedronGeometry(0.5, 0));
    const shardMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: p.crystal,
        emissive: p.crystalGlow,
        emissiveIntensity: 0.7,
        roughness: 0.3,
        flatShading: true,
      }),
    );

    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(spireGeo, spireMat);
      this.scene.add(mesh);
      this.spires.push({ mesh, d: 0 });
    }
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(rockGeo, rockMat);
      this.scene.add(mesh);
      this.rocks.push({ mesh, d: 0 });
    }
    for (let i = 0; i < 20; i++) {
      const mesh = new THREE.Mesh(shardGeo, shardMat);
      this.scene.add(mesh);
      this.shards.push({ mesh, d: 0 });
    }

    const placeSpire = (item: DecorItem): void => {
      const side = rng.chance(0.5) ? 1 : -1;
      const far = rng.chance(0.3);
      const off = hw + 6.8 + rng.range(0, 24) + (far ? rng.range(4, 12) : 0);
      const height = off < hw + 12 ? rng.range(5, 10) : rng.range(8, 23);
      const width = rng.range(2.6, 5.2) * (0.75 + height / 32);
      item.mesh.position.set(centerX(item.d) + side * off, groundY(off, item.d, hw) - 0.9, -item.d);
      item.mesh.scale.set(width, height, width * rng.range(0.8, 1.1));
      item.mesh.rotation.set(0, rng.range(0, TAU), rng.range(-0.05, 0.05));
    };
    const placeRock = (item: DecorItem): void => {
      const side = rng.chance(0.5) ? 1 : -1;
      const off = hw + 3 + rng.range(0, 26) * rng.range(0.3, 1);
      const sc = rng.range(0.6, 2.3);
      item.mesh.position.set(centerX(item.d) + side * off, groundY(off, item.d, hw) + sc * 0.15, -item.d);
      item.mesh.scale.set(sc * rng.range(0.8, 1.4), sc * rng.range(0.55, 0.9), sc * rng.range(0.8, 1.3));
      item.mesh.rotation.set(rng.range(0, 1), rng.range(0, TAU), rng.range(0, 1));
    };
    const placeShard = (item: DecorItem): void => {
      const side = rng.chance(0.5) ? 1 : -1;
      const off = hw + 3.1 + rng.range(0, 20);
      const h = rng.range(0.7, 1.9);
      item.mesh.position.set(centerX(item.d) + side * off, groundY(off, item.d, hw) + 0.55 * h, -item.d);
      item.mesh.scale.set(h * 0.8, h * 1.7, h * 0.8);
      item.mesh.rotation.set(rng.range(-0.15, 0.15), rng.range(0, TAU), rng.range(-0.2, 0.2));
    };

    for (const item of this.spires) {
      item.d = this.spireCursor;
      this.spireCursor += rng.range(9, 20);
      placeSpire(item);
    }
    for (const item of this.rocks) {
      item.d = this.rockCursor;
      this.rockCursor += rng.range(4.5, 11);
      placeRock(item);
    }
    for (const item of this.shards) {
      item.d = this.shardCursor;
      this.shardCursor += rng.range(10, 22);
      placeShard(item);
    }

    return { placeSpire, placeRock, placeShard };
  }

  private buildCraft(): THREE.Mesh {
    const p = this.palette;
    const craft = this.craft;

    // Hull.
    const hullGeo = this.geo(new THREE.CapsuleGeometry(0.42, 1.5, 4, 10));
    hullGeo.rotateX(Math.PI / 2);
    hullGeo.scale(1, 0.62, 1);
    const hull = new THREE.Mesh(hullGeo, this.hullMat);
    hull.position.y = 0.06;
    craft.add(hull);

    // Nose cone.
    const noseGeo = this.geo(new THREE.ConeGeometry(0.42, 1.15, 10));
    noseGeo.rotateX(-Math.PI / 2);
    noseGeo.scale(1, 0.62, 1);
    const nose = new THREE.Mesh(noseGeo, this.accentMat);
    nose.position.set(0, 0.06, -1.42);
    craft.add(nose);

    // Side outriggers.
    const outriggerGeo = this.geo(new THREE.CapsuleGeometry(0.13, 1.1, 3, 6));
    outriggerGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(outriggerGeo, this.accentMat);
      pod.position.set(side * 0.84, -0.02, 0.5);
      craft.add(pod);
      const winglet = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.62, 0.06, 0.7)), this.hullMat);
      winglet.position.set(side * 0.5, 0.04, 0.42);
      craft.add(winglet);
    }

    // Delta kite wing with vertex colours.
    const wingGeo = this.geo(new THREE.BufferGeometry());
    const wingPos = new Float32Array([
      0, 2.14, -0.55, -1.85, 2.0, 0.95, 0, 2.04, 0.74,
      0, 2.14, -0.55, 0, 2.04, 0.74, 1.85, 2.0, 0.95,
    ]);
    const cAccent = new THREE.Color(p.craftAccent);
    const cSail = new THREE.Color(p.craftSail);
    const cHull = new THREE.Color(p.craftHull);
    const wingCol = new Float32Array(18);
    const assign = (idx: number, c: THREE.Color): void => {
      wingCol[idx * 3] = c.r;
      wingCol[idx * 3 + 1] = c.g;
      wingCol[idx * 3 + 2] = c.b;
    };
    assign(0, cAccent);
    assign(1, cSail);
    assign(2, cSail);
    assign(3, cAccent);
    assign(4, cSail);
    assign(5, cHull);
    wingGeo.setAttribute('position', new THREE.BufferAttribute(wingPos, 3));
    wingGeo.setAttribute('color', new THREE.BufferAttribute(wingCol, 3));
    wingGeo.computeVertexNormals();
    const wing = new THREE.Mesh(wingGeo, this.wingMat);
    craft.add(wing);

    // Mast and struts.
    const darkMat = new THREE.MeshStandardMaterial({ color: p.rockDeep, roughness: 0.6, flatShading: true });
    this.disposables.push(darkMat);
    const strut = (a: THREE.Vector3, b: THREE.Vector3, radius: number): void => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const length = dir.length();
      const g = this.geo(new THREE.CylinderGeometry(radius, radius, length, 5));
      const mesh = new THREE.Mesh(g, darkMat);
      mesh.position.copy(a).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      craft.add(mesh);
    };
    strut(new THREE.Vector3(0, 0.25, 0.15), new THREE.Vector3(0, 2.06, 0.12), 0.045);
    strut(new THREE.Vector3(-0.84, 0.05, 0.5), new THREE.Vector3(-1.8, 2.0, 0.92), 0.025);
    strut(new THREE.Vector3(0.84, 0.05, 0.5), new THREE.Vector3(1.8, 2.0, 0.92), 0.025);

    // Rider: a small wind-runner silhouette.
    const bodyMat = this.mat(
      new THREE.MeshStandardMaterial({ color: p.rockDeep, roughness: 0.7, flatShading: true }),
    );
    const bodyGeo = this.geo(new THREE.CapsuleGeometry(0.16, 0.4, 3, 8));
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.set(0, 0.68, 0.1);
    body.rotation.x = 0.38;
    craft.add(body);
    const headGeo = this.geo(new THREE.SphereGeometry(0.185, 12, 10));
    const head = new THREE.Mesh(headGeo, this.hullMat);
    head.position.set(0, 1.08, -0.02);
    craft.add(head);

    // Scarf streaming behind the rider.
    const scarfGeo = this.geo(new THREE.PlaneGeometry(0.18, 0.95));
    scarfGeo.rotateX(-Math.PI / 2);
    scarfGeo.translate(0, 0, 0.5);
    const scarfMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: p.craftAccent,
        side: THREE.DoubleSide,
        roughness: 0.6,
        emissive: p.craftAccent,
        emissiveIntensity: 0.25,
      }),
    );
    const scarf = new THREE.Mesh(scarfGeo, scarfMat);
    scarf.position.set(0, 0.98, 0.08);
    scarf.rotation.x = -0.22;
    craft.add(scarf);

    // Hover glow under the hull.
    const glow = new THREE.Sprite(this.craftGlowMat);
    glow.scale.setScalar(2.4);
    glow.position.set(0, -0.12, 0.1);
    craft.add(glow);
    const glow2 = new THREE.Sprite(this.craftGlowMat);
    glow2.scale.setScalar(1.0);
    glow2.position.set(-0.84, -0.08, 0.6);
    craft.add(glow2);
    const glow3 = new THREE.Sprite(this.craftGlowMat);
    glow3.scale.setScalar(1.0);
    glow3.position.set(0.84, -0.08, 0.6);
    craft.add(glow3);

    return scarf;
  }

  private buildFinish(): void {
    const hw = this.hw;
    const p = this.palette;
    const group = new THREE.Group();
    const length = this.trail.length;
    group.position.set(centerX(length), 0, -length);

    const pillarMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: p.rockDeep,
        roughness: 0.8,
        metalness: 0.1,
        flatShading: true,
      }),
    );
    const goldMat = this.mat(new THREE.MeshBasicMaterial({ color: p.crystal, fog: false, toneMapped: false }));
    const haloMat = this.mat(new THREE.MeshBasicMaterial({ color: p.hoop, fog: false, toneMapped: false }));

    const pillarGeo = this.geo(new THREE.BoxGeometry(0.72, 8.6, 0.72));
    const capGeo = this.geo(new THREE.OctahedronGeometry(0.55, 0));
    const beamGeo = this.geo(new THREE.BoxGeometry((hw + 0.7) * 2 + 1.2, 0.55, 0.8));
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(side * (hw + 0.7), 4.3, 0);
      group.add(pillar);
      const cap = new THREE.Mesh(capGeo, goldMat);
      cap.position.set(side * (hw + 0.7), 9.1, 0);
      cap.scale.set(1, 1.5, 1);
      group.add(cap);
    }
    const beam = new THREE.Mesh(beamGeo, pillarMat);
    beam.position.set(0, 8.4, 0);
    group.add(beam);

    const haloGeo = this.geo(new THREE.TorusGeometry(2.35, 0.16, 6, 32));
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(0, 5.6, 0.25);
    group.add(halo);
    this.finishHalo = halo;

    const innerGeo = this.geo(new THREE.TorusGeometry(1.55, 0.08, 6, 28));
    const inner = new THREE.Mesh(innerGeo, goldMat);
    inner.position.set(0, 5.6, 0.25);
    group.add(inner);
    this.finishHaloInner = inner;

    const glowMat = this.mat(
      new THREE.SpriteMaterial({
        map: this.sharedGlow,
        color: p.hoopGlow,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        fog: false,
      }),
    );
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(0, 5.6, 0.3);
    glow.scale.setScalar(11);
    group.add(glow);
    this.scene.add(group);
  }

  // ---------------------------------------------------------------- resize

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.height = height;
    this.aspect = width / height;
    this.portrait = this.aspect < 0.82;
    this.baseFov = this.portrait ? 76 : this.aspect < 1.3 ? 66 : 58;
    this.fov = this.baseFov;
    this.camera.aspect = this.aspect;
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.particlesScale();
  }

  private particlesScale(): void {
    const scale = this.height / (2 * Math.tan((this.fov * Math.PI) / 360));
    this.particles?.setScale(scale);
  }

  // ------------------------------------------------------------------ sync

  sync(run: SkimRun, dt: number, events: RunEvent[]): void {
    this.time += dt;
    const t = this.time;
    const s = run.s;
    const p = this.palette;

    // Storm lightning.
    if (p.flash) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0 && dt > 0) {
        this.flash = 1;
        this.flashTimer = 2.6 + Math.random() * 4.2;
      }
      this.flash = Math.max(0, this.flash - dt * 3.4);
    }
    this.hemi.intensity = p.hemiIntensity + this.flash * 1.5;
    this.skyMat.uniforms.uFlash!.value = this.flash * this.flash;

    for (const ev of events) this.handleEvent(ev, run);

    // Ground follows the craft.
    const base = Math.floor((s - RIBBON_BACK) / RIBBON_SNAP) * RIBBON_SNAP;
    if (base !== this.ribbonBase) {
      this.ribbonBase = base;
      this.rebuildRibbon(base);
      this.rebuildRails(base);
    }
    this.railTex.offset.y = (t * 0.45) % 1;

    this.updateActors(run, t);
    this.updateDecor(s);
    this.updateCraft(run, dt, t);
    this.updateCamera(run, dt, t);

    // Sky and distant scenery stay anchored to the camera.
    this.skyGroup.position.copy(this.camera.position);
    this.skyMat.uniforms.uTime!.value = t;
    this.farGroup.position.set(this.camX * 0.7, 0, -s);
    for (const cloud of this.clouds) {
      cloud.sprite.position.x += cloud.speed * dt;
      if (cloud.sprite.position.x > 640) cloud.sprite.position.x = -640;
    }
    if (this.finishHalo) this.finishHalo.rotation.z += dt * 0.35;
    if (this.finishHaloInner) this.finishHaloInner.rotation.z -= dt * 0.55;

    this.particlesScale();
    this.particles.update(dt);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  // ------------------------------------------------------------- animation

  private updateCamera(run: SkimRun, dt: number, t: number): void {
    const s = run.s;
    const speedRatio = clampNum(run.speed / Math.max(1, this.trail.baseSpeed), 0, 2);
    const targetFov = this.baseFov + (run.surging ? 7 : 0) + clampNum((speedRatio - 1) * 8, 0, 9);
    this.fov += (targetFov - this.fov) * (dt > 0 ? 1 - Math.exp(-dt * 4) : 1);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();

    const back = this.portrait ? 9.6 : 8.6;
    const high = this.portrait ? 5.4 : 4.5;
    const chaseX = centerX(s + 6) + run.px * 0.86;
    const chaseY = high + run.y * 0.32;
    const k = dt > 0 ? 1 - Math.exp(-dt * 6) : 1;
    this.camX += (chaseX - this.camX) * k;
    this.camY += (chaseY - this.camY) * k;
    this.camera.position.set(this.camX, this.camY, -s + back);
    this.camera.lookAt(centerX(s + 24) + run.px * 0.9, 1.45 + run.y * 0.35, -(s + 26));
    this.camera.rotateZ(clampNum(-run.vx * 0.0032, -0.055, 0.055));
    if (this.shake > 0) {
      const sh = this.shake * this.shake;
      this.camera.position.x += Math.sin(t * 83) * sh * 0.45;
      this.camera.position.y += Math.cos(t * 97) * sh * 0.35;
      this.shake = Math.max(0, this.shake - dt * 2.4);
    }
  }

  private updateCraft(run: SkimRun, dt: number, t: number): void {
    const px = run.px;
    const wx = centerX(run.s) + px;
    const hover = Math.sin(t * 3.1) * 0.055;
    const wrecked = run.phase === 'wrecked';
    const blink = run.invuln > 0 && run.phase === 'running' && Math.floor(t * 18) % 2 === 0;
    this.craft.visible = !wrecked && !blink;
    this.craft.position.set(wx, 0.42 + run.y + hover, -run.s);
    this.craft.rotation.z = clampNum(-run.vx * 0.03 - run.steer * 0.05, -0.5, 0.5);
    this.craft.rotation.x = clampNum(run.vy * 0.022, -0.3, 0.32) + Math.sin(t * 2.3) * 0.012;
    this.craft.rotation.y = clampNum(-run.vx * 0.018, -0.22, 0.22);
    this.scarf.rotation.y = Math.sin(t * 13) * 0.3;
    this.scarf.rotation.z = Math.sin(t * 17 + 1) * 0.12;
    this.craftGlowMat.opacity = 0.5 + (run.surging ? 0.28 + Math.sin(t * 22) * 0.08 : Math.sin(t * 5) * 0.05);
    this.craftGlowMat.color.copy(run.surging ? this.colors.gold : this.colors.glow);

    const shadowK = 1 + run.y * 0.12;
    this.shadow.position.set(wx, 0.045, -run.s + 0.25);
    this.shadow.scale.set(2.3 * shadowK, 1, 3.4 * shadowK);
    this.shadowMat.opacity = 0.42 * clampNum(1 - run.y * 0.28, 0.2, 1);

    if (dt <= 0 || run.phase !== 'running') return;

    // Dust wake.
    if (run.grounded) {
      this.wakeTimer -= dt;
      while (this.wakeTimer <= 0) {
        this.wakeTimer += run.surging ? 0.024 : 0.04;
        const side = Math.random() < 0.5 ? -1 : 1;
        const x = wx + side * (0.55 + Math.random() * 0.5);
        const y = 0.1 + Math.random() * 0.15;
        const z = -run.s + 0.9 + Math.random() * 0.5;
        this.particles.spawn(
          x,
          y,
          z,
          (Math.random() - 0.5) * 1.2 - run.vx * 0.12,
          0.5 + Math.random() * 0.6,
          0.8 + Math.random() * 0.9,
          0.5 + Math.random() * 0.2,
          0.26 + Math.random() * 0.22,
          this.colors.particle,
          0.35,
          1.6,
        );
      }
    }

    // Gale streaks while surging.
    if (run.surging) {
      for (let i = 0; i < 2; i++) {
        const x = wx + (Math.random() - 0.5) * 14;
        const y = 0.5 + Math.random() * 5;
        const z = -run.s - 4 - Math.random() * 34;
        const streakColor = Math.random() < 0.5 ? this.colors.glow : this.colors.gold;
        this.particles.spawn(
          x,
          y,
          z,
          (Math.random() - 0.5) * 2,
          0.2 + Math.random() * 0.5,
          16 + Math.random() * 14,
          0.34 + Math.random() * 0.16,
          0.2 + Math.random() * 0.14,
          streakColor,
          0,
          0.4,
        );
      }
    }
  }

  private updateActors(run: SkimRun, t: number): void {
    const s = run.s;
    const actors = run.actors;
    while (this.scanCursor < actors.length) {
      const a = actors[this.scanCursor]!;
      if (a.d >= s - VIEW_BEHIND) break;
      const v = this.views.get(a.id);
      if (v) {
        this.views.delete(a.id);
        this.releaseView(a.kind, v);
      }
      this.scanCursor++;
    }

    for (let i = this.scanCursor; i < actors.length; i++) {
      const a = actors[i]!;
      if (a.d > s + VIEW_AHEAD) break;
      let view = this.views.get(a.id);
      if (a.state !== 'idle') {
        if (view) {
          this.views.delete(a.id);
          this.releaseView(a.kind, view);
        }
        continue;
      }
      if (!view) {
        view = this.acquireView(a);
        this.views.set(a.id, view);
      }
      const wx = centerX(a.d) + a.x;
      const wz = -a.d;
      switch (a.kind) {
        case 'crystal':
          view.position.set(wx, a.y + Math.sin(t * 2.3 + a.id) * 0.12, wz);
          view.rotation.y = t * 1.5 + a.id * 0.7;
          break;
        case 'wisp': {
          view.position.set(wx, a.y + Math.sin(t * 3 + a.id) * 0.16, wz);
          const sc = 1 + Math.sin(t * 4 + a.id) * 0.08;
          view.scale.setScalar(sc);
          break;
        }
        case 'hoop':
          view.position.set(wx, a.y, wz);
          view.rotation.z = Math.sin(t * 0.8 + a.id) * 0.06;
          break;
        case 'rift':
        case 'chasm':
          view.position.set(wx, 0, wz);
          break;
        default:
          view.position.set(wx, 0, wz);
          break;
      }
    }
  }

  private updateDecor(s: number): void {
    const deco = this.decorate;
    const rng = this.decorRng;
    for (const item of this.spires) {
      if (item.d < s - 18) {
        item.d = this.spireCursor;
        this.spireCursor += rng.range(9, 20);
        deco.placeSpire(item);
      }
    }
    for (const item of this.rocks) {
      if (item.d < s - 18) {
        item.d = this.rockCursor;
        this.rockCursor += rng.range(4.5, 11);
        deco.placeRock(item);
      }
    }
    for (const item of this.shards) {
      if (item.d < s - 18) {
        item.d = this.shardCursor;
        this.shardCursor += rng.range(10, 22);
        deco.placeShard(item);
      }
    }
  }

  // ------------------------------------------------------------------- FX

  private burst(
    x: number,
    y: number,
    z: number,
    count: number,
    colors: THREE.Color[],
    opts: {
      speed?: number;
      speedMin?: number;
      up?: number;
      life?: number;
      size?: number;
      gravity?: number;
      drag?: number;
      spreadXY?: number;
      spreadZ?: number;
    } = {},
  ): void {
    const speed = opts.speed ?? 4;
    const speedMin = opts.speedMin ?? speed * 0.3;
    const up = opts.up ?? 1.2;
    const life = opts.life ?? 0.5;
    const size = opts.size ?? 0.3;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * TAU;
      const mag = speedMin + Math.random() * (speed - speedMin);
      const color = colors[i % colors.length]!;
      this.particles.spawn(
        x + (Math.random() - 0.5) * (opts.spreadXY ?? 0.4),
        y + (Math.random() - 0.5) * (opts.spreadXY ?? 0.4),
        z + (Math.random() - 0.5) * (opts.spreadZ ?? 0.6),
        Math.cos(angle) * mag,
        Math.sin(angle) * mag * 0.7 + up * (0.4 + Math.random() * 0.8),
        (Math.random() - 0.5) * 3,
        life * (0.65 + Math.random() * 0.5),
        size * (0.7 + Math.random() * 0.6),
        color,
        opts.gravity ?? 1.5,
        opts.drag ?? 1.6,
      );
    }
  }

  private handleEvent(ev: RunEvent, run: SkimRun): void {
    const c = this.colors;
    const craftX = centerX(run.s) + run.px;
    const craftZ = -run.s;
    switch (ev.type) {
      case 'jump':
        this.burst(craftX, 0.12, craftZ + 0.6, 4, [c.particle], {
          speed: 1.8,
          up: 0.9,
          life: 0.4,
          size: 0.26,
          gravity: 0.4,
        });
        break;
      case 'land':
        this.burst(craftX, 0.12, craftZ + 0.5, 6, [c.particle], {
          speed: 2.4,
          up: 1.0,
          life: 0.45,
          size: 0.3,
          gravity: 0.4,
        });
        break;
      case 'crystal': {
        const wx = centerX(ev.d) + ev.x;
        this.burst(wx, ev.y, -ev.d, 5, [c.gold, c.goldGlow, c.white], {
          speed: 3.2,
          up: 1.4,
          life: 0.42,
          size: 0.24,
          gravity: 0.8,
        });
        break;
      }
      case 'wisp': {
        const wx = centerX(ev.d) + ev.x;
        this.burst(wx, ev.y, -ev.d, 14, [c.wisp, c.hoop, c.white], {
          speed: 5,
          up: 1.4,
          life: 0.6,
          size: 0.3,
          gravity: -0.3,
        });
        break;
      }
      case 'hoop': {
        const wx = centerX(ev.d) + ev.x;
        const wz = -ev.d;
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * TAU;
          const mag = 3.2 + Math.random() * 2.4;
          this.particles.spawn(
            wx + Math.cos(a) * 1.2,
            ev.y + Math.sin(a) * 1.2,
            wz,
            Math.cos(a) * mag,
            Math.sin(a) * mag,
            -2 - Math.random() * 2,
            0.55,
            0.28 + Math.random() * 0.16,
            i % 3 === 0 ? c.white : c.hoop,
            0.4,
            1.8,
          );
        }
        this.burst(wx, ev.y, wz, 6, [c.gold], { speed: 3, life: 0.45, size: 0.24 });
        break;
      }
      case 'near':
        this.burst(centerX(ev.d) + ev.x, 1.0, -ev.d, 4, [c.white, c.particle], {
          speed: 2.6,
          up: 1,
          life: 0.35,
          size: 0.22,
          gravity: 0.5,
        });
        break;
      case 'leap':
        this.burst(craftX, 0.15, craftZ + 0.3, 6, [c.particle, c.white], {
          speed: 2.6,
          up: 1.1,
          life: 0.4,
          size: 0.25,
          gravity: 0.4,
        });
        break;
      case 'tempo':
        this.burst(craftX, 1.0, craftZ, 10, [c.gold, c.white, c.glow], {
          speed: 3.6,
          up: 2.2,
          life: 0.55,
          size: 0.28,
          gravity: -0.4,
        });
        break;
      case 'hit': {
        const wx = centerX(ev.d) + ev.x;
        this.burst(wx, 1.0, -ev.d, 26, [c.hazardGlow, c.hazardGlow, c.white, c.particle], {
          speed: 8,
          up: 2.2,
          life: 0.6,
          size: 0.38,
          gravity: 4,
        });
        this.shake = Math.min(1.3, this.shake + 0.85);
        break;
      }
      case 'wreck':
        this.burst(craftX, 1.0, craftZ, 44, [c.hazardGlow, c.particle, c.white, c.gold], {
          speed: 9,
          up: 3,
          life: 0.9,
          size: 0.44,
          gravity: 5,
          spreadXY: 1.2,
        });
        this.shake = 1.4;
        break;
      case 'finish':
        this.burst(craftX, 1.6, craftZ, 50, [c.gold, c.hoop, c.white, c.glow], {
          speed: 8,
          up: 4,
          life: 1.1,
          size: 0.4,
          gravity: -0.6,
          spreadXY: 2.4,
          spreadZ: 4,
        });
        this.shake = Math.min(0.6, this.shake + 0.3);
        break;
      case 'surgeStart':
        this.burst(craftX, 0.8, craftZ, 16, [c.glow, c.white, c.gold], {
          speed: 4.5,
          up: 0.6,
          life: 0.45,
          size: 0.28,
          gravity: 0.2,
          spreadZ: 2.4,
        });
        break;
      case 'surgeEnd':
        break;
    }
  }

  // ---------------------------------------------------------------- dispose

  dispose(): void {
    for (const v of this.views.values()) this.dynamicGroup.remove(v);
    this.views.clear();
    this.pools.clear();
    this.particles.dispose();
    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch {
        // Best effort cleanup.
      }
    }
    try {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    } catch {
      // Ignore renderer teardown errors.
    }
  }
}
