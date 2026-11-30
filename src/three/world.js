import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeSkyTexture, makeAsphaltTexture, makeWaterTexture, makeConcreteTexture } from './textures.js';

/* ============================================================
   世界坐标约定（务必保持）
   - 道路沿 X 轴延伸，自车朝 +X 行驶
   - 自车右侧（海的一侧）是 +Z
   - 对向车道在 -Z
   - 车辆模型的"车头"一律建在 +X 侧，长轴沿 X
   ============================================================ */

export const ROAD_HALF = 8;          // 可行驶区半宽（z: -8..8）
export const LANE_W = 4;
export const CONVEYOR_SPAN = 252;    // 循环区间 [−126, 126]，能被各种间距整除

// 每帧更新实例矩阵用的临时 Object3D（模块级复用，避免分配）
const _dummy = new THREE.Object3D();

function addColorAttribute(geometry, color) {
  const c = new THREE.Color(color);
  const n = geometry.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

// 把一棵棕榈（树干 + 8 片叶子）合并成单个几何体，用顶点色区分材质
export function makePalmGeometry(h) {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.14, 0.26, h, 8);
  trunk.translate(0, h / 2, 0);
  addColorAttribute(trunk, 0x6b5a45);
  parts.push(trunk);

  const nLeaves = 8;
  for (let i = 0; i < nLeaves; i++) {
    const leaf = new THREE.ConeGeometry(0.5, 3.2, 4);
    const a = (i / nLeaves) * Math.PI * 2;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(Math.cos(a) * 1.0, h + 0.2, Math.sin(a) * 1.0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.sin(a) * 1.15, 0, Math.cos(a) * 1.15)),
      new THREE.Vector3(1, 1, 1)
    );
    leaf.applyMatrix4(m);
    addColorAttribute(leaf, 0x35592f);
    parts.push(leaf);
  }
  return mergeGeometries(parts);
}

function buildSky(scene) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(500, 40, 24),
    new THREE.MeshBasicMaterial({ map: makeSkyTexture(), side: THREE.BackSide, fog: false, depthWrite: false })
  );
  scene.add(sky);

  // 太阳
  const sunDir = new THREE.Vector3(0.55, 0.16, 0.82).normalize();
  const sunSprite = new THREE.Mesh(
    new THREE.CircleGeometry(26, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.85, fog: false, depthWrite: false })
  );
  sunSprite.position.copy(sunDir.clone().multiplyScalar(430));
  sunSprite.lookAt(0, 0, 0);
  scene.add(sunSprite);
  return sunDir;
}

function buildLights(scene, sunDir) {
  const hemi = new THREE.HemisphereLight(0xcfe4f5, 0x40474e, 0.55);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe0b0, 3.0);
  sun.position.copy(sunDir.clone().multiplyScalar(90));
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  // 阴影范围收到 ±28m：可见区域被雾遮住大半，超出部分本来就看不清；
  // 范围越小，同样 2048 分辨率下阴影越锐利
  sc.left = -28; sc.right = 28; sc.top = 28; sc.bottom = -28;
  sc.near = 1; sc.far = 220;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 3;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0x8fb4d8, 0.8);
  fill.position.set(-40, 20, -50);
  scene.add(fill);
}

function buildGround(scene) {
  const asphalt = makeAsphaltTexture();
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(520, ROAD_HALF * 2 + 2),
    new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.93, metalness: 0.02 })
  );
  road.rotation.x = -Math.PI / 2;
  road.receiveShadow = true;
  scene.add(road);

  // 路外地面（土/草地）
  const dirtMat = new THREE.MeshStandardMaterial({ color: 0x6f6a52, roughness: 1.0 });
  for (const side of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(520, 120), dirtMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(0, -0.02, side * (ROAD_HALF + 1 + 60));
    strip.receiveShadow = true;
    scene.add(strip);
  }
}

function buildLaneLines(scene) {
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e4, roughness: 0.65, metalness: 0.0 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xd8b23c, roughness: 0.7 });

  const solidLine = (z, mat, width = 0.14) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(CONVEYOR_SPAN, 0.02, width), mat);
    m.position.set(0, 0.012, z);
    m.receiveShadow = true;
    scene.add(m);
  };
  solidLine(ROAD_HALF - 0.25, whiteMat);     // 右外侧白实线
  solidLine(-(ROAD_HALF - 0.25), whiteMat);  // 左外侧白实线
  solidLine(0.16, yellowMat);                // 中央双黄线
  solidLine(-0.16, yellowMat);

  // 移动的虚线（InstancedMesh，跟随自车滚动，制造前进感）
  const DASH_GAP = 9;
  const dashData = [];
  for (const z of [4, -4]) {
    for (let x = -126; x < 126; x += DASH_GAP) {
      dashData.push({ x, z });
    }
  }
  const dashGeo = new THREE.BoxGeometry(3.0, 0.02, 0.14);
  const dashMesh = new THREE.InstancedMesh(dashGeo, whiteMat, dashData.length);
  dashMesh.receiveShadow = true;
  dashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  updateDashMatrices(dashMesh, dashData);
  scene.add(dashMesh);
  return { data: dashData, mesh: dashMesh };
}

function updateDashMatrices(mesh, data) {
  for (let i = 0; i < data.length; i++) {
    const d = data[i];
    _dummy.position.set(d.x, 0.014, d.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    mesh.setMatrixAt(i, _dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

function buildCurbs(scene) {
  const concrete = makeConcreteTexture();
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(CONVEYOR_SPAN, 0.3, 0.55),
      new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.9 })
    );
    curb.position.set(0, 0.15, side * (ROAD_HALF + 0.3));
    curb.receiveShadow = true;
    curb.castShadow = true;
    scene.add(curb);

    const walk = new THREE.Mesh(
      new THREE.PlaneGeometry(CONVEYOR_SPAN, 3.4),
      new THREE.MeshStandardMaterial({ color: 0xa8a49a, roughness: 0.95 })
    );
    walk.rotation.x = -Math.PI / 2;
    walk.position.set(0, 0.02, side * (ROAD_HALF + 0.6 + 1.7));
    walk.receiveShadow = true;
    scene.add(walk);
  }
}

