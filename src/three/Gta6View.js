import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildGtaWorld } from './gta6/world.js';
import { createVehicle } from './vehicles.js';
import { ChaseCamera } from './camera.js';
import { advanceCityTraffic, createCityTraffic, driveAt, signalsAt, trafficPose } from './gta6/driving.js';

const MPH_PER_MS = 2.23694;

export class Gta6View {
  constructor(container, onHud) {
    this.container = container;
    this.onHud = onHud || (() => {});

    this.topdown = false;
    this.paused = false;
    this.cash = 128450;
    this.time = 0;
    this.ego = driveAt(0);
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.06);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.5;
    roomEnv.dispose();
    pmrem.dispose();

    // 粉色黄昏雾
    this.scene.fog = new THREE.FogExp2(0xf2b494, 0.0058);

    this.world = buildGtaWorld(this.scene);
    this.egoVehicle = createVehicle('ev', 0xff4d8d);
    this.egoVehicle.group.position.z = 2;
    this.scene.add(this.egoVehicle.group);
    this.traffic = createCityTraffic();
    this.cityVehicles = [];
    for (const lane of this.traffic) {
      for (const car of lane.cars) {
        const vehicle = createVehicle(car.type, car.color);
        this.world.root.add(vehicle.group);
        this.cityVehicles[car.index] = vehicle;
      }
    }
    this._updateWorld(0, signalsAt(0));
    this.cam = new ChaseCamera(this.camera, this.canvas, this.container,
      () => this.egoVehicle.group.position,
      (w, h) => this.renderer.setSize(w, h));

    this.clock = new THREE.Clock();
    this._animate = this._animate.bind(this);
    this.rafId = requestAnimationFrame(this._animate);
  }

  _emitHud() {
    this.onHud({
      mph: this.paused ? 0 : Math.round(this.ego.speed * MPH_PER_MS),
      cash: Math.round(this.cash),
      health: 100,
      armor: 100,
      wanted: 2,
      phase: this.ego.phase,
      wait: Math.ceil(this.ego.wait),
    });
  }

  _updateWorld(dt, signals) {
    this.world.update(this.ego, signals, this.time);
    for (const lane of this.traffic) {
      for (const car of lane.cars) {
        const vehicle = this.cityVehicles[car.index];
        const pose = trafficPose(lane, car);
        vehicle.group.visible = Math.hypot(pose.x - this.ego.x, pose.z - this.ego.z) < 170;
        vehicle.group.position.set(pose.x, 0, pose.z);
        vehicle.group.rotation.y = pose.yaw;
        if (vehicle.group.visible) {
          for (const wheel of vehicle.wheels) wheel.rotation.z -= car.speed * dt / vehicle.wheelR;
        }
      }
    }
    for (const wheel of this.egoVehicle.wheels) wheel.rotation.z -= this.ego.speed * dt / this.egoVehicle.wheelR;
  }

  _animate() {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.25);
    if (!this.paused) {
      const steps = Math.max(1, Math.ceil(dt * 60));
      const step = dt / steps;
      let signals;
      for (let index = 0; index < steps; ++index) {
        this.time += step;
        this.ego = driveAt(this.time);
        signals = signalsAt(this.time);
        advanceCityTraffic(this.traffic, step, this.ego, signals);
        this.cash += this.ego.speed * step * 1.6;
      }
      this._updateWorld(dt, signals);
    }
    this.cam.update(Math.min(dt, 0.05), this.topdown);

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

  restart() {
    this.time = 0;
    this.ego = driveAt(0);
    this.traffic = createCityTraffic();
    this.cash = 128450;
    this.hudTimer = 0;
    this.paused = false;
    this._updateWorld(0, signalsAt(0));
    this._emitHud();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    this.cam.dispose();
    const c = this.canvas;
    const resources = new Set();
    this.scene.traverse(object => {
      if (object.isInstancedMesh || object.shadow) object.dispose();
      if (object.geometry) resources.add(object.geometry);
      if (!object.material) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        resources.add(material);
        for (const value of Object.values(material)) {
          if (value?.isTexture) resources.add(value);
        }
      }
    });
    for (const resource of resources) resource.dispose();
    this.envRT?.dispose();
    this.renderer.dispose();
    c.remove();
  }
}
