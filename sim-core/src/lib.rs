use std::cmp::Ordering;
use std::collections::BinaryHeap;
use wasm_bindgen::prelude::*;

pub const AGENT_COUNT: usize = 141;
pub const AGENT_STRIDE: usize = 8;
pub const AGENT_BUFFER_LENGTH: usize = AGENT_COUNT * AGENT_STRIDE;
pub const OFFICE_WIDTH: usize = 1600;
pub const OFFICE_DEPTH: usize = 1160;
pub const NAV_CELL_SIZE: usize = 16;
pub const GRID_WIDTH: usize = OFFICE_WIDTH.div_ceil(NAV_CELL_SIZE);
pub const GRID_HEIGHT: usize = OFFICE_DEPTH.div_ceil(NAV_CELL_SIZE);

const ROOM_CENTERS: [(f32, f32); 5] = [
    (250.0, 180.0),
    (780.0, 760.0),
    (1200.0, 190.0),
    (1330.0, 760.0),
    (820.0, 1010.0),
];
const WORK_ZONES: [(f32, f32); 8] = [
    (230.0, 450.0),
    (360.0, 760.0),
    (720.0, 280.0),
    (850.0, 450.0),
    (740.0, 920.0),
    (1030.0, 180.0),
    (1370.0, 450.0),
    (1300.0, 930.0),
];

#[derive(Clone, Copy)]
struct Wall {
    x1: f32,
    z1: f32,
    x2: f32,
    z2: f32,
}

const WALLS: [Wall; 16] = [
    Wall {
        x1: 64.0,
        z1: 64.0,
        x2: 400.0,
        z2: 64.0,
    },
    Wall {
        x1: 64.0,
        z1: 64.0,
        x2: 64.0,
        z2: 280.0,
    },
    Wall {
        x1: 400.0,
        z1: 64.0,
        x2: 400.0,
        z2: 280.0,
    },
    Wall {
        x1: 64.0,
        z1: 280.0,
        x2: 188.0,
        z2: 280.0,
    },
    Wall {
        x1: 252.0,
        z1: 280.0,
        x2: 400.0,
        z2: 280.0,
    },
    Wall {
        x1: 520.0,
        z1: 100.0,
        x2: 520.0,
        z2: 450.0,
    },
    Wall {
        x1: 520.0,
        z1: 510.0,
        x2: 520.0,
        z2: 570.0,
    },
    Wall {
        x1: 520.0,
        z1: 630.0,
        x2: 520.0,
        z2: 760.0,
    },
    Wall {
        x1: 520.0,
        z1: 820.0,
        x2: 520.0,
        z2: 1060.0,
    },
    Wall {
        x1: 540.0,
        z1: 580.0,
        x2: 930.0,
        z2: 580.0,
    },
    Wall {
        x1: 1000.0,
        z1: 580.0,
        x2: 1240.0,
        z2: 580.0,
    },
    Wall {
        x1: 1310.0,
        z1: 580.0,
        x2: 1490.0,
        z2: 580.0,
    },
    Wall {
        x1: 1080.0,
        z1: 100.0,
        x2: 1080.0,
        z2: 340.0,
    },
    Wall {
        x1: 1080.0,
        z1: 400.0,
        x2: 1080.0,
        z2: 580.0,
    },
    Wall {
        x1: 1080.0,
        z1: 300.0,
        x2: 1220.0,
        z2: 300.0,
    },
    Wall {
        x1: 1280.0,
        z1: 300.0,
        x2: 1480.0,
        z2: 300.0,
    },
];

#[derive(Clone, Copy, Default)]
struct Agent {
    x: f32,
    z: f32,
    yaw: f32,
    status: u8,
    phase: u8,
    talking: u8,
    speed: f32,
    seat_yaw: f32,
    target_x: f32,
    target_z: f32,
    route_index: usize,
    dwell: f32,
    room: i32,
}

#[derive(Clone, Copy)]
struct QueueItem {
    id: usize,
    score: i32,
}

