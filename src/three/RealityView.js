import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildWorld } from './world.js';
import { createTraffic, stepTraffic, poseTraffic } from './traffic.js';
import { ChaseCamera } from './camera.js';

// 导航卡片：剩余里程/时间（Driving Home），到达后自动开始新行程
const TRIP_TOTAL_MI = 1.3;
const MPH_PER_MS = 2.23694;
const M_PER_MILE = 0.000621371;

/**
 * Reality View 驾驶演示场景。
 *
 * 架构分层：
 * - world.js   静态世界构建（天空/地面/海面/植被）+ scrollStatics 世界后退
 * - traffic.js 车辆生成 + 跟车逻辑，stepTraffic 返回世界应后退的距离
 * - camera.js  追击环绕相机（拖拽/缩放/俯视）
 * - 本文件     只做编排：renderer/scene 生命周期、动画循环、HUD 状态
 *
 * @param {HTMLElement} container 挂载 canvas 的容器
 * @param {(hud: object) => void} onHud HUD 数据回调（约 10Hz）
 */
export class RealityView {
  constructor(container, onHud) {
    this.container = container;
    this.onHud = onHud || (() => {});

    this.topdown = false;
    this.paused = false;

    this.battery = 68;
    this.tripDist = TRIP_TOTAL_MI;
    this.hudTimer = 0;
    this.rafId = null;
    this.disposed = false;

    this._init();
  }

  _init() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 900);

    this.canvas = document.createElement('canvas');
    this.container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    // 环境光照（IBL，让车漆有反射而不是死黑）
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.06);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55;
    roomEnv.dispose();
    pmrem.dispose();

    this.scene.fog = new THREE.FogExp2(0xa9c1cf, 0.0075);

    this.world = buildWorld(this.scene);
    this.traffic = createTraffic(this.scene);
    this.cam = new ChaseCamera(this.camera, this.canvas, this.container,
      () => this.traffic.ego.group.position,
      (w, h) => this.renderer.setSize(w, h));

    this.clock = new THREE.Clock();
    this._animate = this._animate.bind(this);
    this.rafId = requestAnimationFrame(this._animate);
  }

  /* ---------- HUD 数据 ---------- */

  _updateHudState(dt) {
    if (this.paused) return;
    this.battery = Math.max(0, this.battery - dt * 0.004);
    // 剩余里程按真实车速消耗：~4.9m/s ≈ 11mph，1.3mi 约 7 分钟（与 tripMinutes 一致）
    this.tripDist -= dt * this.traffic.egoSpeed * M_PER_MILE;
    if (this.tripDist <= 0) {
      // 到达目的地：随机生成下一个行程
      this.tripDist = TRIP_TOTAL_MI * (0.8 + Math.random() * 0.6);
    }
  }

  _emitHud() {
    const mphFloat = this.traffic.egoSpeed * MPH_PER_MS;
    const mph = this.paused ? 0 : Math.round(mphFloat);
    const range = Math.max(0, Math.round(212 - (100 - this.battery) * 2.4));
    // 预计到达时间 = 剩余里程 / 当前车速（mph → min）
    const remainingMinutes = mphFloat > 0.5 ? Math.ceil((this.tripDist / mphFloat) * 60) : 0;
    this.onHud({
      mph,
      range,
      battery: this.battery,
      tripDist: this.tripDist,
      tripMinutes: remainingMinutes,
      now: Date.now(),
    });
  }

  /* ---------- 主循环 ---------- */

  _animate() {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (!this.paused) {
      // stepTraffic 返回世界应后退的距离；静态世界按同距离滚动
      const dx = stepTraffic(this.traffic, dt);
      this.world.scrollStatics(dx);
      poseTraffic(this.traffic, null, 0);
    } else {
      // 暂停时 egoSpeed 平滑减到 0，恢复时由跟车逻辑自然加速，无跳变
      this.traffic.egoSpeed += (0 - this.traffic.egoSpeed) * Math.min(1, dt * 3);
    }
    this.cam.update(dt, this.topdown);
    this._updateHudState(dt);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      this._emitHud();
    }

    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame(this._animate);
  }

  /* ---------- 公开 API ---------- */

  setPaused(v) { this.paused = !!v; }
  setTopdown(v) { this.topdown = !!v; }
  get isPaused() { return this.paused; }
  get isTopdown() { return this.topdown; }

  /** 手动结束当前行程，随机生成下一个 */
  endTrip() {
    this.tripDist = TRIP_TOTAL_MI * (0.8 + Math.random() * 0.6);
  }

  dispose() {
    if (this.disposed) return;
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
          if (!m) continue;
          for (const k of Object.keys(m)) {
            if (m[k] && m[k].isTexture) m[k].dispose();
          }
          m.dispose();
        }
      }
    });
    this.envRT?.dispose();
    this.renderer.dispose();
    c.remove();
  }
}
