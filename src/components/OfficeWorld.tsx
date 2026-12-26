import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import {
  ContactShadows,
  Environment,
  Html,
  Line,
  Lightformer,
  OrbitControls,
} from '@react-three/drei'
import { EffectComposer, N8AO, Select, SelectiveBloom, Selection } from '@react-three/postprocessing'
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
  type DirectionalLight,
} from 'three'
import {
  AMENITIES,
  DEPARTMENTS,
  DESK_SPOTS,
  FLOOR_DEPTH,
  FLOOR_DEPTH_PX,
  FLOOR_WIDTH,
  FLOOR_WIDTH_PX,
  MEETING_ROOMS,
  pixelSizeToWorld,
  pixelToWorld,
  type Amenity,
  type Department,
  type MeetingRoom,
} from '../data/office'
import type { SimulationLike } from '../sim/types'
import { ModelInstances, deskSpotToAsset } from './ModelSlots'

type CameraMode = '3d' | 'plan' | 'orbit' | 'follow' | 'walk'
type EditorItem = {
  id: string
  x: number
  z: number
  yaw: number
  scale: number
  color: string
  kind: string
}

type OfficeWorldProps = {
  simulation: SimulationLike
  mode: CameraMode
  selectedTeam: string | null
  selectedAgent: number | null
  heatmap: boolean
  editor: boolean
  editorItems: EditorItem[]
  quality: 'high' | 'medium' | 'low'
  zoom: number
  fitVersion: number
  dragging: boolean
  onEditorSelect: (id: string) => void
  onEditorDragStart: (id: string) => void
  onEditorMove: (id: string, x: number, z: number, alt: boolean) => void
  onAgentSelect: (id: number) => void
  onTeamSelect: (code: string | null) => void
  onPlaceItem: (x: number, z: number, alt: boolean) => void
  onSimulationTick: (minutes: number) => void
}

const AGENT_STRIDE = 8
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const simulationToWorld = (x: number, z: number) => ({
  x: (x - FLOOR_WIDTH_PX / 2) * 0.04,
  z: (z - FLOOR_DEPTH_PX / 2) * 0.04,
})

function makePattern(kind: 'terrazzo' | 'carpet' | 'oak') {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  let seed = kind === 'terrazzo' ? 93241 : kind === 'carpet' ? 61591 : 32203
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4
      let shade = 0
      if (kind === 'terrazzo') {
        shade = rand() > 0.975 ? (rand() > 0.5 ? 24 : -20) : Math.floor(rand() * 7 - 3)
      } else if (kind === 'carpet') {
        shade = Math.floor(rand() * 12 - 6) + ((x % 32 < 2 || y % 32 < 2) ? -8 : 0)
      } else {
        shade = Math.floor(Math.sin(y * 0.7 + rand()) * 5 + rand() * 5 - 2)
      }
      const base = kind === 'terrazzo' ? [209, 205, 190] : kind === 'carpet' ? [109, 125, 110] : [141, 104, 70]
      data[index] = clamp(base[0] + shade, 0, 255)
      data[index + 1] = clamp(base[1] + shade, 0, 255)
      data[index + 2] = clamp(base[2] + shade, 0, 255)
      data[index + 3] = 255
    }
  }

  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType)
  texture.colorSpace = SRGBColorSpace
  texture.needsUpdate = true
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(kind === 'carpet' ? 18 : 10, kind === 'carpet' ? 14 : 10)
  return texture
}

function ProceduralFloor() {
  const terrazzo = useMemo(() => makePattern('terrazzo'), [])
  const carpet = useMemo(() => makePattern('carpet'), [])
  const oak = useMemo(() => makePattern('oak'), [])

  useEffect(() => () => {
    terrazzo.dispose()
    carpet.dispose()
    oak.dispose()
  }, [carpet, oak, terrazzo])

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.07, 0]} receiveShadow>
        <planeGeometry args={[FLOOR_WIDTH, FLOOR_DEPTH]} />
        <meshStandardMaterial map={terrazzo} roughness={0.76} />
      </mesh>
      {DEPARTMENTS.map((department) => {
        const point = pixelToWorld(department.x + department.w / 2, department.y + department.h / 2)
        const size = pixelSizeToWorld(department.w, department.h)
        return (
          <mesh key={department.code} position={[point.x, -0.025, point.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[size.width, size.depth]} />
            <meshStandardMaterial map={carpet} color={department.color} roughness={0.9} />
          </mesh>
        )
      })}
      {AMENITIES.filter((amenity) => ['RECEPTION', 'TERRACE', 'STAFF LOUNGE'].includes(amenity.name)).map((amenity) => {
        const point = pixelToWorld(amenity.x + amenity.w / 2, amenity.y + amenity.h / 2)
        const size = pixelSizeToWorld(amenity.w, amenity.h)
        return (
          <mesh key={amenity.name} position={[point.x, -0.015, point.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[size.width, size.depth]} />
            <meshStandardMaterial map={oak} roughness={0.67} />
          </mesh>
        )
      })}
    </group>
  )
}

