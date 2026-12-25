import { afterEach, describe, expect, it, vi } from 'vitest'
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classifyYtError, createHelper, createRunner, exec, isStale, ytDlpArgs, ytDlpCommands, ytDlpPlaces } from './server.js'

const WINDOWS = process.platform === 'win32'

const ORIGIN = 'https://chordvault-ten.vercel.app'
const HOST = '127.0.0.1:47822'
const ID = 'jNQXAC9IVRw'
const TITLE = 'Yes & Amen – 奇异恩典'
const open = []

afterEach(() => { for (const s of open.splice(0)) { s.closeAllConnections(); s.close() } })

function fakeFolder(bytes = 'sound') {
  const dir = mkdtempSync(join(tmpdir(), 'cv-helper-test-'))
  const path = join(dir, 'audio.m4a')
  writeFileSync(path, bytes)
  return { dir, path, title: TITLE }
}

async function helper(run = vi.fn(async () => fakeFolder()), options = {}) {
  const server = createHelper({ run, origins: [ORIGIN], version: async () => '2026.12.01', ...options })
  open.push(server)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const ask = (path, { headers = {}, method = 'GET' } = {}) => {
    let req
    const answer = new Promise((resolve, reject) => {
      req = http.request(
        { port: server.address().port, host: '127.0.0.1', path, method, headers: { Host: HOST, Origin: ORIGIN, ...headers } },
        (res) => {
          const chunks = []
          res.on('data', (c) => chunks.push(c))
          res.on('end', () => {
            const body = Buffer.concat(chunks).toString()
            resolve({ status: res.statusCode, headers: res.headers, body, json: () => JSON.parse(body) })
          })
          res.on('error', reject)
        },
      )
      req.on('error', reject)
      req.end()
    })
    answer.catch(() => {}) // some tests hang up on purpose
    return Object.assign(answer, { hangUp: () => req.destroy() })
  }
  return { ask, run }
}

const failure = (code) => Object.assign(new Error(code), { code, hint: 'why' })

describe('who the helper answers', () => {
  it('refuses other websites, no website, and other host names', async () => {
    const { ask, run } = await helper()
    for (const headers of [
      { Origin: 'https://evil.test' }, { Origin: 'null' }, { Origin: '' }, { Host: 'evil.test:47822' }, { Host: '127.0.0.1' },
    ]) {
      for (const path of [`/audio?v=${ID}`, '/health']) {
        const res = await ask(path, { headers })
        expect(res.status, JSON.stringify(headers)).toBe(403)
        expect(res.json().code).toBe('FORBIDDEN')
        expect(res.headers['access-control-allow-origin']).toBeUndefined()
      }
    }
    expect(run).not.toHaveBeenCalled()
  })

  it('accepts only a video id', async () => {
    const { ask, run } = await helper()
    for (const v of ['', 'short', `${ID}x`, '--exec=rm', encodeURIComponent('https://youtu.be/x')]) {
      const res = await ask(`/audio?v=${v}`)
      expect([res.status, res.json().code], v).toEqual([400, 'BAD_ID'])
    }
    expect(run).not.toHaveBeenCalled()
  })

  it("answers Chrome's question before it lets a website reach this Mac", async () => {
    const { ask } = await helper()
    const res = await ask(`/audio?v=${ID}`, { method: 'OPTIONS' })
    expect(res.status).toBe(204)
    expect(res.headers['access-control-allow-private-network']).toBe('true')
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN)
    expect((await ask('/audio', { method: 'OPTIONS', headers: { Origin: 'https://evil.test' } })).status).toBe(403)
  })
})

