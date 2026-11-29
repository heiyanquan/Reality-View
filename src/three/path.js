/* ============================================================
   路径模型：直线 + 交替左右 90° 圆弧的无限延伸道路。
   坐标约定与 world.js 一致：前进方向 +X，右侧 +Z，yaw 绕 Y 轴。
   forward(θ) = (cosθ, -sinθ)（xz 平面），right(θ) = (sinθ, cosθ)。
   ============================================================ */

const DS = 2;          // 路径采样步长（米）
const ARC_R = 55;      // 弯道半径（路口转弯，非高速弯道）
const ARC_LEN = (Math.PI / 2) * ARC_R;

// 城市街区循环：三条直线 + 三个同向直角转弯，再三个反向转弯回到起点。
// 每 ~380m 一个路口，转完就是一条新方向的街。
const PATTERN = [
  { type: 's', len: 380 },
  { type: 'a', dir: 1,  len: ARC_LEN },
  { type: 's', len: 380 },
  { type: 'a', dir: 1,  len: ARC_LEN },
  { type: 's', len: 380 },
  { type: 'a', dir: 1,  len: ARC_LEN },
  { type: 's', len: 380 },
  { type: 'a', dir: -1, len: ARC_LEN },
  { type: 's', len: 380 },
  { type: 'a', dir: -1, len: ARC_LEN },
  { type: 's', len: 380 },
  { type: 'a', dir: -1, len: ARC_LEN },
];

/**
 * 预计算路径采样表。
 * @param {number} maxU 采样覆盖的最大里程（米），默认 80km
 */
export function createPath(maxU = 80000) {
  const px = [0], pz = [0], th = [0];
  const corners = [];
  let x = 0, z = 0, t = 0, u = 0, i = 0;

  while (u < maxU) {
    const seg = PATTERN[i++ % PATTERN.length];
    const u0 = u;
    const steps = Math.ceil(seg.len / DS);
    const dth = seg.type === 'a' ? seg.dir * DS / ARC_R : 0;
    for (let k = 0; k < steps; k++) {
      x += Math.cos(t) * DS;
      z += -Math.sin(t) * DS;
      t += dth;
      u += DS;
      px.push(x); pz.push(z); th.push(t);
    }
    if (seg.type === 'a') corners.push({ uStart: u0, uEnd: u, dir: seg.dir });
  }

  const n = px.length;

  /** u 处的路径点（弧长参数，世界/路径坐标） */
  function sample(uu) {
    const f = Math.min(Math.max(uu / DS, 0), n - 1.001);
    const i0 = Math.floor(f), fr = f - i0;
    return {
      x: px[i0] + (px[i0 + 1] - px[i0]) * fr,
      z: pz[i0] + (pz[i0 + 1] - pz[i0]) * fr,
      th: th[i0] + (th[i0 + 1] - th[i0]) * fr,
    };
  }

  return {
    sample,
    heading: (uu) => sample(uu).th,
    corners,

    /**
     * 把路径坐标 (u, 横向 z) 变换到"自车坐标系"：
     * 自车始终位于原点、朝 +X，世界随路径航向旋转。
     * @returns {{x,z,yaw}} 写入 out
     */
    toEgo(uu, z, dist, out) {
      const a = sample(uu), b = sample(dist);
      // 路径系下：自车位置减去 + 横向偏移沿该处右向量
      const rx = a.x - b.x + Math.sin(a.th) * z;
      const rz = a.z - b.z + Math.cos(a.th) * z;
      // 绕自车航向反向旋转，得到自车坐标系
      const c = Math.cos(b.th), s = Math.sin(b.th);
      out.x = rx * c - rz * s;
      out.z = rx * s + rz * c;
      out.yaw = a.th - b.th;
      return out;
    },
  };
}