function buildSea(scene) {
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(620, 160, 1, 1),
    new THREE.MeshStandardMaterial({
      map: makeWaterTexture(),
      roughness: 0.18, metalness: 0.45, envMapIntensity: 1.0,
      color: 0x9fc4d8,
    })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.35, ROAD_HALF + 90);
  water.receiveShadow = true;
  scene.add(water);

  // 岸边的抛石护坡（InstancedMesh；和棕榈树一样随世界后退）
  const rockGeo = new THREE.DodecahedronGeometry(0.72, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8b8478, roughness: 0.95, flatShading: true });
  const rockData = [];
  for (let x = -126; x < 126; x += 2.2) {
    rockData.push({
      x,
      y: 0.05,
      z: ROAD_HALF + 4.2 + Math.random() * 1.8,
      rx: Math.random() * 3, ry: Math.random() * 3, rz: Math.random() * 3,
      s: (0.55 + Math.random() * 0.35) / 0.72,
    });
  }
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockData.length);
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  updateRockMatrices(rocks, rockData);
  scene.add(rocks);
  return { data: rockData, mesh: rocks };
}

function updateRockMatrices(mesh, data) {
  for (let i = 0; i < data.length; i++) {
    const r = data[i];
    _dummy.position.set(r.x, r.y, r.z);
    _dummy.rotation.set(r.rx, r.ry, r.rz);
    _dummy.scale.setScalar(r.s);
    _dummy.updateMatrix();
    mesh.setMatrixAt(i, _dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

function buildPalms(scene) {
  // 所有棕榈树合并为单个 InstancedMesh（1 次 draw call），通过实例 scale 实现高度与树冠差异
  const palmMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  const palmGeo = makePalmGeometry(7);
  const palmData = [];
  for (let x = -126; x < 126; x += 21) {
    for (const side of [-1, 1]) {
      const sy = (6 + Math.random() * 2) / 7;
      const sxz = 0.9 + Math.random() * 0.22;
      palmData.push({
        x: x + Math.random() * 6,
        z: side * (ROAD_HALF + 4.5 + Math.random() * 2),
        ry: Math.random() * Math.PI,
        sxz,
        sy,
      });
    }
  }
  const palms = new THREE.InstancedMesh(palmGeo, palmMat, palmData.length);
  palms.castShadow = true;
  palms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  updatePalmMatrices(palms, palmData);
  scene.add(palms);
  return { data: palmData, mesh: palms };
}

function updatePalmMatrices(mesh, data) {
  for (let i = 0; i < data.length; i++) {
    const p = data[i];
    _dummy.position.set(p.x, 0, p.z);
    _dummy.rotation.set(0, p.ry, 0);
    _dummy.scale.set(p.sxz, p.sy, p.sxz);
    _dummy.updateMatrix();
    mesh.setMatrixAt(i, _dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

function buildBoats(scene) {
  const makeBoat = () => {
    const b = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.5, 4, 8), new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.5 }));
    hull.rotation.z = Math.PI / 2;
    hull.position.y = 0.15;
    b.add(hull);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 3.4, 6), new THREE.MeshStandardMaterial({ color: 0xb0b6bc }));
    mast.position.y = 1.8;
    b.add(mast);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.6), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8, side: THREE.DoubleSide }));
    sail.position.set(0.5, 2.0, 0);
    b.add(sail);
    return b;
  };
  const boats = [];
  for (let i = 0; i < 9; i++) {
    const b = makeBoat();
    const x = -200 + i * 50 + Math.random() * 20;
    b.position.set(x, -0.1, ROAD_HALF + 22 + Math.random() * 55);
    b.rotation.y = Math.random() * Math.PI * 2;
    scene.add(b);
    boats.push(b);
  }
  return boats;
}

/**
 * 构建整个静态世界（天空/光照/地面/车道线/路缘/海面/棕榈/帆船/护石）。
 * @param {THREE.Scene} scene
 * @returns {{ scrollStatics: (dx: number) => void }}
 */
export function buildWorld(scene) {
  const sunDir = buildSky(scene);
  buildLights(scene, sunDir);
  buildGround(scene);
  const dashes = buildLaneLines(scene);
  buildCurbs(scene);
  const sea = buildSea(scene);
  const palms = buildPalms(scene);
  const boats = buildBoats(scene);

  return {
    /** 世界后退 dx 米：虚线/棕榈/护石同步，帆船慢速且带浮动 */
    scrollStatics(dx) {
      for (const d of dashes.data) {
        d.x -= dx;
        if (d.x < -126) d.x += CONVEYOR_SPAN;
      }
      updateDashMatrices(dashes.mesh, dashes.data);

      for (const p of palms.data) {
        p.x -= dx;
        if (p.x < -126) p.x += CONVEYOR_SPAN;
      }
      updatePalmMatrices(palms.mesh, palms.data);

      for (const r of sea.data) {
        r.x -= dx;
        if (r.x < -126) r.x += CONVEYOR_SPAN;
      }
      updateRockMatrices(sea.mesh, sea.data);

      for (const b of boats) {
        b.position.x -= dx * 0.65;
        if (b.position.x < -250) b.position.x += 500;
        b.position.y = -0.1 + Math.sin(performance.now() * 0.0009 + b.position.x * 0.05) * 0.06;
      }
    },
  };
}
