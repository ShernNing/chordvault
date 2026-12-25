import { describe, it, expect, vi } from 'vitest'
import { fetchYouTubeAudio } from './youtubeHelper'

const ID = 'jNQXAC9IVRw'
const answer = (title) => async () =>
  new Response('sound', { headers: { 'Content-Type': 'audio/mp4', 'X-Title': encodeURIComponent(title) } })

describe('getting audio from the YouTube helper', () => {
  it('names the file after the video', async () => {
    const fetch = vi.fn(answer('Yes & Amen / 奇异恩典'))
    const file = await fetchYouTubeAudio(ID, { fetch })
    expect(file.name).toBe('Yes & Amen - 奇异恩典.m4a')
    expect(file.type).toBe('audio/mp4')
    expect(await file.text()).toBe('sound')
    expect(fetch.mock.calls[0][0]).toBe(`http://127.0.0.1:47822/audio?v=${ID}`)
  })
  it('still names a video without a title', async () => {
    expect((await fetchYouTubeAudio(ID, { fetch: answer('') })).name).toBe('YouTube audio.m4a')
  })
  it("passes on the helper's explanation", async () => {
    const fetch = async () => Response.json({ code: 'BUSY', hint: 'Another video is still being fetched.' }, { status: 429 })
    await expect(fetchYouTubeAudio(ID, { fetch })).rejects.toThrow('Another video is still being fetched.')
  })
  it('explains when something else answers', async () => {
    const fetch = async () => new Response('<html>', { status: 500 })
    await expect(fetchYouTubeAudio(ID, { fetch })).rejects.toThrow("The YouTube helper couldn't fetch that video.")
  })
  it('says how to start it when it is not running', async () => {
    const fetch = async () => { throw new TypeError('Failed to fetch') }
    await expect(fetchYouTubeAudio(ID, { fetch })).rejects.toThrow(
      "The YouTube helper isn't running, or Chrome was not allowed to reach it. Start it with: npm run helper",
    )
  })
  it('lets a cancelled request end quietly', async () => {
    const fetch = async () => { throw new DOMException('stopped', 'AbortError') }
    await expect(fetchYouTubeAudio(ID, { fetch })).rejects.toMatchObject({ name: 'AbortError' })
  })
})