impl PartialEq for QueueItem {
    fn eq(&self, other: &Self) -> bool {
        self.id == other.id && self.score == other.score
    }
}
impl Eq for QueueItem {}
impl PartialOrd for QueueItem {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}
impl Ord for QueueItem {
    fn cmp(&self, other: &Self) -> Ordering {
        other
            .score
            .cmp(&self.score)
            .then_with(|| other.id.cmp(&self.id))
    }
}

#[wasm_bindgen]
pub struct OfficeSimulation {
    agents: Vec<f32>,
    room_occupancy: Vec<u8>,
    time_minutes: f64,
    walkable: Vec<bool>,
    state: Vec<Agent>,
    routes: Vec<Vec<usize>>,
    random_state: u32,
    activity_mode: String,
}

#[wasm_bindgen]
impl OfficeSimulation {
    #[wasm_bindgen(constructor)]
    pub fn new() -> OfficeSimulation {
        let mut simulation = OfficeSimulation {
            agents: vec![0.0; AGENT_BUFFER_LENGTH],
            room_occupancy: vec![0; ROOM_CENTERS.len()],
            time_minutes: 510.0,
            walkable: vec![true; GRID_WIDTH * GRID_HEIGHT],
            state: Vec::with_capacity(AGENT_COUNT),
            routes: vec![Vec::new(); AGENT_COUNT],
            random_state: 0x51f15e,
            activity_mode: "auto".to_string(),
        };
        simulation.build_nav_grid();
        for index in 0..AGENT_COUNT {
            let home = simulation.nearest_walkable(WORK_ZONES[index % WORK_ZONES.len()]);
            let agent = Agent {
                x: home.0,
                z: home.1,
                yaw: simulation.random() * std::f32::consts::TAU,
                status: 1,
                phase: 0,
                talking: 0,
                speed: 36.0 + simulation.random() * 18.0,
                seat_yaw: simulation.random() * std::f32::consts::TAU,
                target_x: home.0,
                target_z: home.1,
                route_index: 0,
                dwell: simulation.random() * 20.0,
                room: -1,
            };
            simulation.state.push(agent);
            simulation.write_agent(index);
        }
        simulation.refresh_occupancy();
        simulation
    }

    #[wasm_bindgen(getter)]
    pub fn agents(&self) -> Vec<f32> {
        self.agents.clone()
    }

    #[wasm_bindgen(getter, js_name = roomOccupancy)]
    pub fn room_occupancy(&self) -> Vec<u8> {
        self.room_occupancy.clone()
    }

    #[wasm_bindgen(getter, js_name = timeMinutes)]
    pub fn time_minutes(&self) -> f64 {
        self.time_minutes
    }

    #[wasm_bindgen(setter, js_name = timeMinutes)]
    pub fn set_time_minutes(&mut self, value: f64) {
        if value.is_finite() {
            self.time_minutes = value.clamp(510.0, 1170.0);
        }
    }

    #[wasm_bindgen(getter, js_name = agentCount)]
    pub fn agent_count(&self) -> u32 {
        AGENT_COUNT as u32
    }

    #[wasm_bindgen(getter, js_name = agentStride)]
    pub fn agent_stride(&self) -> u32 {
        AGENT_STRIDE as u32
    }

    #[wasm_bindgen(getter, js_name = agentBufferLength)]
    pub fn agent_buffer_length(&self) -> u32 {
        AGENT_BUFFER_LENGTH as u32
    }

    pub fn step(&mut self, delta_seconds: f32) {
        if !delta_seconds.is_finite() || delta_seconds <= 0.0 {
            return;
        }
        let dt = delta_seconds.min(0.25);
        self.time_minutes = 510.0 + (self.time_minutes - 510.0 + dt as f64 * 60.0) % 660.0;
        let phase = self.phase_for_time();
        for index in 0..AGENT_COUNT {
            self.state[index].phase = phase;
            if self.state[index].dwell > 0.0 {
                self.state[index].dwell -= dt;
                if self.state[index].dwell <= 0.0 {
                    self.choose_destination(index, phase);
                }
            }
            if self.routes[index].len() > self.state[index].route_index {
                self.move_agent(index, dt);
            } else if self.state[index].dwell <= 0.0 {
                self.state[index].status = 1;
                self.state[index].talking = if phase == 1 && self.random() < 0.03 {
                    1
                } else {
                    0
                };
                self.state[index].dwell = 12.0 + self.random() * 35.0;
            }
            self.write_agent(index);
        }
        self.refresh_occupancy();
    }

