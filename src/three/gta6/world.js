import * as THREE from 'three';
import { makeAsphaltTexture, makeWaterTexture, makeConcreteTexture } from '../textures.js';
import { makePalmGeometry, ROAD_HALF, CONVEYOR_SPAN } from '../world.js';
import { createIntersections } from './intersections.js';

/* ============================================================
   GTA6 / Vice City 风格世界：日落粉彩 + 曲线道路
   - 自车固定在原点朝 +X；世界通过 path.toEgo 变换呈现转弯
   - 道路/人行道/街区/沙滩/海面是沿路径每帧重建的 ribbon 网格
   - 沿路物体（虚线/建筑/招牌/路灯/棕榈）存"路径坐标"(u=dist+relX, z)
   ============================================================ */

const _dummy = new THREE.Object3D();
const _out = { x: 0, z: 0, yaw: 0 };
const _color = new THREE.Color();

/* ---------- 程序化贴图 ---------- */

function makePastelSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 1024;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 1024);
  g.addColorStop(0.00, '#6f5fb4');
  g.addColorStop(0.28, '#a97fc0');
  g.addColorStop(0.46, '#e58bb4');
  g.addColorStop(0.58, '#ff9d7e');
  g.addColorStop(0.64, '#ffc46b');
  g.addColorStop(0.70, '#f7b98a');
  g.addColorStop(1.00, '#eec39b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 1024);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeFacadeMaps() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ece9e6';
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = 'rgba(0,0,0,0.06)';
  ctx.lineWidth = 2;
  const cols = 6, rows = 12;
  const cw = s / cols, ch = s / rows;
  for (let y = 1; y < rows; y++) {
    ctx.beginPath(); ctx.moveTo(0, y * ch); ctx.lineTo(s, y * ch); ctx.stroke();
  }
  for (let x = 1; x < cols; x++) {
    ctx.beginPath(); ctx.moveTo(x * cw, 0); ctx.lineTo(x * cw, s); ctx.stroke();
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const wx = x * cw + cw * 0.18, wy = y * ch + ch * 0.16;
      const ww = cw * 0.64, wh = ch * 0.6;
      ctx.fillStyle = Math.random() > 0.5 ? '#46536a' : '#39445a';
      ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(wx, wy, ww, wh * 0.18);
    }
  }

  const e = document.createElement('canvas');
  e.width = e.height = s;
  const ectx = e.getContext('2d');
  ectx.fillStyle = '#000';
  ectx.fillRect(0, 0, s, s);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (Math.random() > 0.38) continue;
      const wx = x * cw + cw * 0.18, wy = y * ch + ch * 0.16;
      ectx.fillStyle = Math.random() > 0.25 ? '#ffca7a' : '#ffd9a8';
      ectx.fillRect(wx, wy, cw * 0.64, ch * 0.6);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const emissiveMap = new THREE.CanvasTexture(e);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

/* ---------- 天空 / 光照 ---------- */

function buildSky(scene) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(500, 40, 24),
    new THREE.MeshBasicMaterial({ map: makePastelSkyTexture(), side: THREE.BackSide, fog: false, depthWrite: false })
  );
  scene.add(sky);

  const sunDir = new THREE.Vector3(0.22, 0.07, 0.97).normalize();
  const sunSprite = new THREE.Mesh(
    new THREE.CircleGeometry(46, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd9a8, transparent: true, opacity: 0.9, fog: false, depthWrite: false })
  );
  sunSprite.position.copy(sunDir.clone().multiplyScalar(430));
  sunSprite.lookAt(0, 0, 0);
  scene.add(sunSprite);
  return sunDir;
}

function buildLights(scene, sunDir) {
  const hemi = new THREE.HemisphereLight(0xcbb8e8, 0xe8b090, 0.62);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffb27a, 2.7);
  sun.position.copy(sunDir.clone().multiplyScalar(90));
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30;
  sc.near = 1; sc.far = 220;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 3;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0xd8b8e8, 0.55);
  fill.position.set(-30, 30, -60);
  scene.add(fill);
}

/* ---------- 路径 ribbon（道路/地面/海面） ---------- */

