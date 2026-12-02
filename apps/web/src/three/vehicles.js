import * as THREE from 'three';

/* 车辆（长轴沿 X，车头朝 +X） */
const SPECS = {
  sedan:   { len: 4.60, wid: 1.88, bodyH: 0.72, cabinLen: 2.10, cabinH: 0.60, cabinX: -0.20 },
  coupe:   { len: 4.45, wid: 1.86, bodyH: 0.58, cabinLen: 1.85, cabinH: 0.52, cabinX: -0.35 },
  ev:      { len: 4.72, wid: 1.88, bodyH: 0.75, cabinLen: 2.20, cabinH: 0.35, cabinX: -0.25 },
  suv:     { len: 4.85, wid: 1.98, bodyH: 0.92, cabinLen: 2.55, cabinH: 0.70, cabinX: -0.30 },
  pickup:  { len: 5.35, wid: 2.05, bodyH: 0.82, cabinLen: 1.95, cabinH: 0.74, cabinX:  0.95 },
  van:     { len: 5.45, wid: 2.12, bodyH: 1.55, cabinLen: 1.60, cabinH: 0.85, cabinX:  1.85 },
  trailer: { len: 6.80, wid: 2.05, bodyH: 0.70, cabinLen: 1.95, cabinH: 0.74, cabinX:  2.20 },
};

// EV 轿车车身：按侧面轮廓用 ExtrudeGeometry 挤出，得到 Model 3 / SU7 式流线快背造型。
// 车身只挤到腰线，玻璃车厢单独挤出且更窄 → 两侧露出车身边缘，形成 B 柱/腰线。
function buildEvBody(g, spec, paint, glass) {
  const W = spec.wid;

  // 车身（腰线以下）：前杠 → 引擎盖 → 腰线 → 尾部 → 底边
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(2.28, 0.30);
  bodyShape.lineTo(2.36, 0.50);
  bodyShape.quadraticCurveTo(2.41, 0.66, 2.31, 0.74); // 前脸圆角
  bodyShape.lineTo(0.82, 0.90);                       // 引擎盖
  bodyShape.lineTo(0.55, 0.96);                       // 腰线前端
  bodyShape.lineTo(-1.95, 0.99);                      // 腰线延伸到尾
  bodyShape.quadraticCurveTo(-2.40, 0.93, -2.37, 0.60); // 尾部收束
  bodyShape.lineTo(-2.30, 0.30);
  bodyShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: W, steps: 1, curveSegments: 16,
    bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4,
  });
  bodyGeo.translate(0, 0, -W / 2);
  g.add(new THREE.Mesh(bodyGeo, paint));

  // 玻璃车厢（腰线以上）：前挡风 → 顶棚 → 快背斜坡
  const glassW = W * 0.8;
  const glassShape = new THREE.Shape();
  glassShape.moveTo(0.58, 0.92);
  glassShape.quadraticCurveTo(0.48, 1.28, 0.28, 1.38);  // 前挡风
  glassShape.lineTo(-1.02, 1.44);                       // 顶棚
  glassShape.quadraticCurveTo(-1.74, 1.40, -1.98, 1.00); // C柱/掀背
  glassShape.lineTo(-2.00, 0.95);
  glassShape.closePath();
  const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
    depth: glassW, steps: 1, curveSegments: 16,
    bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3,
  });
  glassGeo.translate(0, 0, -glassW / 2);
  g.add(new THREE.Mesh(glassGeo, glass));

  // 鸭尾扰流唇（车尾上沿）
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, W * 0.8), paint);
  lip.position.set(-2.18, 1.02, 0);
  g.add(lip);

  // 侧裙（深色，贴地 aero skirt）
  const dark = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.6, metalness: 0.3 });
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(spec.len * 0.72, 0.09, 0.05), dark);
    skirt.position.set(0, 0.33, side * (W / 2 + 0.04));
    g.add(skirt);
  }
}

