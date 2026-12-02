import * as THREE from 'three';

const CHASE_AZ = Math.PI;
const CHASE_EL = 0.30;
const CHASE_DIST = 9.6;
const EGO_TARGET_Y = 1.05;

/**
 * 追击环绕相机：鼠标拖拽 360°、滚轮缩放、双击复位、T 键俯视。
 * 目标点平滑跟随 getTarget() 返回的位置（自车）。
 */
export class ChaseCamera {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} container resize 时读取尺寸
   * @param {() => THREE.Vector3} getTarget 自车位置 getter
   * @param {(w: number, h: number) => void} [onResize] 尺寸变化回调（更新 renderer）
   */
  constructor(camera, canvas, container, getTarget, onResize) {
    this.camera = camera;
    this.canvas = canvas;
    this.container = container;
    this.getTarget = getTarget;
    this.onResize = onResize || (() => {});

    this.chase = { az: CHASE_AZ, el: CHASE_EL, dist: CHASE_DIST };
    this.orbit = {
      az: CHASE_AZ,
      el: CHASE_EL,
      dist: CHASE_DIST,
      target: new THREE.Vector3(0, EGO_TARGET_Y, 2),
    };
    this.camLookAt = this.orbit.target.clone();
    this._vWant = new THREE.Vector3();
    this._vDesired = new THREE.Vector3();

    this.drag = { active: false, x: 0, y: 0, id: null };
    this.canvas.style.cursor = 'grab';

    this._orbitPosition(this.camera.position);
    this.camera.lookAt(this.orbit.target);

    this._bindEvents();
  }

  _orbitPosition(out) {
    const r = this.orbit.dist * Math.cos(this.orbit.el);
    return out.set(
      this.orbit.target.x + r * Math.cos(this.orbit.az),
      this.orbit.target.y + this.orbit.dist * Math.sin(this.orbit.el),
      this.orbit.target.z + r * Math.sin(this.orbit.az)
    );
  }

  reset() {
    this.orbit.az = this.chase.az;
    this.orbit.el = this.chase.el;
    this.orbit.dist = this.chase.dist;
    this.orbit.target.set(0, EGO_TARGET_Y, 2);
    this.camLookAt.copy(this.orbit.target);
  }

  /* ---------- 事件 ---------- */

  _onPointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.drag.active = true;
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    this.drag.id = e.pointerId;
    this.canvas.style.cursor = 'grabbing';
    this.canvas.setPointerCapture?.(e.pointerId);
  };

  _onPointerMove = (e) => {
    if (!this.drag.active) return;
    const dx = e.clientX - this.drag.x;
    const dy = e.clientY - this.drag.y;
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    this.orbit.az -= dx * 0.006;
    this.orbit.el = Math.min(1.40, Math.max(0.02, this.orbit.el + dy * 0.005));
  };

  _onPointerUp = (e) => {
    if (!this.drag.active) return;
    this.drag.active = false;
    this.canvas.style.cursor = 'grab';
    if (e && this.drag.id != null) this.canvas.releasePointerCapture?.(this.drag.id);
  };

  _onPointerLeave = (e) => {
    if (this.drag.active && !this.canvas.hasPointerCapture?.(this.drag.id)) this._onPointerUp(e);
  };

  _onWheel = (e) => {
    e.preventDefault();
    this.orbit.dist = Math.min(32, Math.max(3.6, this.orbit.dist * (1 + Math.sign(e.deltaY) * 0.08)));
  };

  _onDblClick = () => this.reset();

  _onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.onResize(w, h);
  };

  _bindEvents() {
    const c = this.canvas;
    c.addEventListener('pointerdown', this._onPointerDown);
    c.addEventListener('pointermove', this._onPointerMove);
    c.addEventListener('pointerup', this._onPointerUp);
    c.addEventListener('pointercancel', this._onPointerUp);
    c.addEventListener('pointerleave', this._onPointerLeave);
    c.addEventListener('wheel', this._onWheel, { passive: false });
    c.addEventListener('dblclick', this._onDblClick);
    window.addEventListener('resize', this._onResize);
  }

  /* ---------- 每帧更新 ---------- */

  /**
   * @param {number} dt
   * @param {boolean} topdown 俯视模式
   */
  update(dt, topdown) {
    const p = this.getTarget();
    this._vWant.set(p.x, p.y + EGO_TARGET_Y, p.z);
    this.orbit.target.lerp(this._vWant, 1 - Math.pow(0.0025, dt));

    if (topdown) {
      this._vDesired.set(this.orbit.target.x - 0.01, this.orbit.target.y + 30, this.orbit.target.z + 0.01);
      this.camera.position.lerp(this._vDesired, 0.12);
      this.camLookAt.lerp(this.orbit.target, 0.2);
      this.camera.lookAt(this.camLookAt);
      return;
    }

    const desired = this._orbitPosition(this._vDesired);
    this.camera.position.lerp(desired, 1 - Math.pow(0.00001, dt));
    this.camLookAt.lerp(this.orbit.target, 1 - Math.pow(0.0008, dt));
    this.camera.lookAt(this.camLookAt);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const c = this.canvas;
    if (this.drag.id != null && c.hasPointerCapture?.(this.drag.id)) {
      c.releasePointerCapture?.(this.drag.id);
    }
    this.drag.active = false;
    this.drag.id = null;
    c.removeEventListener('pointerdown', this._onPointerDown);
    c.removeEventListener('pointermove', this._onPointerMove);
    c.removeEventListener('pointerup', this._onPointerUp);
    c.removeEventListener('pointercancel', this._onPointerUp);
    c.removeEventListener('pointerleave', this._onPointerLeave);
    c.removeEventListener('wheel', this._onWheel);
    c.removeEventListener('dblclick', this._onDblClick);
    window.removeEventListener('resize', this._onResize);
  }
}