// 沿路径 [dist-40, dist+440] 每 4m 采样一段，生成条带网格
function makeRibbon(z0, z1, y, material, uvScale) {
  const SEG = 120, U0 = -40, U1 = 440;
  const step = (U1 - U0) / SEG;
  const geo = new THREE.BufferGeometry();
  const posArr = new Float32Array((SEG + 1) * 2 * 3);
  const uvArr = new Float32Array((SEG + 1) * 2 * 2);
  const nrmArr = new Float32Array((SEG + 1) * 2 * 3);
  for (let i = 0; i < (SEG + 1) * 2; i++) nrmArr.set([0, 1, 0], i * 3);
  const idx = [];
  for (let i = 0; i < SEG; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geo.setIndex(idx);
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  const zmin = Math.min(z0, z1);
  const update = (frame) => {
    const { path, dist, b, cosB, sinB } = frame;
    for (let i = 0; i <= SEG; i++) {
      const u = dist + U0 + i * step;
      const a = path.sample(u);
      for (let j = 0; j < 2; j++) {
        const z = j === 0 ? z0 : z1;
        const rx = a.x - b.x + Math.sin(a.th) * z;
        const rz = a.z - b.z + Math.cos(a.th) * z;
        const o = (i * 2 + j) * 3;
        posArr[o] = rx * cosB - rz * sinB;
        posArr[o + 1] = y;
        posArr[o + 2] = rx * sinB + rz * cosB;
        const ou = (i * 2 + j) * 2;
        uvArr[ou] = (u - (dist + U0)) / uvScale[0];
        uvArr[ou + 1] = (z - zmin) / uvScale[1];
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.uv.needsUpdate = true;
  };

  return { mesh, update };
}

function buildGroundRibbons(scene) {
  const asphaltTex = makeAsphaltTexture();
  asphaltTex.repeat.set(1, 1);
  const concreteTex = makeConcreteTexture();
  concreteTex.repeat.set(1, 1);
  const waterTex = makeWaterTexture();
  waterTex.repeat.set(1, 1);

  const roadMat = new THREE.MeshStandardMaterial({ map: asphaltTex, color: 0xcbb8ae, roughness: 0.93, metalness: 0.02 });
  const walkMat = new THREE.MeshStandardMaterial({ map: concreteTex, color: 0xe8d9cf, roughness: 0.95 });
  const cityMat = new THREE.MeshStandardMaterial({ color: 0xdcc8bb, roughness: 1.0 });
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xf2d8a7, roughness: 1.0 });
  const waterMat = new THREE.MeshStandardMaterial({
    map: waterTex, color: 0xf0a58c,
    roughness: 0.22, metalness: 0.35, envMapIntensity: 0.9,
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf2ede6, roughness: 0.65 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xe8c96a, roughness: 0.7 });

  const ribbons = [
    makeRibbon(-ROAD_HALF - 0.8, ROAD_HALF + 0.8, 0, roadMat, [21.7, 4.25]),
    makeRibbon(ROAD_HALF + 0.8, ROAD_HALF + 4.2, 0.02, walkMat, [13, 0.42]),
    makeRibbon(-(ROAD_HALF + 4.2), -(ROAD_HALF + 0.8), 0.02, walkMat, [13, 0.42]),
    makeRibbon(-(ROAD_HALF + 4.2), -150, -0.005, cityMat, [1, 1]),
    makeRibbon(ROAD_HALF + 4.2, 62, -0.005, sandMat, [1, 1]),
    makeRibbon(62, 330, -0.3, waterMat, [39, 28]),
    // 边线 / 中央双黄线
    makeRibbon(8.05, 8.3, 0.012, whiteMat, [1, 1]),
    makeRibbon(-8.3, -8.05, 0.012, whiteMat, [1, 1]),
    makeRibbon(0.05, 0.3, 0.012, yellowMat, [1, 1]),
    makeRibbon(-0.3, -0.05, 0.012, yellowMat, [1, 1]),
  ];
  for (const r of ribbons) scene.add(r.mesh);
  return { ribbons, waterMat };
}

/* ---------- 沿路物体（虚线/建筑/招牌/路灯/棕榈） ---------- */

function buildDashes(scene) {
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf2ede6, roughness: 0.65 });
  const DASH_GAP = 9;
  const data = [];
  for (const z of [4, -4]) {
    for (let x = -126; x < 126; x += DASH_GAP) data.push({ x, z });
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(3.0, 0.02, 0.14), whiteMat, data.length);
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return { data, mesh };
}

const PASTELS = [
  0xf7d9e3, 0xfbeed3, 0xd6ecdf, 0xcfe0f4,
  0xf6e7bd, 0xe9dcf5, 0xffffff, 0xf9d9c0, 0xe8f0d8,
];

