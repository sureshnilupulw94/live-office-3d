import { OfficeSimulation } from './tsSimFallback'
import type { SimulationLike } from './types'

type WasmSimulationModule = {
  default: () => Promise<unknown>
  OfficeSimulation: new () => {
    agents: Float32Array
    roomOccupancy: Uint8Array
    timeMinutes: number
    step: (deltaSeconds: number) => void
    getAgentRoute: (id: number) => Float32Array
    setActivityMode: (mode: string) => void
  }
}

const wasmLoaders = import.meta.glob('./pkg/office_sim_core.js')
const wasmPath = './pkg/office_sim_core.js'

export async function createOfficeSimulation(
  fallback: SimulationLike = new OfficeSimulation(),
): Promise<SimulationLike> {
  const loadWasm = wasmLoaders[wasmPath]
  if (!loadWasm) return fallback

  try {
    const module = await loadWasm() as WasmSimulationModule
    await module.default()
    const wasmSimulation = new module.OfficeSimulation()
    const agents = wasmSimulation.agents
    const roomOccupancy = wasmSimulation.roomOccupancy
    return {
      agents,
      roomOccupancy,
      get timeMinutes() {
        return wasmSimulation.timeMinutes
      },
      set timeMinutes(value: number) {
        wasmSimulation.timeMinutes = value
      },
      step: (deltaSeconds) => {
        wasmSimulation.step(deltaSeconds)
        agents.set(wasmSimulation.agents)
        roomOccupancy.set(wasmSimulation.roomOccupancy)
      },
      getAgentRoute: (id) => {
        const flat = wasmSimulation.getAgentRoute(id)
        const points: Array<{ x: number; z: number }> = []
        for (let index = 0; index + 1 < flat.length; index += 2) {
          points.push({ x: flat[index], z: flat[index + 1] })
        }
        return points
      },
      setActivityMode: (mode) => wasmSimulation.setActivityMode(mode),
    }
  } catch (error) {
    console.warn('WASM simulation could not initialize; using the TypeScript fallback.', error)
    return fallback
  }
}