    #[wasm_bindgen(js_name = getAgentRoute)]
    pub fn get_agent_route(&self, id: usize) -> Vec<f32> {
        if id >= AGENT_COUNT {
            return Vec::new();
        }
        self.routes[id]
            .iter()
            .skip(self.state[id].route_index)
            .flat_map(|cell| {
                let point = self.point_for_cell(*cell);
                [point.0, point.1]
            })
            .collect()
    }

    #[wasm_bindgen(js_name = setActivityMode)]
    pub fn set_activity_mode(&mut self, mode: &str) {
        self.activity_mode = if mode.trim().is_empty() {
            "auto"
        } else {
            mode.trim()
        }
        .to_lowercase();
        let phase = self.phase_for_time();
        for index in 0..AGENT_COUNT {
            if self.routes[index].len() <= self.state[index].route_index {
                self.choose_destination(index, phase);
            }
        }
    }
}

impl OfficeSimulation {
    fn build_nav_grid(&mut self) {
        for y in 0..GRID_HEIGHT {
            for x in 0..GRID_WIDTH {
                let px = x as f32 * NAV_CELL_SIZE as f32 + NAV_CELL_SIZE as f32 / 2.0;
                let pz = y as f32 * NAV_CELL_SIZE as f32 + NAV_CELL_SIZE as f32 / 2.0;
                for wall in WALLS {
                    let near = if wall.x1 == wall.x2 {
                        (px - wall.x1).abs() <= NAV_CELL_SIZE as f32 / 2.0
                            && pz >= wall.z1.min(wall.z2)
                            && pz <= wall.z1.max(wall.z2)
                    } else {
                        (pz - wall.z1).abs() <= NAV_CELL_SIZE as f32 / 2.0
                            && px >= wall.x1.min(wall.x2)
                            && px <= wall.x1.max(wall.x2)
                    };
                    if near {
                        self.walkable[y * GRID_WIDTH + x] = false;
                        break;
                    }
                }
            }
        }
    }

    fn phase_for_time(&self) -> u8 {
        if self.activity_mode == "lunch" {
            return 1;
        }
        if self.activity_mode == "social" {
            return 2;
        }
        if self.activity_mode == "work" {
            return 0;
        }
        if self.time_minutes >= 1080.0 {
            3
        } else if self.time_minutes >= 1020.0 {
            2
        } else if (720.0..780.0).contains(&self.time_minutes) {
            1
        } else {
            0
        }
    }

    fn choose_destination(&mut self, index: usize, phase: u8) {
        let visit_room = phase == 1
            || phase == 2
            || phase == 3
            || (self.activity_mode == "social" && self.random() < 0.6);
        let (target, room) = if visit_room {
            let room = match phase {
                1 => 4,
                2 => 3,
                _ => {
                    if self.random() < 0.55 {
                        3
                    } else {
                        0
                    }
                }
            };
            (ROOM_CENTERS[room], room as i32)
        } else {
            (
                WORK_ZONES[(self.random() * WORK_ZONES.len() as f32) as usize],
                -1,
            )
        };
        let target = self.nearest_walkable(target);
        let start = self.cell_for_point((self.state[index].x, self.state[index].z));
        let goal = self.cell_for_point(target);
        let path = self.find_path(start, goal);
        let route_len = path.len();
        let dwell = if route_len <= 1 {
            16.0 + self.random() * 34.0
        } else {
            0.0
        };
        self.routes[index] = path;
        let agent = &mut self.state[index];
        agent.target_x = target.0;
        agent.target_z = target.1;
        agent.room = room;
        agent.route_index = if route_len > 1 { 1 } else { 0 };
        if route_len <= 1 {
            agent.status = 1;
            agent.dwell = dwell;
        } else {
            agent.status = 0;
            agent.dwell = 0.0;
        }
    }

