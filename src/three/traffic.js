import { createVehicle } from './vehicles.js';
import { CONVEYOR_SPAN } from './world.js';

const EGO_BASE_SPEED = 17.9; // ≈40 mph
const MIN_GAP = 6;
const SAFE_GAP = 12;

const TRAFFIC_DEFS = [
  { x:  26, z:  2, type: 'van',    color: 0xf4f4f4, spd: 13.5, dir:  1 },
  { x:  58, z:  6, type: 'sedan',  color: 0xe8e8e8, spd: 15.5, dir:  1 },
  { x: -22, z:  6, type: 'pickup', color: 0x1c2634, spd: 14.0, dir:  1 },
  { x: -62, z:  2, type: 'suv',    color: 0x33383e, spd: 13.0, dir:  1 },
  { x:  18, z: -2, type: 'pickup', color: 0x14161a, spd: 14.5, dir: -1 },
  { x:  74, z: -2, type: 'sedan',  color: 0x2e5a88, spd: 15.0, dir: -1 },
  { x: -34, z: -6, type: 'trailer',color: 0xdfe3e6, spd: 13.0, dir: -1 },
  { x:  96, z: -6, type: 'van',    color: 0xe9edf0, spd: 14.0, dir: -1 },
  { x: -96, z: -6, type: 'sedan',  color: 0x6b7280, spd: 14.5, dir: -1 },
];

/**
 * 生成自车和交通流。
 * @param {THREE.Scene} scene
 * @returns {TrafficState} 传给 stepTraffic 的状态对象
 */
export function createTraffic(scene) {
  const ego = createVehicle('pickup', 0x9fb2c8, { coverColor: 0x2f7fd0 });
  ego.group.position.set(0, 0, 2);
  scene.add(ego.group);

  const traffic = TRAFFIC_DEFS.map((d) => {
    const v = createVehicle(d.type, d.color);
    v.group.position.set(d.x, 0, d.z);
    v.group.rotation.y = d.dir === 1 ? 0 : Math.PI;
    scene.add(v.group);
    return { mesh: v.group, wheels: v.wheels, wheelR: v.wheelR, x: d.x, z: d.z, spd: d.spd, cur: d.spd, dir: d.dir };
  });

  // 自车作为同向车道的障碍物参与交通车跟车计算
  const egoObstacle = { x: 0, z: 2, dir: 1, cur: EGO_BASE_SPEED, isEgo: true };
  return {
    ego,
    traffic,
    egoObstacle,
    obstacles: [...traffic, egoObstacle],
    egoSpeed: EGO_BASE_SPEED,
  };
}

/**
 * 推进交通模拟一帧。
 * @param {TrafficState} state createTraffic 的返回值
 * @param {number} dt 秒
 * @returns {number} 世界应后退的距离（米）= egoSpeed * dt
 */
export function stepTraffic(state, dt) {
  const { ego, traffic, egoObstacle, obstacles } = state;

  // 交通车之间的跟车：同车道同方向，前车太近就减速，避免互相穿透
  for (const t of traffic) {
    let gap = Infinity, leader = null;
    for (const o of obstacles) {
      if (o === t || o.dir !== t.dir || Math.abs(o.z - t.z) > 0.5) continue;
      let g = t.dir === 1 ? o.x - t.x : t.x - o.x;
      g = ((g % CONVEYOR_SPAN) + CONVEYOR_SPAN) % CONVEYOR_SPAN;
      if (g > 0 && g < gap) { gap = g; leader = o; }
    }
    if (leader && gap < SAFE_GAP) {
      t.cur += (Math.min(t.cur, leader.cur * 0.98) - t.cur) * 0.08;
    } else {
      t.cur += (t.spd - t.cur) * 0.02;
    }
  }

  // 自车跟车：同向同车道前车太近且更慢就减速跟随
  let frontCar = null, frontDist = Infinity;
  for (const t of traffic) {
    if (t.dir !== 1) continue;
    if (Math.abs(t.z - ego.group.position.z) > 2.5) continue;
    const dist = t.x - ego.group.position.x;
    if (dist > 0 && dist < frontDist) { frontDist = dist; frontCar = t; }
  }
  if (frontCar && frontDist < MIN_GAP + frontCar.wheelR * 2) {
    const targetSpeed = Math.min(state.egoSpeed, frontCar.cur * 0.98);
    state.egoSpeed += (targetSpeed - state.egoSpeed) * 0.05;
  } else {
    state.egoSpeed += (EGO_BASE_SPEED - state.egoSpeed) * 0.02;
  }

  const dx = state.egoSpeed * dt;

  egoObstacle.x = ego.group.position.x;
  egoObstacle.z = ego.group.position.z;
  egoObstacle.cur = state.egoSpeed;

  // 移动交通流（dir=-1 的车整体旋转 π，车头仍朝本地 +X，车轮转向与方向无关）
  for (const t of traffic) {
    const rel = t.dir * t.cur - state.egoSpeed;
    t.x += rel * dt;
    if (t.x > 126) t.x -= CONVEYOR_SPAN;
    if (t.x < -126) t.x += CONVEYOR_SPAN;
    t.mesh.position.x = t.x;
    const spin = (t.cur / t.wheelR) * dt;
    for (const w of t.wheels) w.rotation.z -= spin;
  }

  // 自车车轮
  const egoSpin = (state.egoSpeed / ego.wheelR) * dt;
  for (const w of ego.wheels) w.rotation.z -= egoSpin;

  return dx;
}
