import { cp, mkdir } from 'node:fs/promises'

const source = 'node_modules/three/examples/jsm/libs/draco'
const destination = 'public/draco'
await mkdir(destination, { recursive: true })

for (const file of ['draco_decoder.wasm', 'draco_wasm_wrapper.js', 'draco_decoder.js']) {
  await cp(`${source}/${file}`, `${destination}/${file}`)
}

console.log('Copied local Draco decoders into public/draco')