    fn move_agent(&mut self, index: usize, dt: f32) {
        let route_index = self.state[index].route_index;
        let next_cell = self.routes[index][route_index];
        let waypoint = self.point_for_cell(next_cell);
        let agent = self.state[index];
        let mut dx = waypoint.0 - agent.x;
        let mut dz = waypoint.1 - agent.z;
        let mut length = (dx * dx + dz * dz).sqrt();
        if length < 4.0 {
            self.state[index].route_index += 1;
            if self.state[index].route_index >= self.routes[index].len() {
                self.state[index].status = 2;
                self.state[index].dwell = 3.0 + self.random() * 10.0;
            }
            return;
        }
        dx /= length;
        dz /= length;
        let mut separation_x = 0.0;
        let mut separation_z = 0.0;
        for other_index in 0..AGENT_COUNT {
            if other_index == index {
                continue;
            }
            let other = self.state[other_index];
            let sx = agent.x - other.x;
            let sz = agent.z - other.z;
            let distance_squared = sx * sx + sz * sz;
            if distance_squared > 0.0 && distance_squared < 32.0 * 32.0 {
                let strength = (32.0 - distance_squared.sqrt()) / 32.0;
                separation_x += sx * strength;
                separation_z += sz * strength;
            }
        }
        dx += separation_x * 0.025;
        dz += separation_z * 0.025;
        length = (dx * dx + dz * dz).sqrt().max(1.0e-6);
        dx /= length;
        dz /= length;
        let distance = (waypoint.0 - agent.x).hypot(waypoint.1 - agent.z);
        let movement = (agent.speed * dt).min(distance);
        let nx = agent.x + dx * movement;
        let nz = agent.z + dz * movement;
        if self.is_walkable(self.cell_for_point((nx, nz))) {
            self.state[index].x = nx;
            self.state[index].z = nz;
        }
        self.state[index].yaw = dx.atan2(dz);
        self.state[index].status = 0;
    }

    fn find_path(&self, start_point: usize, goal_point: usize) -> Vec<usize> {
        let start = self.nearest_walkable_cell(start_point);
        let goal = self.nearest_walkable_cell(goal_point);
        if start == usize::MAX || goal == usize::MAX {
            return Vec::new();
        }
        if start == goal {
            return vec![start];
        }
        let mut costs = vec![i32::MAX; self.walkable.len()];
        let mut previous = vec![usize::MAX; self.walkable.len()];
        let mut closed = vec![false; self.walkable.len()];
        let mut open = BinaryHeap::new();
        costs[start] = 0;
        open.push(QueueItem {
            id: start,
            score: self.heuristic(start, goal),
        });
        while let Some(entry) = open.pop() {
            let current = entry.id;
            if closed[current] {
                continue;
            }
            if current == goal {
                break;
            }
            closed[current] = true;
            let x = current % GRID_WIDTH;
            let y = current / GRID_WIDTH;
            let neighbors = [
                if y > 0 {
                    current - GRID_WIDTH
                } else {
                    usize::MAX
                },
                if y + 1 < GRID_HEIGHT {
                    current + GRID_WIDTH
                } else {
                    usize::MAX
                },
                if x > 0 { current - 1 } else { usize::MAX },
                if x + 1 < GRID_WIDTH {
                    current + 1
                } else {
                    usize::MAX
                },
            ];
            for next in neighbors {
                if next == usize::MAX || !self.walkable[next] || closed[next] {
                    continue;
                }
                let cost = costs[current] + 1;
                if cost < costs[next] {
                    costs[next] = cost;
                    previous[next] = current;
                    open.push(QueueItem {
                        id: next,
                        score: cost + self.heuristic(next, goal),
                    });
                }
            }
        }
        if previous[goal] == usize::MAX {
            return Vec::new();
        }
        let mut path = vec![goal];
        let mut current = goal;
        while current != start {
            current = previous[current];
            if current == usize::MAX {
                return Vec::new();
            }
            path.push(current);
        }
        path.reverse();
        path
    }