function RoomShell({
  zone,
  isFocused,
  occupied,
  agents,
  onSelect,
}: {
  zone: Department | MeetingRoom
  isFocused: boolean
  occupied: number
  agents: Float32Array
  onSelect: () => void
}) {
  const doors = useRef<[Group | null, Group | null]>([null, null])
  const glow = useRef<MeshBasicMaterial>(null)
  const { x, z } = pixelToWorld(zone.x + zone.w / 2, zone.y + zone.h / 2)
  const size = pixelSizeToWorld(zone.w, zone.h)
  const department = 'code' in zone
  const transparent = !department

  useFrame((state, delta) => {
    let nearby = false
    for (let index = 0; index < agents.length / AGENT_STRIDE; index += 1) {
      const agent = simulationToWorld(agents[index * AGENT_STRIDE], agents[index * AGENT_STRIDE + 1])
      const agentX = agent.x
      const agentZ = agent.z
      if (Math.hypot(agentX - x, agentZ - (z + size.depth / 2)) < 1.25) {
        nearby = true
        break
      }
    }
    const target = nearby ? 0.75 : 0
    for (const door of doors.current) {
      if (!door) continue
      const direction = door.position.x < 0 ? 1 : -1
      door.rotation.y += (direction * target - door.rotation.y) * Math.min(delta * 4, 1)
    }
    if (glow.current) {
      const base = isFocused ? 0.06 : 0.018
      glow.current.opacity = base + (occupied > 0 ? 0.035 + Math.sin(state.clock.elapsedTime * 2.2) * 0.015 : 0)
    }
  })

  return (
    <group onClick={(event) => { event.stopPropagation(); onSelect() }}>
      <mesh position={[x, 0.1, z]} receiveShadow>
        <boxGeometry args={[size.width, 0.08, size.depth]} />
        <meshStandardMaterial
          color={department ? (isFocused ? zone.color : '#1e2822') : '#b8d5c8'}
          transparent={transparent}
          opacity={transparent ? 0.09 : (isFocused ? 0.07 : 0.62)}
          roughness={department ? 0.8 : 0.22}
          metalness={transparent ? 0.2 : 0}
        />
      </mesh>
      <mesh position={[x, 0.58, z - size.depth / 2]} castShadow>
        <boxGeometry args={[size.width, 1.16, 0.07]} />
        <meshStandardMaterial color="#e9e3d5" roughness={0.58} transparent opacity={isFocused ? 0.94 : 0.32} />
      </mesh>
      <mesh position={[x - size.width / 2, 0.58, z]} castShadow>
        <boxGeometry args={[0.07, 1.16, size.depth]} />
        <meshStandardMaterial color={transparent ? '#c6e4d6' : '#e5dfd2'} roughness={0.55} transparent opacity={transparent ? 0.34 : 0.84} />
      </mesh>
      <mesh position={[x + size.width / 2, 0.58, z]} castShadow>
        <boxGeometry args={[0.07, 1.16, size.depth]} />
        <meshStandardMaterial color={transparent ? '#c6e4d6' : '#e5dfd2'} roughness={0.55} transparent opacity={transparent ? 0.34 : 0.84} />
      </mesh>
      <mesh position={[x - (size.width + 0.62) / 4, 0.58, z + size.depth / 2]} castShadow>
        <boxGeometry args={[(size.width - 0.62) / 2, 1.16, 0.07]} />
        <meshStandardMaterial color={transparent ? '#c6e4d6' : '#e5dfd2'} roughness={0.55} transparent opacity={transparent ? 0.34 : 0.84} />
      </mesh>
      <mesh position={[x + (size.width + 0.62) / 4, 0.58, z + size.depth / 2]} castShadow>
        <boxGeometry args={[(size.width - 0.62) / 2, 1.16, 0.07]} />
        <meshStandardMaterial color={transparent ? '#c6e4d6' : '#e5dfd2'} roughness={0.55} transparent opacity={transparent ? 0.34 : 0.84} />
      </mesh>
      <mesh position={[x, 0.04, z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[size.width * 0.92, size.depth * 0.92]} />
        <meshBasicMaterial ref={glow} color={department ? zone.color : '#73c7a2'} transparent opacity={isFocused ? 0.06 : 0.018} side={DoubleSide} />
      </mesh>
      <Html position={[x, 0.18, z]} center distanceFactor={26} style={{ pointerEvents: 'none' }}>
        <div className="room-name-label">
          {department ? `${zone.code} · ${zone.name.toUpperCase()}` : zone.name}
        </div>
      </Html>
      <Html position={[x, 1.35, z]} center distanceFactor={24} style={{ pointerEvents: 'none' }}>
        <div className="room-pill">
          <span className={`room-dot ${occupied ? 'room-dot-live' : ''}`} />
          {occupied}/{department ? zone.headcount : (zone as MeetingRoom).capacity}
        </div>
      </Html>
      <group position={[x - 0.16, 0.05, z + size.depth / 2 - 0.04]} ref={(element) => { doors.current[0] = element }}>
        <mesh position={[0.15, 0.38, 0]} castShadow>
          <boxGeometry args={[0.3, 0.72, 0.035]} />
          <meshStandardMaterial color="#a7d6c2" transparent opacity={0.42} metalness={0.2} roughness={0.22} />
        </mesh>
      </group>
      <group position={[x + 0.16, 0.05, z + size.depth / 2 - 0.04]} ref={(element) => { doors.current[1] = element }}>
        <mesh position={[-0.15, 0.38, 0]} castShadow>
          <boxGeometry args={[0.3, 0.72, 0.035]} />
          <meshStandardMaterial color="#a7d6c2" transparent opacity={0.42} metalness={0.2} roughness={0.22} />
        </mesh>
      </group>
    </group>
  )
}

function DeskSet() {
  const desks = useMemo(() => DESK_SPOTS.map((spot) => deskSpotToAsset(spot)), [])
  const chairs = useMemo(() => DESK_SPOTS.map((spot) => deskSpotToAsset(spot, [0, 0, 0.68])), [])
  const monitors = useMemo(() => DESK_SPOTS.map((spot) => deskSpotToAsset(spot, [0, 0, -0.18])), [])
  return (
    <group>
      <ModelInstances file="office_desk.glb" positions={desks} targetSize={1.12} kind="desk" />
      <ModelInstances file="ergonomic_mesh_office_chair.glb" positions={chairs} targetSize={0.62} kind="chair" />
      <ModelInstances file="ultrawide_monitor.glb" positions={monitors} targetSize={0.84} kind="monitor" />
      {DESK_SPOTS.map((spot, index) => (
        <group key={spot.id} position={[spot.x, 0, spot.z]}>
          <mesh position={[0.48, 0.88, 0.16]} castShadow>
            <boxGeometry args={[0.09, 0.34, 0.08]} />
            <meshStandardMaterial color={index % 4 === 0 ? '#d9bc7b' : '#52745d'} emissive={index % 4 === 0 ? '#9e5b25' : '#243a2c'} emissiveIntensity={0.28} />
          </mesh>
          {index % 5 === 0 && (
            <group position={[-0.42, 0.7, -0.2]}>
              <mesh position={[0, 0.22, 0]}>
                <cylinderGeometry args={[0.12, 0.11, 0.24, 8]} />
                <meshStandardMaterial color="#b48561" roughness={0.82} />
              </mesh>
              {[0, 1, 2].map((leaf) => (
                <mesh key={leaf} position={[Math.cos(leaf * 2.1) * 0.12, 0.57, Math.sin(leaf * 2.1) * 0.12]} rotation={[0.55, leaf, 0.3]}>
                  <capsuleGeometry args={[0.055, 0.28, 4, 6]} />
                  <meshStandardMaterial color="#62836b" roughness={0.86} />
                </mesh>
              ))}
            </group>
          )}
        </group>
      ))}
    </group>
  )
}

function AmenityFurniture({ amenity }: { amenity: Amenity }) {
  const { x, z } = pixelToWorld(amenity.x + amenity.w / 2, amenity.y + amenity.h / 2)
  const size = pixelSizeToWorld(amenity.w, amenity.h)
  const isTerrace = amenity.name === 'TERRACE'
  const isLift = amenity.name === 'LIFT CORE'
  const isKitchen = amenity.name === 'KITCHEN'
  const isReception = amenity.name === 'RECEPTION'
  const isLounge = amenity.name === 'STAFF LOUNGE'
  const isService = amenity.name === 'SERVICE STRIP'
  return (
    <group position={[x, 0, z]}>
      {isReception && (
        <>
          <mesh position={[0, 1.3, -size.depth * 0.3]} castShadow>
            <boxGeometry args={[size.width * 0.78, 1.8, 0.22]} />
            <meshStandardMaterial color="#263b30" roughness={0.38} />
          </mesh>
          <Html position={[0, 1.42, -size.depth * 0.3 + 0.13]} center distanceFactor={18} style={{ pointerEvents: 'none' }}>
            <div className="reception-logo-label">NORTHSTAR</div>
          </Html>
          <mesh position={[-1.25, 0.45, 0.55]} castShadow>
            <boxGeometry args={[1.3, 0.42, 0.5]} />
            <meshStandardMaterial color="#637a68" roughness={0.8} />
          </mesh>
          <mesh position={[1.1, 0.35, 0.45]} castShadow>
            <boxGeometry args={[0.85, 0.62, 0.64]} />
            <meshStandardMaterial color="#b89d7b" roughness={0.65} />
          </mesh>
          <ModelInstances
            file="indoor_plants.glb"
            positions={[{ x: -1.75, y: 0, z: 0.62, yaw: 0 }, { x: 1.7, y: 0, z: 0.62, yaw: 1.2 }]}
            targetSize={1.1}
            kind="plant"
          />
        </>
      )}
      {isLift && (
        <>
          {[-0.72, 0, 0.72].map((offset) => (
            <mesh key={offset} position={[offset, 1.15, -0.3]} castShadow>
              <boxGeometry args={[0.58, 2.15, 0.12]} />
              <meshStandardMaterial color="#849089" metalness={0.72} roughness={0.28} />
            </mesh>
          ))}
        </>
      )}
      {isTerrace && (
        <>
          {[-1.9, 0, 1.9].map((offset) => (
            <group key={offset} position={[offset, 0, 0]}>
              <mesh position={[0, 1.75, 0]}>
                <cylinderGeometry args={[0.9, 0.9, 0.05, 24]} />
                <meshStandardMaterial color="#e3dfcf" roughness={0.7} />
              </mesh>
              <mesh position={[0, 0.9, 0]}>
                <cylinderGeometry args={[0.045, 0.07, 1.75, 8]} />
                <meshStandardMaterial color="#8b7658" roughness={0.55} />
              </mesh>
              <mesh position={[0.75, 0.18, 0.65]} rotation={[0, -0.45, 0]}>
                <boxGeometry args={[1.35, 0.18, 0.46]} />
                <meshStandardMaterial color="#93a58d" roughness={0.8} />
              </mesh>
              <mesh position={[-0.55, 0.22, 0.65]} rotation={[0, 0.35, 0]}>
                <boxGeometry args={[1.2, 0.2, 0.46]} />
                <meshStandardMaterial color="#c4a77b" roughness={0.75} />
              </mesh>
            </group>
          ))}
        </>
      )}
      {amenity.name === 'WELLBEING' && (
        <>
          {[-0.8, 0, 0.8].map((offset) => (
            <mesh key={offset} position={[offset, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[1.1, 1.6]} />
              <meshStandardMaterial color="#9eb9a6" roughness={0.85} />
            </mesh>
          ))}
          <mesh position={[0, 0.4, -0.7]}>
            <sphereGeometry args={[0.42, 16, 12]} />
            <meshStandardMaterial color="#d0b18a" roughness={0.9} />
          </mesh>
        </>
      )}
      {amenity.name === 'VISITORS' && (
        <>
          <mesh position={[0, 0.42, 0]} castShadow>
            <boxGeometry args={[1.8, 0.4, 0.65]} />
            <meshStandardMaterial color="#768777" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.84, -0.18]}>
            <boxGeometry args={[1.8, 0.5, 0.1]} />
            <meshStandardMaterial color="#687c6e" roughness={0.8} />
          </mesh>
        </>
      )}
      {amenity.name === 'TODAY BOARD' && (
        <mesh position={[0, 1.15, -0.25]} castShadow>
          <boxGeometry args={[size.width * 0.8, 1.8, 0.1]} />
          <meshStandardMaterial color="#35493d" roughness={0.7} />
        </mesh>
      )}
      {amenity.name === 'MAIL & POST' && (
        <group>
          {Array.from({ length: 6 }, (_, index) => (
            <mesh key={index} position={[-0.85 + (index % 3) * 0.7, 0.55 + Math.floor(index / 3) * 0.62, -0.12]} castShadow>
              <boxGeometry args={[0.6, 0.5, 0.36]} />
              <meshStandardMaterial color={index % 2 ? '#a6b39f' : '#bdad90'} metalness={0.1} roughness={0.65} />
            </mesh>
          ))}
        </group>
      )}
      {amenity.name === 'PHONE BOOTHS' && (
        <group>
          {[-0.52, 0.52].map((offset) => (
            <mesh key={offset} position={[offset, 1.1, 0]} castShadow>
              <boxGeometry args={[0.78, 2.2, 0.85]} />
              <meshStandardMaterial color="#b8d5c8" transparent opacity={0.38} roughness={0.24} />
            </mesh>
          ))}
        </group>
      )}
      {isKitchen && (
        <>
          <mesh position={[0, 0.48, -0.15]} castShadow>
            <boxGeometry args={[1.75, 0.92, 0.72]} />
            <meshStandardMaterial color="#ede9dc" roughness={0.65} />
          </mesh>
          <mesh position={[0, 1.12, -0.15]} castShadow>
            <boxGeometry args={[1.75, 0.08, 0.76]} />
            <meshStandardMaterial color="#5d7567" roughness={0.42} />
          </mesh>
          <mesh position={[0.32, 1.35, -0.13]}>
            <boxGeometry args={[0.45, 0.34, 0.3]} />
            <meshStandardMaterial color="#303b36" metalness={0.4} roughness={0.35} />
          </mesh>
          <mesh position={[-0.7, 1.25, -0.13]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.11, 0.025, 8, 24]} />
            <meshStandardMaterial color="#aab8ae" emissive="#8dd5ac" emissiveIntensity={0.18} />
          </mesh>
        </>
      )}
      {isLounge && (
        <>
          <mesh position={[-0.3, 0.52, 0.25]} castShadow>
            <boxGeometry args={[1.9, 0.45, 0.68]} />
            <meshStandardMaterial color="#718779" roughness={0.78} />
          </mesh>
          <mesh position={[0.2, 1.45, -0.35]} castShadow>
            <boxGeometry args={[1.4, 0.82, 0.08]} />
            <meshStandardMaterial color="#232d29" metalness={0.48} roughness={0.24} />
          </mesh>
          <mesh position={[0.2, 1.46, -0.29]}>
            <planeGeometry args={[1.22, 0.68]} />
            <meshStandardMaterial color="#30473c" emissive="#385c49" emissiveIntensity={0.32} />
          </mesh>
          <mesh position={[1.2, 0.95, 0.05]}>
            <cylinderGeometry args={[0.025, 0.025, 1.8, 8]} />
            <meshStandardMaterial color="#b8a37e" metalness={0.4} />
          </mesh>
        </>
      )}
      {isService && (
        <>
          {[0, 1, 2, 3].map((index) => (
            <mesh key={index} position={[-8.5 + index * 1.25, 0.85, 0]} castShadow>
              <boxGeometry args={[0.9, 1.7, 0.66]} />
              <meshStandardMaterial color={index % 2 ? '#a7b4a4' : '#d1c3a6'} roughness={0.78} />
            </mesh>
          ))}
          <ModelInstances
            file="mfp_office_printer.glb"
            positions={[{ x: -1.3, y: 0, z: -0.2, yaw: 0 }]}
            targetSize={1.1}
            kind="printer"
          />
        </>
      )}
    </group>
  )
}

