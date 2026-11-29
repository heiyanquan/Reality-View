import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildGtaWorld } from './gta6/world.js';
import { createTraffic, stepTraffic, poseTraffic } from './traffic.js';
import { ChaseCamera } from './camera.js';
import { createPath } from './path.js';

const MPH_PER_MS = 2.23694;

// GTA6 页面交通配置：粉彩迈阿密车流 + 粉色跑车自车
const GTA_TRAFFIC_DEFS = [
  { x:  26, z:  2, type: 'sedan',   color: 0xffd9e8, spd: 13.5, dir:  1 },
  { x:  58, z:  6, type: 'suv',     color: 0xbfe3d0, spd: 15.5, dir:  1 },
  { x: -22, z:  6, type: 'pickup',  color: 0xf6e7bd, spd: 14.0, dir:  1 },
  { x: -62, z:  2, type: 'van',     color: 0xcfe0f4, spd: 13.0, dir:  1 },
  { x:  18, z: -2, type: 'sedan',   color: 0x9fd8e8, spd: 14.5, dir: -1 },
  { x:  74, z: -2, type: 'suv',     color: 0xfff3d6, spd: 15.0, dir: -1 },
  { x: -34, z: -6, type: 'trailer', color: 0xe9dcf5, spd: 13.0, dir: -1 },
  { x:  96, z: -6, type: 'sedan',   color: 0xf9d9c0, spd: 14.0, dir: -1 },
  { x: -96, z: -6, type: 'pickup',  color: 0xd6ecdf, spd: 14.5, dir: -1 },
];

/**
 * GTA6 风格驾驶演示场景（日落粉彩维斯城）。
 * 与 RealityView 相同的世界后退架构，仅世界/HUD/配色不同。
 *
 * @param {HTMLElement} container 挂载 canvas 的容器
 * @param {(hud: object) => void} onHud HUD 数据回调（约 10Hz）
 */
export class Gta6View {
  constructor(container, onHud) {
    this.container = container;
    this.onHud = onHud || (() => {});

    this.topdown = false;
    this.paused = false;
    this.cash = 128450;
    this.dist = 0;
    this.path = createPath();
    this.hudTimer = 0;
    this.rafId = null;
    this.disposed = false;

    this._init();
  }

  _init() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 900);

    this.canvas = document.createElement('canvas');
    this.container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.06);
    this.scene.environment = envRT.texture;
    this.scene.environmentIntensity = 0.5;
    pmrem.dispose();

    // 粉色黄昏雾
    this.scene.fog = new THREE.FogExp2(0xf2b494, 0.0058);

    this.world = buildGtaWorld(this.scene, this.path);
    this.traffic = createTraffic(this.scene, {
      egoType: 'ev',               // Model 3 / SU7 风格流线轿车
      egoColor: 0xff4d8d,          // 迈阿密粉跑车
      coverColor: 0x2b2b3a,
      trafficDefs: GTA_TRAFFIC_DEFS,
    });
    this.cam = new ChaseCamera(this.camera, this.canvas, this.container,
      () => this.traffic.ego.group.position,
      (w, h) => this.renderer.setSize(w, h));

    this.clock = new THREE.Clock();
    this._animate = this._animate.bind(this);
    this.rafId = requestAnimationFrame(this._animate);
  }

  _emitHud() {
    const mphFloat = this.traffic.egoSpeed * MPH_PER_MS;
    this.onHud({
      mph: this.paused ? 0 : Math.round(mphFloat),
      cash: Math.round(this.cash),
      health: 100,
      armor: 100,
      wanted: 2,
    });
  }

  _animate() {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (!this.paused) {
      const dx = stepTraffic(this.traffic, dt);
      this.dist += dx;
      this.world.scrollStatics(this.dist);
      poseTraffic(this.traffic, this.path, this.dist);
      // 现金随里程缓慢增长，制造 GTA 式数值反馈
      this.cash += this.traffic.egoSpeed * dt * 1.6;
    } else {
      this.traffic.egoSpeed += (0 - this.traffic.egoSpeed) * Math.min(1, dt * 3);
    }
    this.cam.update(dt, this.topdown);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      this._emitHud();
    }

    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame(this._animate);
  }

  setPaused(v) { this.paused = !!v; }
  setTopdown(v) { this.topdown = !!v; }
  get isPaused() { return this.paused; }
  get isTopdown() { return this.topdown; }

  dispose() {
    this.disposed = true;
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    this.cam.dispose();
    const c = this.canvas;
    this.scene.traverse(o => {
      if (o.isMesh || o.isInstancedMesh) {
        o.instanceMatrix?.dispose?.();
        o.instanceColor?.dispose?.();
        o.geometry?.dispose?.();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          for (const k of Object.keys(m)) {
            if (m[k] && m[k].isTexture) m[k].dispose();
          }
          m.dispose();
        }
      }
    });
    this.renderer.dispose();
    c.remove();
  }
}