export function createVehicle(type, colorHex, opts = {}) {
  const spec = SPECS[type] || SPECS.sedan;
  const g = new THREE.Group();
  const wheelR = type === 'van' ? 0.40 : type === 'ev' ? 0.34 : 0.35;

  // 更真实的材质
  const paint = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.32,
    metalness: 0.55,
    clearcoat: 0.85,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.0,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0d1b26,
    roughness: 0.08,
    metalness: 0.6,
    transmission: 0.35,
    transparent: true,
    opacity: 0.9,
    envMapIntensity: 1.2,
  });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.95, metalness: 0.05 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc9d2da, roughness: 0.22, metalness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.7, metalness: 0.2 });

  const baseY = wheelR;

  if (type === 'ev') {
    // Model 3 / SU7 风格：轮廓挤出车身 + 玻璃车厢 + 鸭尾
    buildEvBody(g, spec, paint, glass);
  } else {
  // 主车身（使用更真实的材质）
  const body = new THREE.Mesh(new THREE.BoxGeometry(spec.len, spec.bodyH, spec.wid), paint);
  body.position.y = baseY + spec.bodyH / 2;
  g.add(body);

  // 车顶（驾驶舱）
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(spec.cabinLen, spec.cabinH, spec.wid * 0.9),
    type === 'van' || type === 'trailer' ? paint : glass
  );
  cabin.position.set(spec.cabinX, baseY + spec.bodyH + spec.cabinH / 2 - 0.02, 0);
  g.add(cabin);
  }

  // 皮卡：后斗（低矮货箱 + 蓝色盖板）
  if (type === 'pickup') {
    const bedLen = spec.len - spec.cabinLen - 0.55;
    const bedX = spec.cabinX - spec.cabinLen / 2 - bedLen / 2;
    const bed = new THREE.Mesh(new THREE.BoxGeometry(bedLen, 0.42, spec.wid * 0.95), paint);
    bed.position.set(bedX, baseY + spec.bodyH + 0.16, 0);
    g.add(bed);
    const coverMat = new THREE.MeshPhysicalMaterial({ color: opts.coverColor ?? 0x2b6cb0, roughness: 0.35, metalness: 0.4, clearcoat: 0.6 });
    const cover = new THREE.Mesh(new THREE.BoxGeometry(bedLen * 0.94, 0.06, spec.wid * 0.86), coverMat);
    cover.position.set(bedX, baseY + spec.bodyH + 0.4, 0);
    g.add(cover);
  }

  // 拖车：后部平板与挡板
  if (type === 'trailer') {
    const bedLen = spec.len - spec.cabinLen - 0.9;
    const bedX = spec.cabinX - spec.cabinLen / 2 - bedLen / 2;
    const bed = new THREE.Mesh(new THREE.BoxGeometry(bedLen, 0.16, spec.wid * 1.02), dark);
    bed.position.set(bedX, baseY + spec.bodyH + 0.1, 0);
    g.add(bed);
    for (const zz of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(bedLen, 0.06, 0.1), chrome);
      rail.position.set(bedX, baseY + spec.bodyH + 0.42, zz * spec.wid * 0.5);
      g.add(rail);
    }
  }

  // coupe：尾翼 + 侧裙，强化跑车感
  if (type === 'coupe') {
    const spoilerMat = paint;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, spec.wid * 0.86), spoilerMat);
    wing.position.set(-spec.len / 2 + 0.35, baseY + spec.bodyH + spec.cabinH + 0.22, 0);
    g.add(wing);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.08), dark);
      strut.position.set(-spec.len / 2 + 0.35, baseY + spec.bodyH + spec.cabinH + 0.1, side * spec.wid * 0.3);
      g.add(strut);
    }
    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(spec.len * 0.8, 0.1, 0.06), dark);
      skirt.position.set(0, baseY + 0.05, side * (spec.wid / 2 + 0.02));
      g.add(skirt);
    }
  }

  // 车轮（轴向 Z）
  const wheels = [];
  const wGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.26, 20);
  wGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelR * 0.52, wheelR * 0.52, 0.28, 14);
  hubGeo.rotateX(Math.PI / 2);
  const axleXs = type === 'trailer' ? [1.8, -1.4, -2.6] : [spec.len / 2 - 1.15, -(spec.len / 2 - 1.15)];
  for (const ax of axleXs) {
    for (const side of [-1, 1]) {
      const z = side * (spec.wid / 2 - 0.02);
      const w = new THREE.Mesh(wGeo, rubber);
      w.position.set(ax, wheelR, z);
      g.add(w);
      const hub = new THREE.Mesh(hubGeo, chrome);
      hub.position.set(0, 0, 0);
      w.add(hub);
      if (type === 'ev') {
        // EV 轮毂罩（Model 3 / SU7 的 aero cover）
        const coverGeo = new THREE.CylinderGeometry(wheelR * 0.94, wheelR * 0.94, 0.05, 24);
        coverGeo.rotateX(Math.PI / 2);
        const cover = new THREE.Mesh(coverGeo, paint);
        cover.position.set(0, 0, side * 0.15);
        w.add(cover);
      }
      wheels.push(w);
    }
  }

  // 头灯 / 尾灯
  const frontX = spec.len / 2;
  const rearX = -spec.len / 2;
  if (type === 'ev') {
    // 贯穿式 LED 灯带
    const drlMat = new THREE.MeshStandardMaterial({ color: 0xf2f5ff, emissive: 0xdfe8ff, emissiveIntensity: 2.4, roughness: 0.3 });
    const tailBarMat = new THREE.MeshStandardMaterial({ color: 0xff3030, emissive: 0xff1a1a, emissiveIntensity: 2.0, roughness: 0.3 });
    const frontBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, spec.wid * 0.8), drlMat);
    frontBar.position.set(spec.len / 2 + 0.05, 0.74, 0);
    g.add(frontBar);
    const rearBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, spec.wid * 0.82), tailBarMat);
    rearBar.position.set(-spec.len / 2 - 0.05, 1.0, 0);
    g.add(rearBar);
  } else {
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xfff0c0, emissiveIntensity: 1.4, roughness: 0.3 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2b2b, emissive: 0xff1a1a, emissiveIntensity: 1.0, roughness: 0.4 });
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.42), headMat);
    hl.position.set(frontX + 0.01, baseY + spec.bodyH * 0.72, side * spec.wid * 0.31);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.34), tailMat);
    tl.position.set(rearX - 0.01, baseY + spec.bodyH * 0.75, side * spec.wid * 0.33);
    g.add(tl);
  }
  }

  // 前保险杠 + 格栅（EV 无格栅，流线车头）
  if (type !== 'ev') {
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.22, spec.bodyH * 0.5, spec.wid * 0.98), dark);
    bumper.position.set(frontX - 0.02, baseY + spec.bodyH * 0.28, 0);
    g.add(bumper);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.05, spec.bodyH * 0.26, spec.wid * 0.6), chrome);
    grille.position.set(frontX + 0.06, baseY + spec.bodyH * 0.62, 0);
    g.add(grille);
  }

  // 后视镜
  for (const side of [-1, 1]) {
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.14), dark);
    mir.position.set(spec.cabinX + spec.cabinLen / 2 - 0.15, baseY + spec.bodyH + spec.cabinH * 0.35, side * (spec.wid / 2 + 0.09));
    g.add(mir);
  }

  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: g, wheels, wheelR };
}