function countOccupants(zone: Department | MeetingRoom, agents: Float32Array) {
  let count = 0
  for (let index = 0; index < agents.length / AGENT_STRIDE; index += 1) {
    const x = agents[index * AGENT_STRIDE]
    const z = agents[index * AGENT_STRIDE + 1]
    if (x >= zone.x && x <= zone.x + zone.w && z >= zone.y && z <= zone.y + zone.h) count += 1
  }
  return count
}

function MeetingRoomFurniture({ room }: { room: MeetingRoom }) {
  if (room.name !== 'TOWN HALL') return null
  const point = pixelToWorld(room.x + room.w / 2, room.y + room.h / 2)
  const rows = [0, 1, 2]
  return (
    <group position={[point.x, 0, point.z]}>
      <mesh position={[0, 0.2, -1.45]} castShadow>
        <boxGeometry args={[2.5, 0.35, 0.75]} />
        <meshStandardMaterial color="#80664b" roughness={0.7} />
      </mesh>
      {rows.flatMap((row) => [-1.1, -0.38, 0.38, 1.1].map((seat) => (
        <group key={`${row}-${seat}`} position={[seat, 0, 0.1 + row * 0.72]}>
          <mesh position={[0, 0.46, 0]} castShadow>
            <boxGeometry args={[0.48, 0.12, 0.48]} />
            <meshStandardMaterial color="#a7ad94" roughness={0.84} />
          </mesh>
          <mesh position={[0, 0.76, -0.2]}>
            <boxGeometry args={[0.45, 0.48, 0.08]} />
            <meshStandardMaterial color="#a7ad94" roughness={0.84} />
          </mesh>
        </group>
      )))}
    </group>
  )
}

