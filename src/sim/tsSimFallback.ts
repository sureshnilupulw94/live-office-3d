export const AGENT_COUNT = 141;
export const AGENT_STRIDE = 8;
export const AGENT_BUFFER_LENGTH = AGENT_COUNT * AGENT_STRIDE;

export const OFFICE_WIDTH = 1600;
export const OFFICE_DEPTH = 1160;
export const NAV_CELL_SIZE = 16;
export const GRID_WIDTH = Math.ceil(OFFICE_WIDTH / NAV_CELL_SIZE);
export const GRID_HEIGHT = Math.ceil(OFFICE_DEPTH / NAV_CELL_SIZE);

export const AgentStatus = { walking: 0, seated: 1, standing: 2 } as const;
export const DayPhase = { work: 0, lunch: 1, goldenHour: 2, evening: 3 } as const;

type Point = { x: number; z: number };
type Wall = { x1: number; z1: number; x2: number; z2: number };

const WALLS: Wall[] = [
  // Meeting room enclosure, with a doorway in its south wall.
  { x1: 64, z1: 64, x2: 400, z2: 64 },
  { x1: 64, z1: 64, x2: 64, z2: 280 },
  { x1: 400, z1: 64, x2: 400, z2: 280 },
  { x1: 64, z1: 280, x2: 188, z2: 280 },
  { x1: 252, z1: 280, x2: 400, z2: 280 },
  // Department partitions and door openings.
  { x1: 520, z1: 100, x2: 520, z2: 450 },
  { x1: 520, z1: 510, x2: 520, z2: 570 },
  { x1: 520, z1: 630, x2: 520, z2: 760 },
  { x1: 520, z1: 820, x2: 520, z2: 1060 },
  { x1: 540, z1: 580, x2: 930, z2: 580 },
  { x1: 1000, z1: 580, x2: 1240, z2: 580 },
  { x1: 1310, z1: 580, x2: 1490, z2: 580 },
  // Smaller office and meeting-room partitions on the east side.
  { x1: 1080, z1: 100, x2: 1080, z2: 340 },
  { x1: 1080, z1: 400, x2: 1080, z2: 580 },
  { x1: 1080, z1: 300, x2: 1220, z2: 300 },
  { x1: 1280, z1: 300, x2: 1480, z2: 300 },
];

const ROOM_CENTERS: Point[] = [
  { x: 250, z: 180 },   // meeting room
  { x: 780, z: 760 },   // west department
  { x: 1200, z: 190 },  // east meeting room
  { x: 1330, z: 760 },  // lounge
  { x: 820, z: 1010 },  // cafeteria
];

const WORK_ZONES: Point[] = [
  { x: 230, z: 450 }, { x: 360, z: 760 }, { x: 720, z: 280 },
  { x: 850, z: 450 }, { x: 740, z: 920 }, { x: 1030, z: 180 },
  { x: 1370, z: 450 }, { x: 1300, z: 930 },
];

class MinHeap {
  private nodes: Array<{ id: number; score: number }> = [];

  push(id: number, score: number): void {
    const nodes = this.nodes;
    nodes.push({ id, score });
    let i = nodes.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (nodes[parent].score <= score) break;
      nodes[i] = nodes[parent];
      i = parent;
    }
    nodes[i] = { id, score };
  }

  pop(): { id: number; score: number } | undefined {
    const nodes = this.nodes;
    if (nodes.length === 0) return undefined;
    const first = nodes[0];
    const last = nodes.pop()!;
    if (nodes.length) {
      let i = 0;
      while (true) {
        const left = i * 2 + 1;
        if (left >= nodes.length) break;
        const right = left + 1;
        const child = right < nodes.length && nodes[right].score < nodes[left].score ? right : left;
        if (nodes[child].score >= last.score) break;
        nodes[i] = nodes[child];
        i = child;
      }
      nodes[i] = last;
    }
    return first;
  }
}

type SimAgent = {
  x: number;
  z: number;
  yaw: number;
  status: number;
  phase: number;
  talking: number;
  speed: number;
  seatYaw: number;
  route: number[];
  routeIndex: number;
  target: Point;
  dwell: number;
  room: number;
};