    fn heuristic(&self, a: usize, b: usize) -> i32 {
        (a % GRID_WIDTH).abs_diff(b % GRID_WIDTH) as i32
            + (a / GRID_WIDTH).abs_diff(b / GRID_WIDTH) as i32
    }

    fn nearest_walkable(&self, point: (f32, f32)) -> (f32, f32) {
        let cell = self.nearest_walkable_cell(self.cell_for_point(point));
        if cell == usize::MAX {
            (8.0, 8.0)
        } else {
            self.point_for_cell(cell)
        }
    }

    fn nearest_walkable_cell(&self, cell: usize) -> usize {
        let x0 = (cell % GRID_WIDTH).min(GRID_WIDTH - 1);
        let y0 = (cell / GRID_WIDTH).min(GRID_HEIGHT - 1);
        for radius in 0..GRID_WIDTH.max(GRID_HEIGHT) {
            let mut best = usize::MAX;
            let mut best_distance = usize::MAX;
            for y in y0.saturating_sub(radius)..=(y0 + radius).min(GRID_HEIGHT - 1) {
                for x in x0.saturating_sub(radius)..=(x0 + radius).min(GRID_WIDTH - 1) {
                    let candidate = y * GRID_WIDTH + x;
                    if self.walkable[candidate] {
                        let distance = x.abs_diff(x0) + y.abs_diff(y0);
                        if distance < best_distance {
                            best = candidate;
                            best_distance = distance;
                        }
                    }
                }
            }
            if best != usize::MAX {
                return best;
            }
        }
        usize::MAX
    }

    fn cell_for_point(&self, point: (f32, f32)) -> usize {
        let x = (point.0.max(0.0) as usize / NAV_CELL_SIZE).min(GRID_WIDTH - 1);
        let y = (point.1.max(0.0) as usize / NAV_CELL_SIZE).min(GRID_HEIGHT - 1);
        y * GRID_WIDTH + x
    }

    fn point_for_cell(&self, cell: usize) -> (f32, f32) {
        (
            (cell % GRID_WIDTH) as f32 * NAV_CELL_SIZE as f32 + NAV_CELL_SIZE as f32 / 2.0,
            (cell / GRID_WIDTH) as f32 * NAV_CELL_SIZE as f32 + NAV_CELL_SIZE as f32 / 2.0,
        )
    }

    fn is_walkable(&self, cell: usize) -> bool {
        self.walkable.get(cell).copied().unwrap_or(false)
    }

    fn write_agent(&mut self, index: usize) {
        let agent = self.state[index];
        let offset = index * AGENT_STRIDE;
        self.agents[offset] = agent.x;
        self.agents[offset + 1] = agent.z;
        self.agents[offset + 2] = agent.yaw;
        self.agents[offset + 3] = agent.status as f32;
        self.agents[offset + 4] = agent.phase as f32;
        self.agents[offset + 5] = agent.talking as f32;
        self.agents[offset + 6] = agent.speed;
        self.agents[offset + 7] = agent.seat_yaw;
    }

    fn refresh_occupancy(&mut self) {
        self.room_occupancy.fill(0);
        for agent in &self.state {
            if agent.room >= 0 && agent.status != 0 {
                let count = &mut self.room_occupancy[agent.room as usize];
                *count = count.saturating_add(1);
            }
        }
    }

    fn random(&mut self) -> f32 {
        let mut value = self.random_state;
        value ^= value << 13;
        value ^= value >> 17;
        value ^= value << 5;
        self.random_state = value;
        value as f32 / u32::MAX as f32
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_consistent_agent_records_and_routes() {
        let mut simulation = OfficeSimulation::new();
        assert_eq!(simulation.agents.len(), AGENT_BUFFER_LENGTH);
        assert_eq!(simulation.room_occupancy.len(), ROOM_CENTERS.len());
        simulation.set_activity_mode("lunch");
        simulation.step(1.0);
        assert_eq!(simulation.state.len(), AGENT_COUNT);
        assert!(simulation.agents.iter().all(|value| value.is_finite()));
        let route = simulation.get_agent_route(0);
        assert_eq!(route.len() % 2, 0);
        assert!(simulation.get_agent_route(AGENT_COUNT).is_empty());
    }
}
