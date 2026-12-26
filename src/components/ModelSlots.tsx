import { Component, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { useGLTF } from '@react-three/drei'
import { Box3, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Material } from 'three'
import type { DeskSpot } from '../data/office'

useGLTF.setDecoderPath('/draco/')

type AssetPosition = {
  x: number
  y: number
  z: number
  yaw: number
  scale?: number
}

type ModelErrorBoundaryProps = {
  children: ReactNode
  fallback: ReactNode
}

type ModelErrorBoundaryState = {
  failed: boolean
}

export class ModelErrorBoundary extends Component<ModelErrorBoundaryProps, ModelErrorBoundaryState> {
  state: ModelErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): ModelErrorBoundaryState {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function InstancedModel({
  url,
  positions,
  targetSize,
}: {
  url: string
  positions: AssetPosition[]
  targetSize: number
}) {
  const { scene } = useGLTF(url)
  const parts = useMemo(() => {
    scene.updateMatrixWorld(true)
    const bounds = new Vector3()
    const box = new Box3().setFromObject(scene)
    box.getSize(bounds)
    const center = box.getCenter(new Vector3())
    const factor = targetSize / Math.max(bounds.x, bounds.z, 0.001)
    const normalize = new Matrix4()
      .makeScale(factor, factor, factor)
      .multiply(new Matrix4().makeTranslation(-center.x, -box.min.y, -center.z))
    const models: Array<{ geometry: Mesh['geometry']; material: Material; matrix: Matrix4 }> = []
    scene.traverse((object) => {
      if (!(object instanceof Mesh)) return
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of materials) {
        if (Array.isArray(object.material)) continue
        models.push({
          geometry: object.geometry,
          material,
          matrix: normalize.clone().multiply(object.matrixWorld),
        })
      }
    })
    return models
  }, [scene, targetSize])

  return (
    <>
      {parts.map((part, index) => (
        <ModelPart key={`${url}-${index}`} part={part} positions={positions} />
      ))}
    </>
  )
}

function ModelPart({
  part,
  positions,
}: {
  part: { geometry: Mesh['geometry']; material: Material; matrix: Matrix4 }
  positions: AssetPosition[]
}) {
  const mesh = useRef<InstancedMesh>(null)

  useLayoutEffect(() => {
    const instance = mesh.current
    if (!instance) return
    const transform = new Matrix4()
    const position = new Vector3()
    const rotation = new Quaternion()
    const scale = new Vector3()
    positions.forEach((item, index) => {
      position.set(item.x, item.y, item.z)
      rotation.setFromAxisAngle(new Vector3(0, 1, 0), item.yaw)
      const size = item.scale ?? 1
      scale.setScalar(size)
      transform.compose(position, rotation, scale).multiply(part.matrix)
      instance.setMatrixAt(index, transform)
    })
    instance.instanceMatrix.needsUpdate = true
  }, [part.matrix, positions])

  return (
    <instancedMesh
      ref={mesh}
      args={[part.geometry, part.material, Math.max(positions.length, 1)]}
      castShadow
      receiveShadow
    />
  )
}

function ProceduralFallback({
  positions,
  kind,
}: {
  positions: AssetPosition[]
  kind: 'desk' | 'chair' | 'monitor' | 'printer' | 'plant'
}) {
  return (
    <group>
      {positions.map((item, index) => (
        <group key={`${kind}-${index}`} position={[item.x, item.y, item.z]} rotation={[0, item.yaw, 0]}>
          {kind === 'desk' && (
            <>
              <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
                <boxGeometry args={[1.05, 0.07, 0.66]} />
                <meshStandardMaterial color="#9b7854" roughness={0.58} />
              </mesh>
              <mesh position={[-0.42, 0.35, -0.23]}>
                <boxGeometry args={[0.055, 0.7, 0.055]} />
                <meshStandardMaterial color="#4b5048" metalness={0.5} roughness={0.35} />
              </mesh>
              <mesh position={[0.42, 0.35, 0.23]}>
                <boxGeometry args={[0.055, 0.7, 0.055]} />
                <meshStandardMaterial color="#4b5048" metalness={0.5} roughness={0.35} />
              </mesh>
            </>
          )}
          {kind === 'chair' && (
            <>
              <mesh position={[0, 0.55, 0]} castShadow>
                <boxGeometry args={[0.48, 0.12, 0.46]} />
                <meshStandardMaterial color="#4f645b" roughness={0.72} />
              </mesh>
              <mesh position={[0, 0.89, -0.19]} castShadow>
                <boxGeometry args={[0.43, 0.62, 0.09]} />
                <meshStandardMaterial color="#52675d" roughness={0.75} />
              </mesh>
              <mesh position={[0, 0.28, 0]}>
                <cylinderGeometry args={[0.035, 0.035, 0.48, 8]} />
                <meshStandardMaterial color="#424a46" metalness={0.6} roughness={0.3} />
              </mesh>
            </>
          )}
          {kind === 'monitor' && (
            <>
              <mesh position={[0, 1.05, -0.17]} castShadow>
                <boxGeometry args={[0.72, 0.42, 0.055]} />
                <meshStandardMaterial color="#202a27" metalness={0.45} roughness={0.25} />
              </mesh>
              <mesh position={[0, 1.06, -0.137]}>
                <planeGeometry args={[0.66, 0.35]} />
                <meshStandardMaterial color="#9edac1" emissive="#4c9b79" emissiveIntensity={0.42} />
              </mesh>
            </>
          )}
          {kind === 'printer' && (
            <mesh position={[0, 0.48, 0]} castShadow>
              <boxGeometry args={[0.72, 0.86, 0.62]} />
              <meshStandardMaterial color="#e4e1d8" roughness={0.5} />
            </mesh>
          )}
          {kind === 'plant' && (
            <>
              <mesh position={[0, 0.24, 0]} castShadow>
                <cylinderGeometry args={[0.2, 0.16, 0.38, 12]} />
                <meshStandardMaterial color="#8b6848" roughness={0.82} />
              </mesh>
              {[0, 1, 2, 3, 4].map((leaf) => (
                <mesh key={leaf} position={[Math.cos(leaf * 1.25) * 0.16, 0.73 + (leaf % 2) * 0.12, Math.sin(leaf * 1.25) * 0.16]} rotation={[0.45, leaf, 0.6]}>
                  <capsuleGeometry args={[0.09, 0.5, 4, 7]} />
                  <meshStandardMaterial color="#608465" roughness={0.85} />
                </mesh>
              ))}
            </>
          )}
        </group>
      ))}
    </group>
  )
}

export function ModelInstances({
  file,
  positions,
  targetSize,
  kind,
}: {
  file: string
  positions: AssetPosition[]
  targetSize: number
  kind: 'desk' | 'chair' | 'monitor' | 'printer' | 'plant'
}) {
  const fallback = <ProceduralFallback positions={positions} kind={kind} />
  return (
    <ModelErrorBoundary key={file} fallback={fallback}>
      <InstancedModel url={`/models/${file}`} positions={positions} targetSize={targetSize} />
    </ModelErrorBoundary>
  )
}

export function deskSpotToAsset(spot: DeskSpot, offset: [number, number, number] = [0, 0, 0]): AssetPosition {
  return {
    x: spot.x + offset[0],
    y: offset[1],
    z: spot.z + offset[2],
    yaw: spot.yaw,
  }
}