function BorderWalls({ cutaway }: { cutaway: boolean }) {
  const height = 2.6
  const side = (
    <>
      {[-1, 1].map((direction) => (
        <mesh key={direction} position={[direction * FLOOR_WIDTH / 2, height / 2, 0]} castShadow>
          <boxGeometry args={[0.16, height, FLOOR_DEPTH]} />
          <meshStandardMaterial color="#c9c5b9" roughness={0.72} />
        </mesh>
      ))}
      <mesh position={[0, height / 2, -FLOOR_DEPTH / 2]} castShadow>
        <boxGeometry args={[FLOOR_WIDTH, height, 0.16]} />
        <meshStandardMaterial color="#c9c5b9" roughness={0.72} />
      </mesh>
    </>
  )
  return (
    <group>
      {side}
      <mesh position={[0, height / 2, FLOOR_DEPTH / 2]} castShadow>
        <boxGeometry args={[FLOOR_WIDTH, height, 0.16]} />
        <meshStandardMaterial color="#c9c5b9" roughness={0.72} transparent opacity={cutaway ? 0.13 : 1} />
      </mesh>
    </group>
  )
}

function HeatmapLayer() {
  return (
    <group position={[0, 0.06, 0]}>
      {DEPARTMENTS.map((department, index) => {
        const point = pixelToWorld(department.x + department.w / 2, department.y + department.h / 2)
        const size = pixelSizeToWorld(department.w * 0.84, department.h * 0.84)
        const colors = ['#42c8b7', '#4b8ff2', '#8068f5']
        return (
          <mesh key={department.code} position={[point.x, 0, point.z]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[size.width, size.depth]} />
            <meshBasicMaterial color={colors[index % colors.length]} transparent opacity={0.22} side={DoubleSide} />
          </mesh>
        )
      })}
    </group>
  )
}

