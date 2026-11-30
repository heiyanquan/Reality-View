export const LANE = 3.6;
export const ROAD_A = { name: 'Ocean Drive', halfWidth: 7.65, stopLine: 12.2 };
export const ROAD_B = { name: 'Palm Avenue', halfWidth: 4.1, stopLine: 15.8 };
const START = -92;
const STOP = -ROAD_A.stopLine - 3.1;
const LANE_CENTER = LANE / 2;
const RADIUS = 12.5;
const ARC_START = LANE_CENTER - RADIUS;
const ENTRY_LENGTH = ARC_START - STOP;
const TURN_LENGTH = ENTRY_LENGTH + Math.PI * RADIUS / 2;
const APPROACH_SPEED = 12;
const BRAKE = 2.8;
const BRAKE_TIME = APPROACH_SPEED / BRAKE;
const BRAKE_START = (STOP - START) / APPROACH_SPEED - BRAKE_TIME / 2;
export const WAIT_START = BRAKE_START + BRAKE_TIME;
export const WAIT_SECONDS = 3;
export const TURN_START = WAIT_START + WAIT_SECONDS;
const TURN_SPEED = 6.3;
const TURN_ACCEL = 2.7;
export const TURN_END = TURN_START + TURN_LENGTH / TURN_SPEED + TURN_SPEED / (2 * TURN_ACCEL);

function accelerate(time, from, to, rate) {
  const ramp = Math.min(time, (to - from) / rate);
  return {
    speed: from + rate * ramp,
    distance: from * ramp + 0.5 * rate * ramp ** 2 + to * (time - ramp),
  };
}

export function driveAt(time) {
  if (time < WAIT_START) {
    const brakeTime = Math.max(0, time - BRAKE_START);
    return {
      phase: 'approach', x: START + APPROACH_SPEED * time - 0.5 * BRAKE * brakeTime ** 2,
      z: LANE_CENTER, yaw: 0, speed: APPROACH_SPEED - BRAKE * brakeTime, wait: 0,
    };
  }
  if (time < TURN_START) {
    return { phase: 'waiting', x: STOP, z: LANE_CENTER, yaw: 0, speed: 0, wait: TURN_START - time };
  }
  if (time < TURN_END) {
    const { speed, distance } = accelerate(time - TURN_START, 0, TURN_SPEED, TURN_ACCEL);
    const yaw = Math.max(0, (distance - ENTRY_LENGTH) / RADIUS);
    const x = yaw === 0 ? STOP + distance : ARC_START + RADIUS * Math.sin(yaw);
    const z = LANE_CENTER - RADIUS * (1 - Math.cos(yaw));
    return { phase: 'turning', x, z, yaw, speed, wait: 0 };
  }
  const { speed, distance } = accelerate(time - TURN_END, TURN_SPEED, 14, 1.8);
  return { phase: 'cruise', x: LANE_CENTER, z: ARC_START - distance, yaw: Math.PI / 2, speed, wait: 0 };
}

export function signalsAt(time) {
  if (time < WAIT_START + 0.7) return { left: 'red', eastWest: 'red', northSouth: 'green' };
  if (time < WAIT_START + 1.4) return { left: 'red', eastWest: 'red', northSouth: 'amber' };
  if (time < TURN_START) return { left: 'red', eastWest: 'red', northSouth: 'red' };
  if (time < TURN_END) return { left: 'arrow', eastWest: 'red', northSouth: 'red' };
  if (time < TURN_END + 1.5) return { left: 'red', eastWest: 'red', northSouth: 'red' };
  const cycle = (time - TURN_END - 1.5) % 28;
  return {
    left: 'red',
    northSouth: cycle < 12 ? 'green' : cycle < 13 ? 'amber' : 'red',
    eastWest: cycle < 17 || cycle >= 25 ? 'red' : cycle < 24 ? 'green' : 'amber',
  };
}

const LANES = [
  { axis: 'x', dir: 1, offset: LANE_CENTER, positions: [-122, -200, 25, 105, 215], speed: 12.7 },
  { axis: 'x', dir: 1, offset: LANE * 1.5, positions: [-52, -100, -162, 42, 155], speed: 12.2 },
  { axis: 'x', dir: -1, offset: -LANE_CENTER, positions: [-37, -86, -154, 55, 143], speed: 13.1 },
  { axis: 'x', dir: -1, offset: -LANE * 1.5, positions: [-67, -117, -213, 90], speed: 12.5 },
  { axis: 'z', dir: -1, offset: LANE_CENTER, positions: [-111, -161, -255, -46, 23, 108, 211, 302], speed: 15 },
  { axis: 'z', dir: 1, offset: -LANE_CENTER, positions: [-206, -153, -114, -39, 42, 130, 260], speed: 12.4 },
];
const TRAFFIC_RADIUS = 360;
const colors = [0xcddfed, 0xffd4b8, 0x55616d, 0xa3caba, 0xd76169, 0xeedbbc, 0x7a79a4, 0xf1ece7];
const types = ['sedan', 'coupe', 'suv', 'pickup', 'sedan'];

export function createCityTraffic() {
  let id = 0;
  return LANES.map(({ positions, ...lane }) => ({
    ...lane,
    cars: positions.map((progress) => {
      const index = id++;
      return { index, progress, speed: lane.speed, type: types[index % types.length], color: colors[index % colors.length] };
    }),
  }));
}

export function advanceCityTraffic(lanes, dt, ego, signals) {
  for (const lane of lanes) {
    const { axis, dir, offset, speed, cars } = lane;
    const focus = ego[axis] * dir;
    for (const car of cars) {
      if (car.progress < focus - TRAFFIC_RADIUS) car.progress += TRAFFIC_RADIUS * 2;
      if (car.progress >= focus + TRAFFIC_RADIUS) car.progress -= TRAFFIC_RADIUS * 2;
    }
    cars.sort((first, second) => second.progress - first.progress);
    const signal = axis === 'x' ? signals.eastWest : signals.northSouth;
    const stop = -(axis === 'x' ? ROAD_A.stopLine : ROAD_B.stopLine) - 3.1;
    const followsEgo = offset === LANE_CENTER && (axis === 'x'
      ? ego.phase === 'approach' || ego.phase === 'waiting' || (ego.phase === 'turning' && ego.yaw < 0.48)
      : ego.phase === 'cruise');

    let leader = null;
    for (const car of cars) {
      let limit = leader ? leader.progress - 8.5 : Infinity;
      if (followsEgo && focus > car.progress) limit = Math.min(limit, focus - 8.5);
      if (signal !== 'green' && car.progress <= stop) limit = Math.min(limit, stop);
      const target = Math.min(speed, Math.sqrt(2 * 3.8 * Math.max(0, limit - car.progress)));
      car.speed += Math.max(-3.8 * dt, Math.min(2.6 * dt, target - car.speed));
      const delta = Math.min(car.speed * dt, Math.max(0, limit - car.progress));
      car.progress += delta;
      car.speed = dt > 0 ? delta / dt : car.speed;
      leader = car;
    }
  }
}

export function trafficPose(lane, car) {
  const position = lane.dir * car.progress;
  if (lane.axis === 'x') return { x: position, z: lane.offset, yaw: lane.dir === 1 ? 0 : Math.PI };
  return { x: lane.offset, z: position, yaw: lane.dir === -1 ? Math.PI / 2 : -Math.PI / 2 };
}
