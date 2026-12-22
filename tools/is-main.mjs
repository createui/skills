// True when `moduleUrl` is the file node was started with. Both sides are resolved to their real path:
// import.meta.url already is, argv[1] is not (on macOS /tmp is a symlink, so a plain compare was false there
// and the generators exited 0 having written nothing).
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

export function isMain(moduleUrl) {
  if (!process.argv[1]) return false
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(moduleUrl))
  } catch {
    return false
  }
}
