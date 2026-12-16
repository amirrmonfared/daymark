import { managePairing } from '../storage/sessions.ts'
import { dataDir } from '../config.ts'

process.umask(0o077)
const code = managePairing(dataDir(process.env), process.argv.includes('--revoke'))
if (code) {
  console.log('Enter this code in your local Daymark browser within five minutes. Keep it private.')
  console.log(code)
} else {
  console.log('All paired browsers have been signed out.')
}