// 街区风格：每 ~466m 一个街区，转弯进入新街区时街景随之变化
const STYLES = [
  { pal: [0xf7d9e3, 0xffffff, 0xf9d9c0, 0xfbeed3], h: 1.0,  palm: 0.9, signs: true  }, // 粉白海滨
  { pal: [0xd6ecdf, 0xcfe0f4, 0xe8f0d8, 0xffffff], h: 1.4,  palm: 0.5, signs: true  }, // 薄荷高楼
  { pal: [0xe9dcf5, 0xf6e7bd, 0xf7d9e3, 0xd6ecdf], h: 0.7,  palm: 1.0, signs: false }, // 矮楼公寓
  { pal: [0xcfe0f4, 0xf9d9c0, 0xe9dcf5, 0xfbeed3], h: 1.15, palm: 0.7, signs: true  }, // 蓝顶商业
];
const STYLE_LEN = 466; // 与路径里程大致对齐（直线段+弯道）
const styleAt = (u) => {
  const b = Math.floor(u / STYLE_LEN) % STYLES.length;
  return STYLES[(b + STYLES.length) % STYLES.length];
};

function makeBuildingData() {
  const data = [];
  const half = CONVEYOR_SPAN / 2;
  for (let x = -half; x < half; x += 11 + Math.random() * 7) {
    data.push({
      x: x + Math.random() * 4,
      z: -(ROAD_HALF + 15 + Math.random() * 4),
      w: 9 + Math.random() * 7,
      d: 10 + Math.random() * 5,
      h: 7 + Math.random() * 22,
      ci: Math.floor(Math.random() * 8),
    });
  }
  for (let x = -half + 8; x < half; x += 16 + Math.random() * 10) {
    data.push({
      x: x + Math.random() * 6,
      z: -(ROAD_HALF + 36 + Math.random() * 8),
      w: 12 + Math.random() * 10,
      d: 12 + Math.random() * 6,
      h: 22 + Math.random() * 26,
      ci: Math.floor(Math.random() * 8),
    });
  }
  return data;
}

function buildBuildings(scene) {
  const { map, emissiveMap } = makeFacadeMaps();
  const mat = new THREE.MeshStandardMaterial({
    map, emissiveMap,
    emissive: 0xffbe78, emissiveIntensity: 0.55,
    roughness: 0.85, metalness: 0.05,
  });
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const data = makeBuildingData();
  const mesh = new THREE.InstancedMesh(geo, mat, data.length);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const color = new THREE.Color();
  data.forEach((b, i) => mesh.setColorAt(i, color.setHex(PASTELS[i % PASTELS.length])));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);

  const NEONS = [0xff5fa2, 0x4dd8ff, 0xffd23f, 0xb678ff, 0x7dffb0, 0xff8a5c];
  const signs = [];
  const signGeo = new THREE.BoxGeometry(1, 1, 0.18);
  const rowA = data.filter((b, i) => b.z > -35);
  for (let i = 0; i < rowA.length; i += 2) {
    const b = rowA[i];
    const w = 3 + Math.random() * 3.5, h = 0.9 + Math.random() * 1.1;
    const y = 4 + Math.random() * Math.max(2, b.h - 6);
    const m = new THREE.Mesh(signGeo, new THREE.MeshBasicMaterial({
      color: NEONS[Math.floor(Math.random() * NEONS.length)],
    }));
    m.scale.set(w, h, 1);
    scene.add(m);
    signs.push({ mesh: m, x: b.x, z: b.z + b.d / 2 + 0.12, y });
  }
  return { data, mesh, signs };
}

function buildLamps(scene) {
  const spacing = 21;
  const data = [];
  for (const side of [-1, 1]) {
    for (let x = -126; x < 126; x += spacing) {
      data.push({ x: x + (side > 0 ? 10 : 0), z: side * (ROAD_HALF + 1.4), side });
    }
  }
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.07, 5.6, 6);
  poleGeo.translate(0, 2.8, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 0.6, metalness: 0.6 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, data.length);
  poles.castShadow = true;
  poles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  poles.frustumCulled = false;

  const headGeo = new THREE.BoxGeometry(0.55, 0.12, 0.24);
  const headMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const heads = new THREE.InstancedMesh(headGeo, headMat, data.length);
  heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  heads.frustumCulled = false;

  scene.add(poles, heads);
  return { data, poles, heads };
}

function buildPalms(scene) {
  const palmMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  const palms = [];
  for (let x = -126; x < 126; x += 17) {
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(makePalmGeometry(6 + Math.random() * 2.5), palmMat);
      p.castShadow = true;
      scene.add(p);
      palms.push({ mesh: p, x: x + Math.random() * 5, z: side * (ROAD_HALF + 4.6 + Math.random() * 2.5), ry: Math.random() * Math.PI, seed: Math.random() });
    }
  }
  return palms;
}

/* ---------- 入口 ---------- */

