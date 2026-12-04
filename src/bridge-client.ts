import { readFile } from 'node:fs/promises'
import { request } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Finds the running Fossick app and calls its local bridge
// (app/src/main/claude-bridge.ts). The app writes claude-bridge.json into its
// data folder while "Let Claude search Fossick" is on; the file names the port
// and the token. It is re-read on every call, so an app restart (new port, new
// token) needs no restart here.

export const INFO_FILE = 'claude-bridge.json'

export const MSG_OFF =
  'Fossick is not letting Claude search right now. Open the Fossick app, then turn on Settings → Preferences → Claude → "Let Claude search Fossick". Fossick must be installed and running.'
export const MSG_NOT_RUNNING = 'Fossick is not running. Open the Fossick app and try again.'
export const MSG_LICENSE = 'Fossick needs you signed in, with a free trial or a licence. Open the Fossick app to sign in or buy, then try again.'

/** A failure worded for the person, shown by Claude as-is. */
export class FossickError extends Error {}

/** Fossick's data folder (Electron userData for productName "Fossick"). FOSSICK_DATA_DIR overrides it (dev builds use another name). */
export function dataDir(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, home = homedir()): string {
  if (env.FOSSICK_DATA_DIR) return env.FOSSICK_DATA_DIR
  if (platform === 'win32') return join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'Fossick')
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', 'Fossick')
  return join(env.XDG_CONFIG_HOME || join(home, '.config'), 'Fossick')
}

interface Info {
  port: number
  token: string
}

async function readInfo(dir: string): Promise<Info> {
  let raw: string
  try {
    raw = await readFile(join(dir, INFO_FILE), 'utf8')
  } catch {
    throw new FossickError(MSG_OFF)
  }
  try {
    const info = JSON.parse(raw) as Partial<Info>
    if (typeof info.port === 'number' && typeof info.token === 'string') return { port: info.port, token: info.token }
  } catch {
    /* fall through */
  }
  throw new FossickError(MSG_OFF)
}

function post(info: Info, action: string, body: unknown, timeoutMs: number): Promise<{ status: number; json: any }> {
  const data = JSON.stringify(body)
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: info.port,
        path: `/v1/${action}`,
        method: 'POST',
        headers: { authorization: `Bearer ${info.token}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) },
        timeout: timeoutMs,
      },
      (res) => {
        let text = ''
        res.setEncoding('utf8')
        res.on('data', (c: string) => (text += c))
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null })
          } catch {
            resolve({ status: res.statusCode ?? 0, json: null })
          }
        })
      },
    )
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
    req.end(data)
  })
}

export async function callFossick(action: string, body: object = {}, opts: { dir?: string; timeoutMs?: number } = {}): Promise<unknown> {
  const info = await readInfo(opts.dir ?? dataDir())
  let reply: { status: number; json: any }
  try {
    reply = await post(info, action, body, opts.timeoutMs ?? 30_000)
  } catch (e) {
    if ((e as Error).message === 'timeout') throw new FossickError('Fossick took too long to answer. Try again in a moment.')
    // A port nobody listens on: the app quit or crashed without cleaning up.
    throw new FossickError(MSG_NOT_RUNNING)
  }
  if (reply.status === 200) return reply.json?.result ?? null
  const code = reply.json?.error
  if (code === 'LICENSE_REQUIRED') throw new FossickError(MSG_LICENSE)
  // The token in the file no longer matches: the app restarted between reading the file and calling.
  if (reply.status === 401) throw new FossickError('Fossick restarted. Try again.')
  if (code === 'BAD_REQUEST') throw new FossickError(`Fossick could not use that request: ${reply.json?.message ?? 'bad input'}.`)
  throw new FossickError(`Fossick could not do that (${code ?? `HTTP ${reply.status}`}).`)
}
