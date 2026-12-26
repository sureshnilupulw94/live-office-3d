import { mkdir, readdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const sourceDir = 'raw-models'
const outputDir = 'public/models'
const files = (await readdir(sourceDir)).filter((file) => file.toLowerCase().endsWith('.glb'))

await mkdir(outputDir, { recursive: true })

for (const file of files) {
  const result = spawnSync(
    'gltf-transform',
    [
      'optimize',
      join(sourceDir, file),
      join(outputDir, file),
      '--compress',
      'draco',
      '--texture-compress',
      'webp',
      '--texture-size',
      '1024',
    ],
    { stdio: 'inherit' },
  )

  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`gltf-transform failed for ${file} with status ${result.status}`)
  }
}

console.log(`Optimized ${files.length} GLB model${files.length === 1 ? '' : 's'} into ${outputDir}`)
