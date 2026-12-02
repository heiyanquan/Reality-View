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
export function createTraffic(scene, opts = {}) {
  const ego = createVehicle(opts.egoType || 'pickup', opts.egoColor ?? 0x9fb2c8, { coverColor: opts.coverColor ?? 0x2f7fd0 });
  ego.group.position.set(0, 0, 2);
  scene.add(ego.group);

  const defs = opts.trafficDefs || TRAFFIC_DEFS;
  const traffic = defs.map((d) => {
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
      if (o === t || o.dir !== t.dir || Math.abs(o.z - t.z) > 1.3) continue;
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

  /* ---------- 超车变道 ---------- */
  // 同向车道：z=2 自车道 / z=6 超车道；-Z 侧为对向车道不可进入
  const OT = (state.ot ||= { mode: 'cruise', targetZ: 2, lead: null });
  const egoX = ego.group.position.x;
  const laneZ = ego.group.position.z < 4 ? 2 : 6;
  const otherZ = laneZ === 2 ? 6 : 2;

  // 目标车道可否汇入：该车道所有同向车要么在身后 >14m，要么在前方 >30m
  const laneGapOK = (z) => !traffic.some(t =>
    t.dir === 1 && Math.abs(t.z - z) < 0.6 &&
    !(t.x < egoX - 14 || t.x > egoX + 30));

  // 目标车道是否有车与自车并行（|Δx|<9m）——有则冻结横移
  const laneBlocked = (z) => traffic.some(t =>
    t.dir === 1 && Math.abs(t.z - z) < 0.6 && Math.abs(t.x - egoX) < 9);

  if (OT.mode === 'cruise') {
    // 当前车道前车：太近且更慢 → 尝试超车
    let lead = null, leadDist = Infinity;
    for (const t of traffic) {
      if (t.dir !== 1 || Math.abs(t.z - laneZ) > 0.6) continue;
      const dist = t.x - egoX;
      if (dist > 0 && dist < leadDist) { leadDist = dist; lead = t; }
    }
    if (lead && leadDist < 24 && lead.cur < state.egoSpeed - 0.8 && laneGapOK(otherZ)) {
      OT.mode = 'passing';
      OT.targetZ = otherZ;
      OT.lead = lead;
      OT.t = 0;
    }
  } else {
    OT.t = (OT.t || 0) + dt;
    // 超车中 / 返回中：横向平滑变道，并行障碍则原地等待
    const dz = OT.targetZ - ego.group.position.z;
    if (Math.abs(dz) > 0.03 && !laneBlocked(OT.targetZ)) {
      const lat = Math.min(Math.abs(dz), 2.6 * dt);
      ego.group.position.z += Math.sign(dz) * lat;
    }
    if (Math.abs(OT.targetZ - ego.group.position.z) < 0.03) {
      ego.group.position.z = OT.targetZ;
      if (OT.mode === 'passing') OT.mode = 'passed';
    }
    // 前车被超越（落到身后或甩开很远）→ 尝试回到右侧车道
    if ((OT.mode === 'passing' || OT.mode === 'passed') &&
        (!OT.lead || OT.lead.x < egoX - 4 || OT.lead.x - egoX > 45 || OT.t > 14) &&
        laneGapOK(2)) {
      OT.mode = 'return';
      OT.targetZ = 2;
    }
    if (OT.mode === 'return' && Math.abs(2 - ego.group.position.z) < 0.03) {
      ego.group.position.z = 2;
      OT.mode = 'cruise';
      OT.lead = null;
      OT.t = 0;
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
    const spin = (t.cur / t.wheelR) * dt;
    for (const w of t.wheels) w.rotation.z -= spin;
  }

  // 自车车轮
  const egoSpin = (state.egoSpeed / ego.wheelR) * dt;
  for (const w of ego.wheels) w.rotation.z -= egoSpin;

  return dx;
}

/**
 * 把交通流逻辑坐标写到 mesh 上。
 * path 为 createPath() 返回的路径对象；传 null 表示直线世界（旧行为）。
 * @param {TrafficState} state
 * @param {object|null} path
 * @param {number} dist 自车已行驶的弧长（米）
 */
export function poseTraffic(state, path, dist = 0) {
  const out = { x: 0, z: 0, yaw: 0 };
  for (const t of state.traffic) {
    if (path) {
      path.toEgo(dist + t.x, t.z, dist, out);
      t.mesh.position.set(out.x, 0, out.z);
      t.mesh.rotation.y = out.yaw + (t.dir === -1 ? Math.PI : 0);
    } else {
      t.mesh.position.set(t.x, 0, t.z);
      t.mesh.rotation.y = t.dir === -1 ? Math.PI : 0;
    }
  }
  // 自车：原点 + 横向车道坐标（变道逻辑直接维护 position.z）
  const e = state.ego.group;
  e.position.x = 0;
  e.position.y = 0;
  e.rotation.y = 0;
}
