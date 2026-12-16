import { Access, configuration } from './config.ts'
import { serve } from './http.ts'

process.umask(0o077)
const options = configuration(process.env)
const app = await serve(options)
console.log('Daymark · private calendar ' + app.ownerOrigin)
if (options.access === Access.Paired) console.log('Run npm run pair to connect a browser.')
console.log('Guest links · ' + (options.publicOrigin || app.guestOrigin))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void app.close())
