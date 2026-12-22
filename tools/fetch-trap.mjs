// Preloaded with `node --import` by the tests: any network call from a check script fails the run loudly.
const trap = (what) => () => {
  throw new Error(`network access attempted: ${what}`)
}
globalThis.fetch = trap('fetch')
globalThis.WebSocket = trap('WebSocket')
globalThis.XMLHttpRequest = trap('XMLHttpRequest')