export class OfficeSimulation {
  readonly agents = new Float32Array(AGENT_BUFFER_LENGTH);
  readonly roomOccupancy = new Uint8Array(ROOM_CENTERS.length);
  timeMinutes = 8 * 60 + 30;

  private readonly walkable = new Uint8Array(GRID_WIDTH * GRID_HEIGHT);
  private readonly state: SimAgent[] = [];
  private randomState = 0x51f15e;
  private activityMode = "auto";

  constructor() {
    this.buildNavGrid();
    for (let i = 0; i < AGENT_COUNT; i++) {
      const home = this.nearestWalkable(WORK_ZONES[i % WORK_ZONES.length]);
      const agent: SimAgent = {
        ...home,
        yaw: this.random() * Math.PI * 2,
        status: AgentStatus.seated,
        phase: DayPhase.work,
        talking: 0,
        speed: 36 + this.random() * 18,
        seatYaw: this.random() * Math.PI * 2,
        route: [],
        routeIndex: 0,
        target: home,
        dwell: this.random() * 20,
        room: -1,
      };
      this.state.push(agent);
      this.writeAgent(i, agent);
    }
    this.refreshOccupancy();
  }

  step(deltaSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    const dt = Math.min(deltaSeconds, 0.25);
    this.timeMinutes = 510 + ((this.timeMinutes - 510 + dt * 60) % 660);
    const phase = this.phaseForTime();

    for (let i = 0; i < AGENT_COUNT; i++) {
      const agent = this.state[i];
      agent.phase = phase;
      if (agent.dwell > 0) {
        agent.dwell -= dt;
        if (agent.dwell <= 0) this.chooseDestination(agent, phase);
      }
      if (agent.routeIndex < agent.route.length) {
        this.moveAgent(i, agent, dt);
      } else if (agent.dwell <= 0) {
        agent.status = AgentStatus.seated;
        agent.talking = phase === DayPhase.lunch && this.random() < 0.03 ? 1 : 0;
        agent.dwell = 12 + this.random() * 35;
      }
      this.writeAgent(i, agent);
    }
    this.refreshOccupancy();
  }

  getAgentRoute(id: number): Point[] {
    if (!Number.isInteger(id) || id < 0 || id >= AGENT_COUNT) return [];
    const agent = this.state[id];
    const result: Point[] = [];
    for (let i = agent.routeIndex; i < agent.route.length; i++) {
      result.push(this.pointForCell(agent.route[i]));
    }
    return result;
  }

  setActivityMode(mode: string): void {
    this.activityMode = mode.trim().toLowerCase() || "auto";
    const phase = this.phaseForTime();
    for (const agent of this.state) {
      if (agent.routeIndex >= agent.route.length) this.chooseDestination(agent, phase);
    }
  }

  private buildNavGrid(): void {
    this.walkable.fill(1);
    for (let y = 0; y < GRID_HEIGHT; y++) {
      for (let x = 0; x < GRID_WIDTH; x++) {
        const px = x * NAV_CELL_SIZE + NAV_CELL_SIZE / 2;
        const pz = y * NAV_CELL_SIZE + NAV_CELL_SIZE / 2;
        for (const wall of WALLS) {
          const near = wall.x1 === wall.x2
            ? Math.abs(px - wall.x1) <= NAV_CELL_SIZE / 2 && pz >= Math.min(wall.z1, wall.z2) && pz <= Math.max(wall.z1, wall.z2)
            : Math.abs(pz - wall.z1) <= NAV_CELL_SIZE / 2 && px >= Math.min(wall.x1, wall.x2) && px <= Math.max(wall.x1, wall.x2);
          if (near) {
            this.walkable[y * GRID_WIDTH + x] = 0;
            break;
          }
        }
      }
    }
  }

