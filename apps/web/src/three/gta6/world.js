import * as THREE from 'three';
import { makeAsphaltTexture, makeWaterTexture, makeConcreteTexture } from '../textures.js';
import { makePalmGeometry } from '../world.js';
import { LANE, ROAD_A, ROAD_B } from './driving.js';
import { buildJunction } from './intersections.js';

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
  return sun;
}

const TILE = 120;
const DRAW_RADIUS = 360;
const WALK = 3.1;
const HOTEL_COLORS = [0xf1bcae, 0xf1cfab, 0xe6d8c7, 0xc2d9ce, 0xcbc4e8];
const CITY_COLORS = [0x8db9c3, 0xa6adcd, 0xb1c8bb, 0xe3c2b3, 0x90a9c3];
const NEONS = [0xff619e, 0xffb771, 0x79ecf7, 0xe38bff, 0xaaeeca];

function surface(parent, material, width, depth, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function instances(parent, geometry, material, data, castShadow = false) {
  if (!data.length) return;
  const mesh = new THREE.InstancedMesh(geometry, material, data.length);
  const transform = new THREE.Object3D();
  const color = new THREE.Color();
  for (const [index, item] of data.entries()) {
    transform.position.set(item.x, item.y, item.z);
    transform.rotation.y = item.yaw ?? 0;
    transform.scale.set(item.width ?? 1, item.height ?? 1, item.depth ?? 1);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    if (item.color !== undefined) mesh.setColorAt(index, color.setHex(item.color));
  }
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function streetTile(root, axis, length, resources, { coastal = false, seed, startSetback = 0, endSetback = 0 }) {
  const group = new THREE.Group();
  if (axis === 'z') group.rotation.y = Math.PI / 2;
  root.add(group);
  const half = axis === 'x' ? ROAD_A.halfWidth : ROAD_B.halfWidth;
  const { road, walk, curb, white, yellow, boxes, poles, lamp, palms, palm, facade, trim, neon } = resources;
  const sideWalks = [], markings = [], center = [], lampPoles = [], lampHeads = [];
  const trees = [], buildings = [], details = [], lights = [];
  surface(group, road, length, half * 2, length / 2, 0, 0);

  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const at = (list, x, y, z, width, height, depth, color) => list.push({ x, y, z, width, height, depth, color });
  for (const side of [-1, 1]) {
    surface(group, walk, length, WALK, length / 2, 0.12, side * (half + WALK / 2));
    at(sideWalks, length / 2, 0.06, side * (half + 0.13), length, 0.12, 0.26);
    at(markings, length / 2, 0.014, side * (half - 0.29), length, 0.018, 0.12);
    at(center, length / 2, 0.016, side * 0.16, length, 0.018, 0.11);
    if (axis === 'x') {
      for (let along = 4; along < length - 2; along += 8) {
        at(markings, along, 0.015, side * LANE, 3.2, 0.016, 0.12);
      }
    }

    for (let along = 8; along < length - 3; along += 25) {
      at(lampPoles, along, 2.8, side * (half + 0.9), 1, 1, 1);
      at(lampHeads, along, 5.57, side * (half + 0.18), 0.24, 0.12, 1.8);
    }
    for (let along = 14; along < length - 5; along += coastal ? 15 : 24) {
      const scale = 0.78 + random() * 0.28;
      trees.push({ x: along + random() * 3, y: 0.12, z: side * (half + WALK + 1.3),
        width: scale, height: scale, depth: scale, yaw: random() * Math.PI * 2 });
    }
    if (coastal && side === 1) continue;

    const palette = coastal ? HOTEL_COLORS : CITY_COLORS;
    for (let along = 12 + startSetback, index = 0; along < length - 10 - endSetback; ++index) {
      const width = 12 + random() * 7;
      const depth = 11 + random() * 7;
      const height = (coastal ? 7 : 12) + random() * (coastal ? 8 : 20);
      const color = palette[index % palette.length];
      const face = half + WALK + 4;
      const z = side * (face + depth / 2);
      at(buildings, along, height / 2, z, width, height, depth, color);
      at(buildings, along, height + 1.12, z, width * 0.65, 2.25, depth * 0.78, color);
      at(details, along, 0.5, z, width + 0.3, 1, depth + 0.3, 0x687780);
      at(details, along, height, z, width + 0.55, 0.48, depth + 0.4, 0xf7e3d0);
      at(details, along, 3.15, side * (face - 0.65), width * 0.86, 0.28, 1.8, color);
      at(lights, along, 3.18, side * (face - 1.56), width * 0.86, 0.08, 0.08, NEONS[index % NEONS.length]);
      if (index % 2 === 0) {
        at(lights, along - width * 0.27, height * 0.53, side * (face - 0.32), 0.36, height * 0.56, 0.57, NEONS[index % NEONS.length]);
        const towerHeight = height + 9 + random() * 13;
        at(buildings, along + 2, towerHeight / 2, side * (face + depth + 19), width * 1.12, towerHeight, 19, palette[(index + 1) % palette.length]);
      }
      along += width + 8;
    }
  }
  instances(group, boxes, curb, sideWalks);
  instances(group, boxes, white, markings);
  instances(group, boxes, yellow, center);
  instances(group, poles, trim, lampPoles);
  instances(group, boxes, lamp, lampHeads);
  instances(group, palms, palm, trees, true);
  instances(group, boxes, facade, buildings, true);
  instances(group, boxes, trim, details);
  instances(group, boxes, neon, lights);
  return group;
}

export function buildGtaWorld(scene) {
  const sky = new THREE.Group();
  scene.add(sky);
  const sunDir = buildSky(sky);
  const sun = buildLights(scene, sunDir);
  const root = new THREE.Group();
  scene.add(root);

  const asphalt = makeAsphaltTexture();
  asphalt.repeat.set(7, 1);
  const concrete = makeConcreteTexture();
  concrete.repeat.set(10, 1);
  const water = makeWaterTexture();
  const { map, emissiveMap } = makeFacadeMaps();
  const resources = {
    road: new THREE.MeshStandardMaterial({ map: asphalt, color: 0xaea3a1, roughness: 0.95 }),
    walk: new THREE.MeshStandardMaterial({ map: concrete, color: 0xe1cbb3, roughness: 0.92 }),
    curb: new THREE.MeshStandardMaterial({ color: 0xd5bda7, roughness: 0.9 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf8ece1, roughness: 0.75 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xe9bc59, roughness: 0.75 }),
    boxes: new THREE.BoxGeometry(1, 1, 1),
    poles: new THREE.CylinderGeometry(0.055, 0.09, 5.6, 7),
    palms: makePalmGeometry(7),
    palm: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.91, side: THREE.DoubleSide }),
    facade: new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffa865, emissiveIntensity: 0.48, roughness: 0.79 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }),
    neon: new THREE.MeshBasicMaterial({ toneMapped: false }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xffd29f }),
  };

  const land = new THREE.MeshStandardMaterial({ color: 0xc3aa99, roughness: 1 });
  const sand = new THREE.MeshStandardMaterial({ color: 0xecc598, roughness: 0.98 });
  const sea = new THREE.MeshStandardMaterial({ map: water, color: 0xe0b2c6, metalness: 0.3, roughness: 0.32 });
  const ground = new THREE.Group();
  surface(ground, land, 1100, 1120, 0, -0.05, 0);
  root.add(ground);
  surface(root, sand, 520, 28, -274, -0.018, 24);
  surface(root, sea, 520, 350, -274, -0.025, 213);

  const junction = buildJunction(root, resources);
  const streetAStart = junction.eastWestEdge;
  const streetBStart = junction.northSouthEdge;
  for (const side of [-1, 1]) {
    for (let index = 0; index < 4; ++index) {
      const tile = streetTile(root, 'x', TILE, resources, { coastal: side === -1, seed: 8429 + side * 3809 + index * 6121 });
      tile.position.x = side === -1 ? -streetAStart - (index + 1) * TILE : streetAStart + index * TILE;
    }
  }
  for (let index = 0; index < 4; ++index) {
    const tile = streetTile(root, 'z', TILE, resources, { seed: 37217 + index * 6121, endSetback: index === 0 ? 45 : 0 });
    tile.position.z = streetBStart + (index + 1) * TILE;
  }
  const northTiles = Array.from({ length: 7 }, (_, index) => {
    const tile = streetTile(root, 'z', TILE, resources, { seed: 45751 + index * 6121, startSetback: index === 0 ? 45 : 0 });
    tile.position.z = -streetBStart - index * TILE;
    return tile;
  });

  const verticalAxis = new THREE.Vector3(0, 1, 0);
  return {
    root,
    update(ego, signals, time) {
      const cos = Math.cos(ego.yaw), sin = Math.sin(ego.yaw);
      root.rotation.y = -ego.yaw;
      root.position.set(-ego.x * cos + ego.z * sin, 0, 2 - ego.x * sin - ego.z * cos);
      sky.rotation.y = -ego.yaw;
      sun.position.copy(sunDir).applyAxisAngle(verticalAxis, -ego.yaw).multiplyScalar(90);
      ground.position.z = Math.min(0, ego.z + 100);
      water.offset.x = (time * 0.007) % 1;
      for (const [index, tile] of northTiles.entries()) {
        const origin = -streetBStart - index * TILE;
        const span = TILE * northTiles.length;
        tile.position.z = origin - Math.max(0, Math.ceil((origin - ego.z - DRAW_RADIUS) / span)) * span;
      }
      junction.setSignals(signals);
    },
  };
}
