export type SimulationLike = {
  agents: Float32Array
  roomOccupancy: Uint8Array
  timeMinutes: number
  step: (deltaSeconds: number) => void
  getAgentRoute: (id: number) => Array<{ x: number; z: number }>
  setActivityMode: (mode: string) => void
}
