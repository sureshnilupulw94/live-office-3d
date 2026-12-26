export const PX_TO_M = 0.04
export const FLOOR_WIDTH_PX = 1600
export const FLOOR_DEPTH_PX = 1160
export const FLOOR_WIDTH = FLOOR_WIDTH_PX * PX_TO_M
export const FLOOR_DEPTH = FLOOR_DEPTH_PX * PX_TO_M

export type Department = {
  code: string
  name: string
  x: number
  y: number
  w: number
  h: number
  headcount: number
  color: string
  seniority: 'Leadership' | 'Specialist' | 'Operations'
}

export type MeetingRoom = {
  name: string
  x: number
  y: number
  w: number
  h: number
  capacity: number
}

export type Amenity = {
  name: string
  x: number
  y: number
  w: number
  h: number
  kind: 'service' | 'social' | 'wellbeing' | 'visitor'
}

export const DEPARTMENTS: Department[] = [
  { code: 'EX', name: 'Executive', x: 40, y: 120, w: 240, h: 210, headcount: 5, color: '#9bc8a4', seniority: 'Leadership' },
  { code: 'LE', name: 'Legal', x: 296, y: 120, w: 230, h: 210, headcount: 5, color: '#c9b999', seniority: 'Specialist' },
  { code: 'AU', name: 'Audit', x: 542, y: 120, w: 220, h: 210, headcount: 5, color: '#d2a97f', seniority: 'Specialist' },
  { code: 'RI', name: 'Risk', x: 778, y: 120, w: 260, h: 210, headcount: 7, color: '#a8b9a1', seniority: 'Specialist' },
  { code: 'PE', name: 'People', x: 1054, y: 120, w: 230, h: 210, headcount: 6, color: '#d6a99a', seniority: 'Operations' },
  { code: 'KY', name: 'Treasury', x: 1300, y: 120, w: 300, h: 210, headcount: 9, color: '#b8c99e', seniority: 'Operations' },
  { code: 'FC', name: 'Finance', x: 40, y: 368, w: 257, h: 205, headcount: 10, color: '#c5b697', seniority: 'Specialist' },
  { code: 'SC', name: 'Security', x: 311, y: 368, w: 195, h: 205, headcount: 7, color: '#94b3ad', seniority: 'Operations' },
  { code: 'MO', name: 'Marketing', x: 520, y: 368, w: 257, h: 205, headcount: 9, color: '#d2af81', seniority: 'Specialist' },
  { code: 'IN', name: 'Investments', x: 791, y: 368, w: 195, h: 205, headcount: 8, color: '#acb6a0', seniority: 'Specialist' },
  { code: 'OP', name: 'Operations', x: 1000, y: 368, w: 257, h: 205, headcount: 11, color: '#b8a88e', seniority: 'Operations' },
  { code: 'CU', name: 'Client Services', x: 1271, y: 368, w: 289, h: 205, headcount: 10, color: '#9eafa0', seniority: 'Operations' },
  { code: 'EN', name: 'Engineering', x: 40, y: 744, w: 250, h: 200, headcount: 12, color: '#a5b99f', seniority: 'Specialist' },
  { code: 'DA', name: 'Data Science', x: 304, y: 744, w: 230, h: 200, headcount: 8, color: '#a2b5ad', seniority: 'Specialist' },
  { code: 'SE', name: 'Strategy', x: 548, y: 744, w: 210, h: 200, headcount: 6, color: '#c3b69a', seniority: 'Leadership' },
  { code: 'MA', name: 'Compliance', x: 772, y: 744, w: 230, h: 200, headcount: 7, color: '#b5a98f', seniority: 'Specialist' },
  { code: 'SA', name: 'Sales', x: 1016, y: 744, w: 250, h: 200, headcount: 8, color: '#d0a887', seniority: 'Operations' },
  { code: 'FI', name: 'Technology', x: 1280, y: 744, w: 280, h: 200, headcount: 8, color: '#a6b99d', seniority: 'Specialist' },
]

export const MEETING_ROOMS: MeetingRoom[] = [
  { name: 'TOWN HALL', x: 40, y: 608, w: 250, h: 120, capacity: 10 },
  { name: 'NORTH STAR', x: 304, y: 608, w: 160, h: 120, capacity: 8 },
  { name: 'HUDDLE 01', x: 478, y: 608, w: 120, h: 120, capacity: 6 },
  { name: 'HUDDLE 02', x: 612, y: 608, w: 120, h: 120, capacity: 6 },
  { name: 'CLIENT ROOM', x: 746, y: 608, w: 160, h: 120, capacity: 8 },
  { name: 'PROJECT ROOM', x: 920, y: 608, w: 160, h: 120, capacity: 8 },
  { name: 'QUIET ROOM', x: 1094, y: 608, w: 110, h: 120, capacity: 6 },
]

export const AMENITIES: Amenity[] = [
  { name: 'RECEPTION', x: 40, y: 16, w: 230, h: 88, kind: 'visitor' },
  { name: 'LIFT CORE', x: 286, y: 16, w: 120, h: 88, kind: 'service' },
  { name: 'VISITORS', x: 422, y: 16, w: 150, h: 88, kind: 'visitor' },
  { name: 'TERRACE', x: 770, y: 16, w: 330, h: 88, kind: 'wellbeing' },
  { name: 'WELLBEING', x: 1110, y: 16, w: 190, h: 88, kind: 'wellbeing' },
  { name: 'TODAY BOARD', x: 1310, y: 16, w: 130, h: 88, kind: 'service' },
  { name: 'MAIL & POST', x: 1452, y: 16, w: 148, h: 88, kind: 'service' },
  { name: 'PHONE BOOTHS', x: 1210, y: 608, w: 98, h: 120, kind: 'service' },
  { name: 'KITCHEN', x: 1314, y: 608, w: 106, h: 120, kind: 'social' },
  { name: 'STAFF LOUNGE', x: 1426, y: 608, w: 174, h: 120, kind: 'social' },
  { name: 'SERVICE STRIP', x: 40, y: 988, w: 1520, h: 88, kind: 'service' },
]

export type DeskSpot = {
  id: number
  department: Department
  x: number
  z: number
  yaw: number
}

export function pixelToWorld(x: number, y: number) {
  return {
    x: (x - FLOOR_WIDTH_PX / 2) * PX_TO_M,
    z: (y - FLOOR_DEPTH_PX / 2) * PX_TO_M,
  }
}

export function pixelSizeToWorld(width: number, depth: number) {
  return { width: width * PX_TO_M, depth: depth * PX_TO_M }
}

export function createDeskSpots(): DeskSpot[] {
  const spots: DeskSpot[] = []
  for (const department of DEPARTMENTS) {
    const columns = Math.ceil(Math.sqrt(department.headcount * department.w / department.h))
    const rows = Math.ceil(department.headcount / columns)
    const inset = 28
    const cellWidth = (department.w - inset * 2) / columns
    const cellDepth = (department.h - inset * 2) / rows
    for (let index = 0; index < department.headcount; index += 1) {
      const column = index % columns
      const row = Math.floor(index / columns)
      const point = pixelToWorld(
        department.x + inset + (column + 0.5) * cellWidth,
        department.y + inset + (row + 0.5) * cellDepth,
      )
      spots.push({
        id: spots.length,
        department,
        x: point.x,
        z: point.z,
        yaw: row % 2 === 0 ? 0 : Math.PI,
      })
    }
  }
  return spots
}

export const DESK_SPOTS = createDeskSpots()
export const TOTAL_HEADCOUNT = DEPARTMENTS.reduce((total, department) => total + department.headcount, 0)