describe('fetching sound', () => {
  it('sends the audio and its title, then clears up', async () => {
    const files = fakeFolder('the bytes')
    const { ask } = await helper(async () => files)
    const res = await ask(`/audio?v=${ID}`)
    expect([res.status, res.headers['content-type'], res.body]).toEqual([200, 'audio/mp4', 'the bytes'])
    expect(decodeURIComponent(res.headers['x-title'])).toBe(TITLE)
    expect(res.headers['access-control-expose-headers']).toContain('X-Title')
    await vi.waitFor(() => expect(existsSync(files.dir)).toBe(false))
  })

  it('does one download at a time', async () => {
    let finish
    const { ask } = await helper(() => new Promise((r) => { finish = () => r(fakeFolder()) }))
    const first = ask(`/audio?v=${ID}`)
    await vi.waitFor(() => expect(finish).toBeTruthy())
    const second = await ask(`/audio?v=${ID}`)
    expect([second.status, second.json().code]).toEqual([429, 'BUSY'])
    finish()
    expect((await first).status).toBe(200)
    await vi.waitFor(async () => {
      const third = ask(`/audio?v=${ID}`)
      setTimeout(() => finish(), 20)
      expect((await third).status).toBe(200)
    })
  })

  it('stops the download when the page hangs up', async () => {
    let signal
    let files
    const run = vi.fn((_id, options) => {
      signal = options.signal
      return new Promise((resolve) => signal.addEventListener('abort', () => resolve(files = fakeFolder())))
    })
    const { ask } = await helper(run)
    const asked = ask(`/audio?v=${ID}`)
    await vi.waitFor(() => expect(run).toHaveBeenCalled())
    asked.hangUp()
    await vi.waitFor(() => expect(signal.aborted).toBe(true))
    await vi.waitFor(() => expect(files && existsSync(files.dir)).toBe(false))
    expect((await ask('/health')).status).toBe(200)
  })

  it('says what went wrong', async () => {
    for (const [code, status] of [
      ['TOO_LONG', 422], ['NO_YTDLP', 500], ['BOT_CHECK', 502], ['UNAVAILABLE', 502],
      ['RATE_LIMIT', 502], ['FORMAT', 502], ['TIMEOUT', 502], ['UNKNOWN', 502],
    ]) {
      const { ask } = await helper(async () => { throw failure(code) })
      const res = await ask(`/audio?v=${ID}`)
      expect([res.status, res.json()]).toEqual([status, { code, hint: 'why' }])
      expect(res.headers['access-control-allow-origin']).toBe(ORIGIN)
    }
  })

  it('reports its versions', async () => {
    const { ask } = await helper()
    expect((await ask('/health')).json()).toEqual({ ok: true, helper: expect.any(String), ytDlp: '2026.12.01' })
  })
})

describe('yt-dlp', () => {
  it('is asked for one m4a, without cookies or outside settings', () => {
    const args = ytDlpArgs(ID, '/tmp/x')
    for (const a of ['--ignore-config', '--no-playlist', 'bestaudio[ext=m4a]']) expect(args).toContain(a)
    expect(args.join(' ')).not.toMatch(/--cookies|--proxy/)
    expect(args.at(-1)).toBe(`https://www.youtube.com/watch?v=${ID}`)
    // An id may start with a dash; it must never read as an option.
    expect(ytDlpArgs('-abcdefghij', '/tmp/x').at(-1)).toBe('https://www.youtube.com/watch?v=-abcdefghij')
  })

  it('has its failures explained, without advice that no longer applies', () => {
    for (const [text, code] of [
      ["ERROR: [youtube] Sign in to confirm you're not a bot", 'BOT_CHECK'],
      ['ERROR: Private video', 'UNAVAILABLE'],
      ['Video unavailable: This video has been removed', 'UNAVAILABLE'],
      ['ERROR: [youtube] aaaaaaaaaaa: This video is unavailable', 'UNAVAILABLE'],
      ['ERROR: [youtube] x: This video is not available', 'UNAVAILABLE'],
      ['Sign in to confirm your age. This video may be inappropriate for some users.', 'UNAVAILABLE'],
      ['HTTP Error 429', 'RATE_LIMIT'],
      ['Requested format is not available', 'FORMAT'],
      ['some unrecognized failure', 'UNKNOWN'],
    ]) {
      const r = classifyYtError(text)
      expect(r.code, text).toBe(code)
      expect(r.hint).toMatch(/\.$/)
      expect(r.hint).not.toMatch(/cookie|proxy|desktop/i)
    }
  })

  it('counts as old after 30 days', () => {
    const today = new Date('2026-12-26')
    expect(isStale('2026.10.26', today)).toBe(true)
    expect(isStale('2026.12.01', today)).toBe(false)
    expect(isStale(null, today)).toBe(false)
  })
})