  private phaseForTime(): number {
    if (this.activityMode === "lunch") return DayPhase.lunch;
    if (this.activityMode === "social") return DayPhase.goldenHour;
    if (this.activityMode === "work") return DayPhase.work;
    if (this.timeMinutes >= 18 * 60) return DayPhase.evening;
    if (this.timeMinutes >= 17 * 60) return DayPhase.goldenHour;
    if (this.timeMinutes >= 12 * 60 && this.timeMinutes < 13 * 60) return DayPhase.lunch;
    return DayPhase.work;
  }

  private chooseDestination(agent: SimAgent, phase: number): void {
    const shouldVisitRoom = phase === DayPhase.lunch || phase === DayPhase.goldenHour || phase === DayPhase.evening ||
      (this.activityMode === "social" && this.random() < 0.6);
    let target: Point;
    let room = -1;
    if (shouldVisitRoom) {
      room = phase === DayPhase.lunch ? 4 : phase === DayPhase.goldenHour ? 3 : (this.random() < 0.55 ? 3 : 0);
      target = ROOM_CENTERS[room];
    } else {
      target = WORK_ZONES[Math.floor(this.random() * WORK_ZONES.length)];
    }
    agent.target = this.nearestWalkable(target);
    agent.room = room;
    const start = this.cellForPoint(agent);
    const end = this.cellForPoint(agent.target);
    agent.route = this.findPath(start, end);
    agent.routeIndex = agent.route.length > 1 ? 1 : 0;
    if (agent.route.length <= 1) {
      agent.status = AgentStatus.seated;
      agent.dwell = 16 + this.random() * 34;
    } else {
      agent.status = AgentStatus.walking;
      agent.dwell = 0;
    }
  }

  private moveAgent(index: number, agent: SimAgent, dt: number): void {
    const cell = this.pointForCell(agent.route[agent.routeIndex]);
    let dx = cell.x - agent.x;
    let dz = cell.z - agent.z;
    let length = Math.hypot(dx, dz);
    if (length < 4) {
      agent.routeIndex++;
      if (agent.routeIndex >= agent.route.length) {
        agent.status = AgentStatus.standing;
        agent.dwell = 3 + this.random() * 10;
        return;
      }
      return;
    }
    dx /= length;
    dz /= length;

    let separationX = 0;
    let separationZ = 0;
    for (let otherIndex = 0; otherIndex < AGENT_COUNT; otherIndex++) {
      if (otherIndex === index) continue;
      const other = this.state[otherIndex];
      const sx = agent.x - other.x;
      const sz = agent.z - other.z;
      const distanceSq = sx * sx + sz * sz;
      if (distanceSq > 0 && distanceSq < 32 * 32) {
        const strength = (32 - Math.sqrt(distanceSq)) / 32;
        separationX += sx * strength;
        separationZ += sz * strength;
      }
    }
    dx += separationX * 0.025;
    dz += separationZ * 0.025;
    length = Math.hypot(dx, dz) || 1;
    dx /= length;
    dz /= length;
    const step = Math.min(agent.speed * dt, Math.hypot(cell.x - agent.x, cell.z - agent.z));
    const nx = agent.x + dx * step;
    const nz = agent.z + dz * step;
    if (this.isWalkable(this.cellForPoint({ x: nx, z: nz }))) {
      agent.x = nx;
      agent.z = nz;
    }
    agent.yaw = Math.atan2(dx, dz);
    agent.status = AgentStatus.walking;
  }

  private findPath(startPoint: number, goalPoint: number): number[] {
    const start = this.nearestWalkableCell(startPoint);
    const goal = this.nearestWalkableCell(goalPoint);
    if (start < 0 || goal < 0) return [];
    if (start === goal) return [start];

    const count = this.walkable.length;
    const costs = new Float32Array(count);
    costs.fill(Infinity);
    const previous = new Int32Array(count);
    previous.fill(-1);
    const closed = new Uint8Array(count);
    const open = new MinHeap();
    costs[start] = 0;
    open.push(start, this.heuristic(start, goal));

    while (true) {
      const entry = open.pop();
      if (!entry) return [];
      const current = entry.id;
      if (closed[current]) continue;
      if (current === goal) break;
      closed[current] = 1;
      const x = current % GRID_WIDTH;
      const neighbors = [current - GRID_WIDTH, current + GRID_WIDTH, x > 0 ? current - 1 : -1, x + 1 < GRID_WIDTH ? current + 1 : -1];
      for (const next of neighbors) {
        if (next < 0 || next >= count || !this.walkable[next] || closed[next]) continue;
        const cost = costs[current] + 1;
        if (cost < costs[next]) {
          costs[next] = cost;
          previous[next] = current;
          open.push(next, cost + this.heuristic(next, goal));
        }
      }
    }

    const path = [goal];
    for (let current = goal; current !== start;) {
      current = previous[current];
      if (current < 0) return [];
      path.push(current);
    }
    path.reverse();
    return path;
  }