function EditorObjects({
  items,
  onSelect,
  onDragStart,
  onMove,
}: {
  items: EditorItem[]
  onSelect: (id: string) => void
  onDragStart: (id: string) => void
  onMove: (id: string, x: number, z: number, alt: boolean) => void
}) {
  return (
    <group>
      {items.map((item) => (
        <mesh
          key={item.id}
          position={[item.x, 0.42 * item.scale, item.z]}
          rotation={[0, item.yaw, 0]}
          scale={item.scale}
          castShadow
          onPointerDown={(event) => {
            event.stopPropagation()
            onSelect(item.id)
            onDragStart(item.id)
          }}
          onPointerMove={(event) => {
            if (event.buttons === 1) onMove(item.id, event.point.x, event.point.z, event.nativeEvent.altKey)
          }}
        >
          <boxGeometry args={[0.8, 0.84, 0.64]} />
          <meshStandardMaterial color={item.color} roughness={0.62} />
        </mesh>
      ))}
    </group>
  )
}

function AgentCrowd({
  simulation,
  selectedAgent,
  onSelect,
  onTick,
}: {
  simulation: SimulationLike
  selectedAgent: number | null
  onSelect: (id: number) => void
  onTick: (minutes: number) => void
}) {
  const bodies = useRef<InstancedMesh>(null)
  const heads = useRef<InstancedMesh>(null)
  const leftArms = useRef<InstancedMesh>(null)
  const rightArms = useRef<InstancedMesh>(null)
  const legs = useRef<InstancedMesh>(null)
  const label = useRef<Group>(null)
  const { camera } = useThree()
  const temp = useMemo(() => new Object3D(), [])
  const lastTick = useRef(0)

  useFrame((_, delta) => {
    simulation.step(Math.min(delta, 0.05))
    if (performance.now() - lastTick.current > 500) {
      lastTick.current = performance.now()
      onTick(simulation.timeMinutes)
    }

    const agentData = simulation.agents
    const bodyMesh = bodies.current
    const headMesh = heads.current
    const leftMesh = leftArms.current
    const rightMesh = rightArms.current
    const legMesh = legs.current
    if (!bodyMesh || !headMesh || !leftMesh || !rightMesh || !legMesh) return

    for (let index = 0; index < agentData.length / AGENT_STRIDE; index += 1) {
      const offset = index * AGENT_STRIDE
      const point = simulationToWorld(agentData[offset], agentData[offset + 1])
      const yaw = agentData[offset + 2]
      const status = agentData[offset + 3]
      const walking = status === 0
      const talking = agentData[offset + 5] > 0.5
      const motion = performance.now() * 0.008 + index * 1.7
      const stride = walking ? Math.sin(motion) * 0.28 : Math.sin(motion * 0.3) * 0.035
      const bodyY = walking ? 0.92 : 0.78
      const baseRotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw)

      temp.position.set(point.x, bodyY, point.z)
      temp.rotation.set(0, yaw, 0)
      temp.scale.set(0.31, walking ? 0.82 : 0.69, 0.24)
      temp.updateMatrix()
      bodyMesh.setMatrixAt(index, temp.matrix)
      bodyMesh.setColorAt(index, new Color(DESK_SPOTS[index]?.department.color ?? '#9ab79c'))

      temp.position.set(point.x, bodyY + (walking ? 0.63 : 0.46), point.z)
      temp.quaternion.copy(baseRotation)
      temp.scale.setScalar(0.17)
      temp.updateMatrix()
      headMesh.setMatrixAt(index, temp.matrix)

      const armOffset = new Vector3(-0.24, walking ? bodyY + 0.06 + stride * 0.6 : bodyY - 0.08, 0)
        .applyQuaternion(baseRotation)
      temp.position.set(point.x + armOffset.x, armOffset.y, point.z + armOffset.z)
      const leftArmAngle = walking ? stride * 1.4 : talking ? 1.1 : 0.62 + Math.sin(motion * 5) * 0.045
      temp.quaternion.copy(baseRotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), leftArmAngle))
      temp.scale.set(0.09, 0.42, 0.09)
      temp.updateMatrix()
      leftMesh.setMatrixAt(index, temp.matrix)

      const otherArm = new Vector3(0.24, walking ? bodyY + 0.06 - stride * 0.6 : bodyY - 0.08, 0).applyQuaternion(baseRotation)
      temp.position.set(point.x + otherArm.x, otherArm.y, point.z + otherArm.z)
      const rightArmAngle = walking ? -stride * 1.4 : talking ? -0.15 : -0.62 - Math.sin(motion * 5) * 0.045
      temp.quaternion.copy(baseRotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rightArmAngle))
      temp.scale.set(0.09, 0.42, 0.09)
      temp.updateMatrix()
      rightMesh.setMatrixAt(index, temp.matrix)

      temp.position.set(point.x, 0.34 + (walking ? Math.max(0, stride) * 0.18 : 0), point.z)
      temp.quaternion.copy(baseRotation)
      temp.scale.set(0.16, 0.42, 0.17)
      temp.updateMatrix()
      legMesh.setMatrixAt(index, temp.matrix)

      if (selectedAgent === index && label.current) {
        label.current.position.set(point.x, bodyY + 1.02, point.z)
        label.current.lookAt(camera.position)
      }
    }
    for (const mesh of [bodyMesh, headMesh, leftMesh, rightMesh, legMesh]) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  })

  return (
    <group>
      <instancedMesh
        ref={bodies}
        args={[new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: '#9ab79c', roughness: 0.68 }), DESK_SPOTS.length]}
        onClick={(event: ThreeEvent<MouseEvent>) => event.instanceId !== undefined && onSelect(event.instanceId)}
        castShadow
      />
      <instancedMesh ref={heads} args={[new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: '#bf9278', roughness: 0.78 }), DESK_SPOTS.length]} castShadow />
      <instancedMesh ref={leftArms} args={[new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: '#9ab79c', roughness: 0.72 }), DESK_SPOTS.length]} />
      <instancedMesh ref={rightArms} args={[new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: '#9ab79c', roughness: 0.72 }), DESK_SPOTS.length]} />
      <instancedMesh ref={legs} args={[new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: '#4c6255', roughness: 0.8 }), DESK_SPOTS.length]} />
      {selectedAgent !== null && (
        <group ref={label}>
          <Html center distanceFactor={14} style={{ pointerEvents: 'none' }}>
            <div className="agent-label">
              <span className="agent-label-dot" />
              {['Alex Morgan', 'Riley Chen', 'Jordan Patel', 'Sam Rivera', 'Taylor Brooks'][selectedAgent % 5]}
              <small>{DESK_SPOTS[selectedAgent]?.department.name ?? 'Colleague'}</small>
            </div>
          </Html>
        </group>
      )}
    </group>
  )
}