describe('finding yt-dlp', () => {
  it("looks in Homebrew's folders first on a Mac", () => {
    expect(ytDlpPlaces('darwin', { PATH: '/pip/bin:/usr/bin' })).toEqual([
      '/opt/homebrew/bin/yt-dlp', '/usr/local/bin/yt-dlp', '/pip/bin/yt-dlp', '/usr/bin/yt-dlp',
    ])
  })
  it("looks where winget and Scoop put it on Windows, even before PATH knows", () => {
    const places = ytDlpPlaces('win32', {
      LOCALAPPDATA: 'C:\\Users\\Jo\\AppData\\Local', USERPROFILE: 'C:\\Users\\Jo', PATH: 'C:\\Tools;;D:\\bin',
    })
    expect(places[0]).toBe('C:\\Users\\Jo\\AppData\\Local\\Microsoft\\WinGet\\Links\\yt-dlp.exe')
    expect(places).toContain('C:\\Users\\Jo\\scoop\\shims\\yt-dlp.exe')
    expect(places.slice(-2)).toEqual(['C:\\Tools\\yt-dlp.exe', 'D:\\bin\\yt-dlp.exe'])
  })
  it('never looks in the folder it happens to be started from', () => {
    for (const p of ytDlpPlaces('win32', { PATH: ';' })) expect(p).toMatch(/^[A-Z]:\\/)
    for (const p of ytDlpPlaces('darwin', { PATH: ':' })) expect(p).toMatch(/^\//)
  })
  it('gives the install command for the computer it runs on', () => {
    expect(ytDlpCommands('darwin')).toEqual({ install: 'brew install yt-dlp', update: 'brew upgrade yt-dlp' })
    expect(ytDlpCommands('win32')).toEqual({ install: 'winget install yt-dlp.yt-dlp', update: 'winget upgrade yt-dlp.yt-dlp' })
  })
})

describe('stopping a program', () => {
  const node = (code, options) => exec(process.execPath, ['-e', code], options)

  it('hands back what it printed', async () => {
    expect(await node('console.log("hi")')).toBe('hi')
  })
  it('ends it when told to, or when it takes too long', async () => {
    const stop = new AbortController()
    const going = node('setTimeout(() => {}, 20000)', { signal: stop.signal })
    setTimeout(() => stop.abort(), 100)
    await expect(going).rejects.toMatchObject({ late: false })
    await expect(node('setTimeout(() => {}, 20000)', { timeout: 200 })).rejects.toMatchObject({ late: true })
    await expect(node('console.log("hi")', { signal: stop.signal })).rejects.toBeTruthy()
  })
  // yt-dlp.exe unpacks itself and starts a second program that does the work.
  it.runIf(WINDOWS)('ends the programs it started too', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cv-tree-')), 'pid')
    const inner = `require('fs').writeFileSync(${JSON.stringify(file)}, String(process.pid)); setTimeout(() => {}, 20000)`
    const stop = new AbortController()
    const going = node(`require('child_process').spawnSync(process.execPath, ['-e', ${JSON.stringify(inner)}])`, { signal: stop.signal })
    going.catch(() => {})
    await vi.waitFor(() => expect(existsSync(file) && readFileSync(file, 'utf8')).toBeTruthy(), 5000)
    stop.abort()
    await expect(going).rejects.toBeTruthy()
    await vi.waitFor(() => expect(() => process.kill(Number(readFileSync(file, 'utf8')), 0)).toThrow(), 5000)
  })
})

// The stand-in is a shell script, which Windows can't run.
describe.skipIf(WINDOWS)('running yt-dlp for real', () => {
  const here = mkdtempSync(join(tmpdir(), 'cv-fake-ytdlp-'))
  const temp = mkdtempSync(join(tmpdir(), 'cv-fake-temp-'))
  afterEach(() => { for (const f of readdirSync(temp)) rmSync(join(temp, f), { recursive: true }) })
  // A stand-in yt-dlp: `$OUT` is the folder it was told to write to.
  const standIn = (body, version = '2026.12.01') => {
    const bin = join(here, `yt-dlp-${Math.random().toString(36).slice(2)}`)
    writeFileSync(bin, `#!/bin/sh
[ "$1" = "--version" ] && { echo ${version}; exit 0; }
while [ $# -gt 0 ]; do [ "$1" = "-P" ] && OUT="$2"; shift; done
${body}
`)
    chmodSync(bin, 0o755)
    return createRunner({ find: () => bin, temp, today: () => new Date('2026-12-26'), timeout: 1500 })
  }
  const go = (run, signal = new AbortController().signal) => run(ID, { signal })

  it('hands back the file and title', async () => {
    const got = await go(standIn(`printf sound > "$OUT/audio.m4a"; echo '${TITLE}'`))
    expect([readFileSync(got.path, 'utf8'), got.title]).toEqual(['sound', TITLE])
  })
  it('knows a skipped video was too long', async () => {
    await expect(go(standIn('exit 0'))).rejects.toMatchObject({ code: 'TOO_LONG' })
    expect(readdirSync(temp)).toEqual([])
  })
  it('explains a failure, and suggests updating when old', async () => {
    const body = `echo "ERROR: Sign in to confirm you're not a bot" >&2; exit 1`
    await expect(go(standIn(body))).rejects.toMatchObject({ code: 'BOT_CHECK', hint: expect.not.stringContaining('brew') })
    await expect(go(standIn(body, '2026.06.09'))).rejects.toMatchObject({
      hint: expect.stringMatching(/Update it with: brew upgrade yt-dlp$/),
    })
    expect(readdirSync(temp)).toEqual([])
  })
  it('gives up when it takes too long', async () => {
    await expect(go(standIn('exec sleep 20'))).rejects.toMatchObject({ code: 'TIMEOUT' })
    expect(readdirSync(temp)).toEqual([])
  })
  it('stops and clears up when told to', async () => {
    const stop = new AbortController()
    const going = go(standIn('printf part > "$OUT/audio.m4a.part"; exec sleep 20'), stop.signal)
    await vi.waitFor(() => expect(readdirSync(temp).length).toBe(1))
    stop.abort()
    await expect(going).rejects.toBeTruthy()
    expect(readdirSync(temp)).toEqual([])
  })
  it('says when yt-dlp is missing', async () => {
    await expect(go(createRunner({ find: () => null, temp }))).rejects.toMatchObject({ code: 'NO_YTDLP' })
  })
})
