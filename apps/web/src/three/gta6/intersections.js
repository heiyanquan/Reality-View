import * as THREE from 'three';
import { LANE, ROAD_A, ROAD_B } from './driving.js';

const EAST_WEST_EDGE = 13.5;
const NORTH_SOUTH_EDGE = 17;
const SIGNAL_COLORS = { red: 0xff302d, amber: 0xffc133, green: 0x49ff87, arrow: 0x49ff87 };

function putBox(parent, geometry, material, x, y, z, width, height, depth) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, depth);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function streetSign(name) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#174e4b';
  ctx.fillRect(0, 0, 512, 112);
  ctx.strokeStyle = '#e4f3df';
  ctx.lineWidth = 4;
  ctx.strokeRect(7, 7, 498, 98);
  ctx.font = 'bold 52px sans-serif';
  ctx.fillStyle = '#f7fbeb';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 256, 59);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map });
}

export function buildJunction(parent, { road, walk, white, curb, boxes }) {
  const junction = new THREE.Group();
  parent.add(junction);
  const ground = (material, width, depth, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    junction.add(mesh);
  };
  const eastArm = EAST_WEST_EDGE - ROAD_B.halfWidth;
  const northArm = NORTH_SOUTH_EDGE - ROAD_A.halfWidth;
  ground(road, EAST_WEST_EDGE * 2, ROAD_A.halfWidth * 2, 0, 0, 0);
  for (const side of [-1, 1]) {
    ground(road, ROAD_B.halfWidth * 2, northArm, 0, 0, side * (ROAD_A.halfWidth + northArm / 2));
    for (const otherSide of [-1, 1]) {
      putBox(junction, boxes, walk, side * (ROAD_B.halfWidth + eastArm / 2), 0.06,
        otherSide * (ROAD_A.halfWidth + northArm / 2), eastArm, 0.12, northArm);
      putBox(junction, boxes, curb, side * (ROAD_B.halfWidth + 0.13), 0.06,
        otherSide * (ROAD_A.halfWidth + northArm / 2), 0.26, 0.12, northArm);
      putBox(junction, boxes, curb, side * (ROAD_B.halfWidth + eastArm / 2), 0.06,
        otherSide * (ROAD_A.halfWidth + 0.13), eastArm, 0.12, 0.26);
    }
    for (let offset = -6.7; offset <= 6.7; offset += 1.05) {
      putBox(junction, boxes, white, side * 9.8, 0.013, offset, 2.45, 0.013, 0.55);
    }
    for (let offset = -3.5; offset <= 3.5; offset += 1.05) {
      putBox(junction, boxes, white, offset, 0.013, side * 13.2, 0.55, 0.013, 2.45);
    }
    putBox(junction, boxes, white, side * ROAD_A.stopLine, 0.014, -side * LANE, 0.36, 0.014, LANE * 2);
    putBox(junction, boxes, white, side * LANE / 2, 0.014, side * ROAD_B.stopLine, LANE, 0.014, 0.36);
  }

  const steel = new THREE.MeshStandardMaterial({ color: 0x303f49, metalness: 0.6, roughness: 0.53 });
  const body = new THREE.MeshStandardMaterial({ color: 0x19242c, roughness: 0.67 });
  const lensGeo = new THREE.CircleGeometry(0.125, 16);
  const signGeo = new THREE.PlaneGeometry(2.75, 0.6);
  const signMaterials = [streetSign(ROAD_A.name), streetSign(ROAD_B.name)];
  const faces = [];

  function approach(x, z, yaw, direction, lanes, sign) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = yaw;
    junction.add(group);
    const mastSide = direction === 'eastWest' ? 9 : 5.45;
    putBox(group, boxes, steel, 0, 3.08, mastSide, 0.22, 6.16, 0.22);
    putBox(group, boxes, steel, 0, 5.87, mastSide / 2, 0.14, 0.14, mastSide);
    const street = new THREE.Mesh(signGeo, signMaterials[sign]);
    street.position.set(-0.15, 6.28, mastSide - 1.75);
    street.rotation.y = -Math.PI / 2;
    group.add(street);

    for (const [offset, channel] of lanes) {
      putBox(group, boxes, body, -0.02, 5.35, offset, 0.39, 1.15, 0.48);
      const lenses = ['red', 'amber', 'green'].map((state, index) => {
        const lens = new THREE.Mesh(lensGeo, new THREE.MeshStandardMaterial({
          color: 0x202733, roughness: 0.46, emissive: SIGNAL_COLORS[state], emissiveIntensity: 0,
        }));
        lens.position.set(-0.225, 5.7 - index * 0.35, offset);
        lens.rotation.y = -Math.PI / 2;
        group.add(lens);
        return { state, lens };
      });
      if (channel === 'left') {
        const arrow = new THREE.Shape();
        arrow.moveTo(-0.14, 0);
        arrow.lineTo(-0.018, 0.105);
        arrow.lineTo(-0.018, 0.043);
        arrow.lineTo(0.134, 0.043);
        arrow.lineTo(0.134, -0.043);
        arrow.lineTo(-0.018, -0.043);
        arrow.lineTo(-0.018, -0.105);
        arrow.closePath();
        const arrowLens = new THREE.Mesh(new THREE.ShapeGeometry(arrow), lenses[2].lens.material);
        arrowLens.position.copy(lenses[2].lens.position);
        arrowLens.rotation.copy(lenses[2].lens.rotation);
        group.add(arrowLens);
        faces.push({ channel, lenses, arrowLens });
      } else {
        faces.push({ channel, lenses });
      }
    }
  }

  approach(10.1, 0, 0, 'eastWest', [[LANE / 2, 'left'], [LANE * 1.5, 'eastWest']], 1);
  approach(-10.1, 0, Math.PI, 'eastWest', [[LANE / 2, 'eastWest'], [LANE * 1.5, 'eastWest']], 1);
  approach(0, -12.25, Math.PI / 2, 'northSouth', [[LANE / 2, 'northSouth']], 0);
  approach(0, 12.25, -Math.PI / 2, 'northSouth', [[LANE / 2, 'northSouth']], 0);

  return {
    eastWestEdge: EAST_WEST_EDGE,
    northSouthEdge: NORTH_SOUTH_EDGE,
    setSignals(signals) {
      for (const { channel, lenses, arrowLens } of faces) {
        const arrowActive = channel === 'left' && signals.left === 'arrow';
        const phase = channel === 'left' ? (arrowActive ? 'green' : signals.eastWest) : signals[channel];
        if (arrowLens) {
          arrowLens.visible = arrowActive;
          lenses[2].lens.visible = !arrowActive;
        }
        for (const { state, lens } of lenses) {
          lens.material.emissiveIntensity = phase === state ? 3.6 : 0;
        }
      }
    },
  };
}