  private heuristic(a: number, b: number): number {
    return Math.abs(a % GRID_WIDTH - b % GRID_WIDTH) + Math.abs(Math.floor(a / GRID_WIDTH) - Math.floor(b / GRID_WIDTH));
  }

  private nearestWalkable(point: Point): Point {
    const cell = this.nearestWalkableCell(this.cellForPoint(point));
    return cell < 0 ? { x: NAV_CELL_SIZE / 2, z: NAV_CELL_SIZE / 2 } : this.pointForCell(cell);
  }

  private nearestWalkableCell(cell: number): number {
    const x0 = Math.max(0, Math.min(GRID_WIDTH - 1, cell % GRID_WIDTH));
    const y0 = Math.max(0, Math.min(GRID_HEIGHT - 1, Math.floor(cell / GRID_WIDTH)));
    let best = -1;
    let bestDistance = Infinity;
    for (let radius = 0; radius < Math.max(GRID_WIDTH, GRID_HEIGHT); radius++) {
      for (let y = Math.max(0, y0 - radius); y <= Math.min(GRID_HEIGHT - 1, y0 + radius); y++) {
        for (let x = Math.max(0, x0 - radius); x <= Math.min(GRID_WIDTH - 1, x0 + radius); x++) {
          const candidate = y * GRID_WIDTH + x;
          if (this.walkable[candidate]) {
            const distance = Math.abs(x - x0) + Math.abs(y - y0);
            if (distance < bestDistance) {
              best = candidate;
              bestDistance = distance;
            }
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  private cellForPoint(point: Point): number {
    const x = Math.max(0, Math.min(GRID_WIDTH - 1, Math.floor(point.x / NAV_CELL_SIZE)));
    const y = Math.max(0, Math.min(GRID_HEIGHT - 1, Math.floor(point.z / NAV_CELL_SIZE)));
    return y * GRID_WIDTH + x;
  }

  private pointForCell(cell: number): Point {
    return {
      x: (cell % GRID_WIDTH) * NAV_CELL_SIZE + NAV_CELL_SIZE / 2,
      z: Math.floor(cell / GRID_WIDTH) * NAV_CELL_SIZE + NAV_CELL_SIZE / 2,
    };
  }

  private isWalkable(cell: number): boolean {
    return cell >= 0 && cell < this.walkable.length && this.walkable[cell] === 1;
  }

  private writeAgent(index: number, agent: SimAgent): void {
    const offset = index * AGENT_STRIDE;
    this.agents[offset] = agent.x;
    this.agents[offset + 1] = agent.z;
    this.agents[offset + 2] = agent.yaw;
    this.agents[offset + 3] = agent.status;
    this.agents[offset + 4] = agent.phase;
    this.agents[offset + 5] = agent.talking;
    this.agents[offset + 6] = agent.speed;
    this.agents[offset + 7] = agent.seatYaw;
  }

  private refreshOccupancy(): void {
    this.roomOccupancy.fill(0);
    for (const agent of this.state) {
      if (agent.room >= 0 && agent.status !== AgentStatus.walking && this.roomOccupancy[agent.room] < 255) {
        this.roomOccupancy[agent.room]++;
      }
    }
  }

  private random(): number {
    let value = this.randomState;
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    this.randomState = value >>> 0;
    return this.randomState / 0x100000000;
  }
}
