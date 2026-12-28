import { generate, model } from '../server/model.mjs'
const result = await generate(
  'Synthetic integration check. Do not use tools. Return a JSON object with title "Probe", material "TT_OK", note "ok".',
)
if (result.material !== 'TT_OK') throw Error('Unexpected output')
console.log(model, 'structured output passed')
