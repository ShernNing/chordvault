// Fetches the sound of a YouTube video for ChordVault, on this Mac only.
// One file, no packages: install.sh copies it on its own. See README.md.
import { execFile } from 'node:child_process'
import { createReadStream, existsSync, realpathSync } from 'node:fs'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const VERSION = '1'
const PORT = 47822
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`]
const ORIGINS = [
  'https://chordvault-ten.vercel.app',
  ...[5173, 5180].flatMap((port) => [`http://localhost:${port}`, `http://127.0.0.1:${port}`]),
]
const MAX_SECONDS = 20 * 60

// ── Failures, as { code, hint } ──
const STATUS = { FORBIDDEN: 403, NOT_FOUND: 404, BAD_ID: 400, BUSY: 429, TOO_LONG: 422, NO_YTDLP: 500 }
const HINT = {
  FORBIDDEN: 'Only ChordVault can use this helper.',
  NOT_FOUND: 'There is nothing here.',
  BAD_ID: 'That is not a YouTube video.',
  BUSY: 'Another video is still being fetched. Try again when it is done.',
  TOO_LONG: 'Only videos up to 20 minutes work, and no live streams.',
  NO_YTDLP: 'yt-dlp is not installed. Install it with: brew install yt-dlp',
  UNAVAILABLE: 'This video is private, removed, age-restricted or not available in your country.',
  BOT_CHECK: 'YouTube asked for proof that this is not a robot. Try again in a few minutes.',
  FORMAT: "YouTube didn't offer sound that can be fetched for this video.",
  RATE_LIMIT: 'YouTube says there were too many requests. Try again in a few minutes.',
  TIMEOUT: 'That took too long. Try again.',
  UNKNOWN: "The video couldn't be fetched. Check the internet connection and try again.",
}
// First match wins. Asking for your age reads like the robot check, so it comes first.
const PATTERNS = [
  [/confirm your age|age.restricted|private video|video (is )?(unavailable|not available)|has been removed|account.*terminated|who has blocked it|not available in your country/i, 'UNAVAILABLE'],
  [/sign in to confirm|not a bot/i, 'BOT_CHECK'],
  [/requested format is not available|no video formats|unable to extract|drm/i, 'FORMAT'],
  [/http error 429|too many requests|rate.?limit/i, 'RATE_LIMIT'],
  [/timed out|timeout/i, 'TIMEOUT'],
]

export function classifyYtError(stderr = '') {
  const code = PATTERNS.find(([re]) => re.test(stderr))?.[1] || 'UNKNOWN'
  return { code, hint: HINT[code] }
}

const fail = (code, hint = HINT[code]) => Object.assign(new Error(code), { code, hint })

// ── yt-dlp ──
/** yt-dlp versions are dates; YouTube changes often enough that a month is old. */
export function isStale(version, today = new Date()) {
  const [y, m, d] = String(version || '').split('.').map(Number)
  return !!d && today - Date.UTC(y, m - 1, d) > 30 * 24 * 60 * 60 * 1000
}

export const ytDlpArgs = (id, dir) => [
  '--ignore-config',
  '--no-playlist',
  '--js-runtimes', 'node',
  '--remote-components', 'ejs:github',
  '--match-filter', `!is_live & duration <= ${MAX_SECONDS}`,
  '-f', 'bestaudio[ext=m4a]',
  '--encoding', 'utf-8',
  '--print', 'after_move:%(title)s',
  '-P', dir,
  '-o', 'audio.%(ext)s',
  `https://www.youtube.com/watch?v=${id}`,
]

// Homebrew's first: an older pip copy can come earlier on PATH.
const findYtDlp = () =>
  ['/opt/homebrew/bin', '/usr/local/bin', ...(process.env.PATH || '').split(delimiter)]
    .map((dir) => join(dir, 'yt-dlp'))
    .find((path) => existsSync(path))

// Started at login, a program gets almost no PATH and no language setting.
const env = {
  ...process.env,
  PATH: [dirname(process.execPath), '/opt/homebrew/bin', '/usr/local/bin', process.env.PATH || '/usr/bin:/bin'].join(delimiter),
  LC_ALL: 'en_US.UTF-8',
}

