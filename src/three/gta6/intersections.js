import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF } from '../world.js';

/* ============================================================
   十字路口装饰：每个转弯节点生成
   - 人行横道（进口/出口各一）
   - 停止线
   - 直行延伸 stub（没走的那条路）+ 出口向后 stub（补全十字）
   - 交通信号灯
   节点按距离自车远近分配到固定大小的对象池，超出视野隐藏。
   ============================================================ */

const POOL = 4;
const RANGE = 175; // 节点中点距自车此范围内才显示

const _o = { x: 0, z: 0, yaw: 0 };

function asphaltMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x8f8580, roughness: 0.93, metalness: 0.02 });
}

// 直行 stub：64m 长 × 17.5m 宽的平面（本地 +X 为行进方向）
function makeStub() {
  const geo = new THREE.PlaneGeometry(64, 17.5);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, asphaltMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

// 人行横道：7 条白条，横跨全路宽
function makeCrosswalk() {
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const b = new THREE.BoxGeometry(0.45, 0.012, ROAD_HALF * 2 - 1.5);
    b.translate((i - 3) * 1.15, 0, 0);
    parts.push(b);
  }
  const geo = mergeGeometries(parts);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xf5f2ec, roughness: 0.7 }));
  mesh.receiveShadow = true;
  return mesh;
}

// 停止线：每车道一条
function makeStopLine() {
  const parts = [];
  for (const z of [-6, -2, 2, 6]) {
    const b = new THREE.BoxGeometry(0.4, 0.012, 3.4);
    b.translate(0, 0, z);
    parts.push(b);
  }
  const geo = mergeGeometries(parts);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xf5f2ec, roughness: 0.7 }));
  mesh.receiveShadow = true;
  return mesh;
}

// 交通信号灯：杆 + 横臂 + 灯头（红/黄/绿）
function makeTrafficLight() {
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x2e3238, roughness: 0.6, metalness: 0.5 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 5.4, 8), dark);
  pole.position.y = 2.7;
  pole.castShadow = true;
  g.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.3), dark);
  arm.position.set(0, 5.35, -0.65);
  g.add(arm);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.85, 0.28), dark);
  head.position.set(0, 4.85, -1.25);
  g.add(head);
  const lampGeo = new THREE.BoxGeometry(0.05, 0.2, 0.3);
  const colors = [0xff3b30, 0xffd23f, 0x35e065];
  for (let i = 0; i < 3; i++) {
    const lamp = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color: colors[i] }));
    lamp.position.set(-0.19, 5.15 - i * 0.3, -1.25);
    g.add(lamp);
  }
  return g;
}

/**
 * @param {THREE.Scene} scene
 * @returns {{ update: (frame: object) => void }} frame = { path, dist, b, cosB, sinB }
 */
export function createIntersections(scene) {
  const stubs = [], crosswalks = [], stops = [], lights = [];
  for (let i = 0; i < POOL; i++) {
    const s1 = makeStub(), s2 = makeStub();
    s1.position.y = 0.006; s2.position.y = 0.007;
    const cw1 = makeCrosswalk(), cw2 = makeCrosswalk();
    const sl = makeStopLine();
    const lt = makeTrafficLight();
    scene.add(s1, s2, cw1, cw2, sl, lt);
    stubs.push({ a: s1, b: s2 });
    crosswalks.push({ in: cw1, out: cw2 });
    stops.push(sl);
    lights.push(lt);
  }

  const place = (frame, u, z) => frame.path.toEgo(u, z, frame.dist, _o);
  const visibleCorners = [];

  function update(frame) {
    const { path, dist } = frame;
    visibleCorners.length = 0;
    for (const c of path.corners) {
      const mid = (c.uStart + c.uEnd) / 2;
      const d = mid - dist;
      if (Math.abs(d) < RANGE) visibleCorners.push({ c, d });
    }
    visibleCorners.sort((a, b) => Math.abs(a.d) - Math.abs(b.d));

    const n = Math.min(visibleCorners.length, POOL);
    for (let i = 0; i < POOL; i++) {
      const slot = i < n ? visibleCorners[i].c : null;
      const show = !!slot;
      for (const key of ['a', 'b']) stubs[i][key].visible = show;
      crosswalks[i].in.visible = crosswalks[i].out.visible = show;
      stops[i].visible = show;
      lights[i].visible = show;
      if (!slot) continue;

      // 进口（转弯前）与出口（转弯后）的道路朝向
      place(frame, slot.uStart - 8, 0);
      const yawIn = _o.yaw;
      const xIn = _o.x, zIn = _o.z;
      place(frame, slot.uEnd + 8, 0);
      const yawOut = _o.yaw;
      const xOut = _o.x, zOut = _o.z;

      // stub A：进口方向直行延伸（±32m，中心在弯点入口）
      stubs[i].a.position.set(xIn, 0.006, zIn);
      stubs[i].a.rotation.y = yawIn;
      // stub B：出口方向，补全十字路口的另一条腿
      stubs[i].b.position.set(xOut, 0.007, zOut);
      stubs[i].b.rotation.y = yawOut;

      // 人行横道：进口 uStart-7、出口 uEnd+7
      place(frame, slot.uStart - 7, 0);
      crosswalks[i].in.position.set(_o.x, 0.011, _o.z);
      crosswalks[i].in.rotation.y = _o.yaw;
      place(frame, slot.uEnd + 7, 0);
      crosswalks[i].out.position.set(_o.x, 0.011, _o.z);
      crosswalks[i].out.rotation.y = _o.yaw;

      // 停止线：进口横道前
      place(frame, slot.uStart - 10.5, 0);
      stops[i].position.set(_o.x, 0.012, _o.z);
      stops[i].rotation.y = _o.yaw;

      // 信号灯：进口右侧（+Z 侧）
      place(frame, slot.uStart - 12, ROAD_HALF + 0.8);
      lights[i].position.set(_o.x, 0, _o.z);
      lights[i].rotation.y = _o.yaw;
    }
  }

  return { update };
}