/**
 * 构建 GTA6 风格世界（曲线路径版）。
 * @param {THREE.Scene} scene
 * @param {object} path createPath() 返回的路径对象
 * @returns {{ scrollStatics: (dist: number) => void }} dist = 自车累计里程
 */
export function buildGtaWorld(scene, path) {
  const sunDir = buildSky(scene);
  buildLights(scene, sunDir);
  const ground = buildGroundRibbons(scene);
  const dashes = buildDashes(scene);
  const buildings = buildBuildings(scene);
  const lamps = buildLamps(scene);
  const palms = buildPalms(scene);
  const intersections = createIntersections(scene);

  let prevDist = 0;

  // 每帧变换上下文：自车航向 + 采样
  const makeFrame = (dist) => {
    const b = path.sample(dist);
    return { path, dist, b, cosB: Math.cos(b.th), sinB: Math.sin(b.th) };
  };
  const place = (frame, u, z, out) => path.toEgo(u, z, frame.dist, out);

  // 沿路物体的 relX（相对自车里程）→ 绝对路径坐标 u，并做传送带式回绕
  const trackU = (o, dist) => {
    if (o.u === undefined) o.u = dist + o.x;
    while (o.u < dist - 140) o.u += CONVEYOR_SPAN;
    while (o.u > dist + 140) o.u -= CONVEYOR_SPAN;
    return o.u;
  };

  return {
    /**
     * @param {number} dist 自车累计里程（米）
     */
    scrollStatics(dist) {
      const frame = makeFrame(dist);

      for (const r of ground.ribbons) r.update(frame);
      if (ground.waterMat.map) ground.waterMat.map.offset.x += (dist - prevDist) * 0.004;
      prevDist = dist;

      // —— 虚线 ——
      for (let i = 0; i < dashes.data.length; i++) {
        const d = dashes.data[i];
        place(frame, trackU(d, dist), d.z, _out);
        _dummy.position.set(_out.x, 0.014, _out.z);
        _dummy.rotation.set(0, _out.yaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        dashes.mesh.setMatrixAt(i, _dummy.matrix);
      }
      dashes.mesh.instanceMatrix.needsUpdate = true;

      // —— 建筑（颜色/高度随街区风格变化）——
      for (let i = 0; i < buildings.data.length; i++) {
        const b = buildings.data[i];
        const u = trackU(b, dist);
        const st = styleAt(u);
        place(frame, u, b.z, _out);
        _dummy.position.set(_out.x, 0, _out.z);
        _dummy.rotation.set(0, _out.yaw, 0);
        _dummy.scale.set(b.w, b.h * st.h, b.d);
        _dummy.updateMatrix();
        buildings.mesh.setMatrixAt(i, _dummy.matrix);
        buildings.mesh.setColorAt(i, _color.setHex(st.pal[b.ci % st.pal.length]));
      }
      buildings.mesh.instanceMatrix.needsUpdate = true;
      if (buildings.mesh.instanceColor) buildings.mesh.instanceColor.needsUpdate = true;

      // —— 霓虹招牌（部分街区没有霓虹）——
      for (const s of buildings.signs) {
        const u = trackU(s, dist);
        place(frame, u, s.z, _out);
        s.mesh.position.set(_out.x, s.y, _out.z);
        s.mesh.rotation.y = _out.yaw;
        s.mesh.visible = styleAt(u).signs;
      }

      // —— 路灯（灯头朝道路，right 向量 = (sin yaw, cos yaw)）——
      for (let i = 0; i < lamps.data.length; i++) {
        const l = lamps.data[i];
        place(frame, trackU(l, dist), l.z, _out);
        _dummy.position.set(_out.x, 0, _out.z);
        _dummy.rotation.set(0, _out.yaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        lamps.poles.setMatrixAt(i, _dummy.matrix);
        const inward = -Math.sign(l.z);
        _dummy.position.set(_out.x + Math.sin(_out.yaw) * inward * 0.55, 5.55, _out.z + Math.cos(_out.yaw) * inward * 0.55);
        _dummy.updateMatrix();
        lamps.heads.setMatrixAt(i, _dummy.matrix);
      }
      lamps.poles.instanceMatrix.needsUpdate = true;
      lamps.heads.instanceMatrix.needsUpdate = true;

      // —— 棕榈（密度随街区风格变化）——
      for (const p of palms) {
        const u = trackU(p, dist);
        place(frame, u, p.z, _out);
        p.mesh.position.set(_out.x, 0, _out.z);
        p.mesh.rotation.y = _out.yaw + p.ry;
        p.mesh.visible = (p.seed * 100) < styleAt(u).palm * 100;
      }

      // —— 十字路口装饰 ——
      intersections.update(frame);
    },
  };
}