function CameraRig({
  mode,
  selectedAgent,
  simulation,
  zoom,
  fitVersion,
  dragging,
}: {
  mode: CameraMode
  selectedAgent: number | null
  simulation: SimulationLike
  zoom: number
  fitVersion: number
  dragging: boolean
}) {
  const controls = useRef<any>(null)
  const { camera } = useThree()
  const target = useRef(new Vector3(0, 0, 0))
  const intro = useRef(new URLSearchParams(window.location.search).get('nointro') !== '1')
  const keys = useRef(new Set<string>())
  const previousZoom = useRef(zoom)

  useEffect(() => {
    const down = (event: KeyboardEvent) => keys.current.add(event.key.toLowerCase())
    const up = (event: KeyboardEvent) => keys.current.delete(event.key.toLowerCase())
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  useEffect(() => {
    if (mode === 'plan') {
      camera.position.set(0, 44, 0.01)
      camera.up.set(0, 0, -1)
      target.current.set(0, 0, 0)
    } else if (mode === 'walk') {
      camera.position.set(0, 1.7, 0)
      camera.up.set(0, 1, 0)
      target.current.set(0, 1.7, -4)
    } else if (mode === 'follow' && selectedAgent !== null) {
      const offset = selectedAgent * AGENT_STRIDE
      const point = simulationToWorld(simulation.agents[offset], simulation.agents[offset + 1])
      camera.up.set(0, 1, 0)
      camera.position.set(point.x + 3.5, 4.5, point.z + 5)
      target.current.set(point.x, 0.8, point.z)
    } else {
      camera.up.set(0, 1, 0)
      camera.position.set(intro.current ? 0 : 25, intro.current ? 52 : 32, intro.current ? 42 : 34)
      target.current.set(0, 0, 0)
    }
    controls.current?.target.copy(target.current)
    controls.current?.update()
  }, [camera, fitVersion, mode, selectedAgent, simulation])

  useEffect(() => {
    if (zoom !== previousZoom.current) {
      const factor = zoom > previousZoom.current ? 0.9 : 1.11
      camera.position.sub(target.current).multiplyScalar(factor).add(target.current)
      previousZoom.current = zoom
      controls.current?.update()
    }
  }, [camera, zoom])

  useFrame((_, delta) => {
    const orbit = controls.current
    if (!orbit) return
    if (intro.current) {
      camera.position.lerp(new Vector3(25, 32, 34), Math.min(delta * 0.75, 1))
      if (camera.position.distanceTo(new Vector3(25, 32, 34)) < 0.2) intro.current = false
    }
    if (mode === 'follow' && selectedAgent !== null) {
      const offset = selectedAgent * AGENT_STRIDE
      const point = simulationToWorld(simulation.agents[offset], simulation.agents[offset + 1])
      target.current.set(point.x, 0.75, point.z)
      orbit.target.lerp(target.current, Math.min(delta * 3, 1))
    }
    if (mode === 'walk') {
      const direction = new Vector3()
      camera.getWorldDirection(direction)
      direction.y = 0
      direction.normalize()
      const side = new Vector3().crossVectors(direction, camera.up).normalize()
      const velocity = new Vector3()
      if (keys.current.has('w')) velocity.add(direction)
      if (keys.current.has('s')) velocity.sub(direction)
      if (keys.current.has('a')) velocity.add(side)
      if (keys.current.has('d')) velocity.sub(side)
      if (velocity.lengthSq() > 0) {
        velocity.normalize().multiplyScalar(delta * (keys.current.has('shift') ? 8 : 4))
        camera.position.add(velocity)
        orbit.target.add(velocity)
      }
    }
    orbit.update()
  })

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enabled={!dragging}
      autoRotate={mode === 'orbit'}
      autoRotateSpeed={0.35}
      enableDamping
      dampingFactor={0.09}
      enablePan={mode !== 'walk'}
      enableRotate={mode !== 'plan'}
      enableZoom
      minDistance={mode === 'walk' ? 0.1 : 8}
      maxDistance={66}
      minPolarAngle={mode === 'plan' ? 0.04 : 0.2}
      maxPolarAngle={mode === 'plan' ? 0.08 : Math.PI / 2.05}
      target={[0, 0, 0]}
    />
  )
}

function RouteTrace({ route }: { route: Array<{ x: number; z: number }> }) {
  const pin = useRef<Mesh>(null)
  useFrame((state) => {
    if (pin.current) {
      const scale = 1 + Math.sin(state.clock.elapsedTime * 4) * 0.15
      pin.current.scale.setScalar(scale)
    }
  })
  const points = route.map((point) => {
    const world = simulationToWorld(point.x, point.z)
    return new Vector3(world.x, 0.22, world.z)
  })
  if (points.length < 2) return null
  const destination = points[points.length - 1]
  return (
    <group>
      <Line points={points} color="#d8ff73" lineWidth={2.4} dashed dashSize={0.34} gapSize={0.18} />
      <mesh ref={pin} position={[destination.x, 0.44, destination.z]}>
        <sphereGeometry args={[0.24, 16, 12]} />
        <meshStandardMaterial color="#d8ff73" emissive="#b4ee5b" emissiveIntensity={1.4} />
      </mesh>
    </group>
  )
}

function SpeechPool({ time }: { time: number }) {
  const samples = [
    { x: -17, z: -7, text: 'Quarterly outlook?' },
    { x: 9, z: -4, text: 'Coffee after this?' },
    { x: -9, z: 10, text: 'Nice work, team.' },
  ]
  return (
    <group>
      {samples.map((sample, index) => (
        <Html key={sample.text} position={[sample.x, 2.2 + Math.sin(time * 0.002 + index) * 0.08, sample.z]} center distanceFactor={20}>
          <div className="speech-bubble">
            {sample.text}
            <span className="speech-dots"><i /><i /><i /></span>
          </div>
        </Html>
      ))}
    </group>
  )
}

function OfficeScene({
  simulation,
  mode,
  selectedTeam,
  selectedAgent,
  heatmap,
  editor,
  editorItems,
  quality,
  zoom,
  fitVersion,
  dragging,
  onAgentSelect,
  onTeamSelect,
  onPlaceItem,
  onEditorSelect,
  onEditorDragStart,
  onEditorMove,
  onSimulationTick,
}: OfficeWorldProps) {
  const { scene } = useThree()
  const sun = useRef<DirectionalLight>(null!)
  const tick = useRef(0)
  useEffect(() => {
    scene.background = new Color('#b8c8b8')
  }, [scene])
  useFrame((_, delta) => {
    tick.current += delta
    if (sun.current) {
      const hour = simulation.timeMinutes / 60
      sun.current.position.set(Math.cos((hour - 12) * 0.24) * 25, 28, Math.sin((hour - 12) * 0.24) * 18)
    }
  })

  const route = selectedAgent === null ? [] : simulation.getAgentRoute(selectedAgent)
  return (
    <>
      <ambientLight intensity={0.72} />
      <directionalLight ref={sun} position={[16, 24, 14]} intensity={2.15} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-far={100} shadow-camera-left={-38} shadow-camera-right={38} shadow-camera-top={28} shadow-camera-bottom={-28} />
      <Environment resolution={128}>
        <Lightformer intensity={2.1} position={[5, 5, 5]} scale={[10, 8, 1]} />
        <Lightformer intensity={1.4} position={[-5, 3, -4]} scale={[8, 6, 1]} />
        <Lightformer intensity={0.9} position={[0, -3, 4]} scale={[10, 5, 1]} />
      </Environment>
      <ContactShadows position={[0, -0.065, 0]} opacity={0.28} scale={55} blur={2.5} far={5} />
      <ProceduralFloor />
      <BorderWalls cutaway={selectedTeam !== null} />
      {DEPARTMENTS.map((department) => {
        return (
          <RoomShell
            key={department.code}
            zone={department}
            isFocused={selectedTeam === null || selectedTeam === department.code}
            occupied={countOccupants(department, simulation.agents)}
            agents={simulation.agents}
            onSelect={() => onTeamSelect(selectedTeam === department.code ? null : department.code)}
          />
        )
      })}
      {MEETING_ROOMS.map((room) => (
        <group key={room.name}>
          <RoomShell
            zone={room}
            isFocused
            occupied={countOccupants(room, simulation.agents)}
            agents={simulation.agents}
            onSelect={() => onTeamSelect(null)}
          />
          <MeetingRoomFurniture room={room} />
        </group>
      ))}
      {AMENITIES.map((amenity) => (
        <AmenityFurniture key={amenity.name} amenity={amenity} />
      ))}
      <AgentCrowd simulation={simulation} selectedAgent={selectedAgent} onSelect={onAgentSelect} onTick={onSimulationTick} />
      <SpeechPool time={tick.current * 1000} />
      {heatmap && <HeatmapLayer />}
      {selectedAgent !== null && <RouteTrace route={route} />}
      {editor && <EditorObjects items={editorItems} onSelect={onEditorSelect} onDragStart={onEditorDragStart} onMove={onEditorMove} />}
      {editor && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, -0.02, 0]}
          onPointerDown={(event) => {
            event.stopPropagation()
            onPlaceItem(event.point.x, event.point.z, event.nativeEvent.altKey)
          }}
        >
          <planeGeometry args={[FLOOR_WIDTH, FLOOR_DEPTH]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      <CameraRig mode={mode} selectedAgent={selectedAgent} simulation={simulation} zoom={zoom} fitVersion={fitVersion} dragging={dragging} />
      <Selection>
        <Select enabled>
          <DeskSet />
        </Select>
        <EffectComposer multisampling={0}>
          <N8AO aoRadius={quality === 'low' ? 0.55 : 0.85} intensity={quality === 'low' ? 0.7 : 1.25} />
          <SelectiveBloom lights={[sun]} luminanceThreshold={0.78} luminanceSmoothing={0.22} intensity={0.38} mipmapBlur />
        </EffectComposer>
      </Selection>
    </>
  )
}

export function OfficeWorld(props: OfficeWorldProps) {
  const { quality } = props
  const pixelRatio = quality === 'low' ? 1 : quality === 'medium' ? 1.4 : Math.min(window.devicePixelRatio, 2)
  return (
    <Canvas
      shadows={quality !== 'low'}
      dpr={pixelRatio}
      camera={{ position: [25, 32, 34], fov: 42, near: 0.1, far: 140 }}
      gl={{ antialias: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.12 }}
      onCreated={({ gl }) => {
        gl.toneMapping = ACESFilmicToneMapping
        gl.toneMappingExposure = 1.12
      }}
    >
      <Suspense fallback={null}>
        <OfficeScene {...props} />
      </Suspense>
    </Canvas>
  )
}
