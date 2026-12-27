// Checks every shape the app can show, on the shapes page and in songs: right
// notes, playable stretch and fingers, string order, no duplicates.
//   node scripts/verify-voicings.mjs
import { auditShapes } from '../src/lib/voicings/shapeAudit.js'

const { checked, problems } = auditShapes()
for (const p of problems) console.log(p)
console.log(`${checked} shapes checked, ${problems.length} problems`)
process.exitCode = problems.length ? 1 : 0