const exec = (file, args, options) =>
  new Promise((resolve, reject) => {
    execFile(file, args, { env, ...options }, (error, stdout, stderr) =>
      error ? reject(Object.assign(error, { stderr })) : resolve(stdout.trim()),
    )
  })

const versionOf = (bin) => exec(bin, ['--version'], { timeout: 20_000 }).catch(() => null)

/** Makes `run(id, { signal })` → { path, title, dir }. The caller deletes `dir`. */
export function createRunner({ find = findYtDlp, temp = tmpdir(), today = () => new Date(), timeout = 120_000 } = {}) {
  return async function run(id, { signal }) {
    const bin = find()
    if (!bin) throw fail('NO_YTDLP')
    const dir = await mkdtemp(join(temp, 'chordvault-'))
    try {
      const title = await exec(bin, ytDlpArgs(id, dir), { signal, timeout })
      const path = join(dir, 'audio.m4a')
      if (!existsSync(path)) throw fail('TOO_LONG') // skipped by the filter, which isn't an error
      return { path, title, dir }
    } catch (e) {
      await rm(dir, { recursive: true, force: true })
      if (e.hint || signal.aborted) throw e
      const { code, hint } = e.killed ? { code: 'TIMEOUT', hint: HINT.TIMEOUT } : classifyYtError(e.stderr)
      const old = isStale(await versionOf(bin), today())
      throw fail(code, old ? `${hint} yt-dlp is over a month old. Update it with: brew upgrade yt-dlp` : hint)
    }
  }
}

// ── Server ──
const ownVersion = async () => {
  const bin = findYtDlp()
  return bin ? versionOf(bin) : null
}

export function createHelper({ run = createRunner(), origins = ORIGINS, version = ownVersion } = {}) {
  let busy = false

  const json = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  const refuse = (res, { code, hint }) => json(res, STATUS[code] || 502, { code, hint })

  async function sendAudio(id, res) {
    if (busy) return refuse(res, fail('BUSY'))
    busy = true
    const stop = new AbortController()
    res.on('close', () => stop.abort())
    let files
    try {
      files = await run(id, { signal: stop.signal })
      if (stop.signal.aborted) return undefined
      const { size } = await stat(files.path)
      res.writeHead(200, {
        'Content-Type': 'audio/mp4',
        'Content-Length': size,
        'X-Title': encodeURIComponent(files.title.toWellFormed()),
      })
      await pipeline(createReadStream(files.path), res)
    } catch (e) {
      if (stop.signal.aborted || res.headersSent) res.destroy()
      else refuse(res, e.hint ? e : fail('UNKNOWN'))
    } finally {
      busy = false
      if (files) await rm(files.dir, { recursive: true, force: true })
    }
    return undefined
  }

  return http.createServer(async (req, res) => {
    const { origin, host } = req.headers
    // Origin keeps other websites out; Host stops one posing as this address.
    if (!origins.includes(origin) || !HOSTS.includes(host)) return refuse(res, fail('FORBIDDEN'))
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Expose-Headers', 'X-Title')
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET',
        'Access-Control-Allow-Private-Network': 'true',
      })
      return res.end()
    }
    const url = new URL(req.url, 'http://helper')
    if (req.method === 'GET' && url.pathname === '/health') {
      return json(res, 200, { ok: true, helper: VERSION, ytDlp: await version() })
    }
    if (req.method === 'GET' && url.pathname === '/audio') {
      const id = url.searchParams.get('v') || ''
      return /^[\w-]{11}$/.test(id) ? sendAudio(id, res) : refuse(res, fail('BAD_ID'))
    }
    return refuse(res, fail('NOT_FOUND'))
  })
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createHelper()
    .on('error', (e) => {
      console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is taken. Is the helper already running?` : e.message)
      process.exit(1)
    })
    .listen(PORT, '127.0.0.1', () => console.log(`ChordVault YouTube helper is ready on 127.0.0.1:${PORT}`))
}
