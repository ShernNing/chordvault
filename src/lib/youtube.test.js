import { describe, it, expect } from 'vitest'
import { youTubeErrorText, youTubeId } from './youtube'

const id = 'jNQXAC9IVRw'

describe('YouTube links', () => {
  it('finds the video in every kind of YouTube link', () => {
    for (const url of [
      `https://www.youtube.com/watch?v=${id}&list=RD123&t=30`,
      `https://youtu.be/${id}?si=abc`,
      `https://m.youtube.com/watch?v=${id}`,
      `https://music.youtube.com/watch?v=${id}`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/live/${id}`,
      `youtube.com/watch?v=${id}`,
    ]) expect(youTubeId(url), url).toBe(id)
  })
  it('ignores everything else', () => {
    for (const url of [
      null, '', 'https://open.spotify.com/track/1', `https://notyoutube.com/watch?v=${id}`,
      `https://youtube.com.evil.test/watch?v=${id}`,
      'https://youtube.com/watch?v=short', 'https://youtube.com/@channel',
    ]) expect(youTubeId(url), String(url)).toBeNull()
  })
  it('says why a video will not play', () => {
    expect(youTubeErrorText(100)).toBe('This video is private or was removed.')
    expect(youTubeErrorText(101)).toBe("This video can't be played inside other sites.")
    expect(youTubeErrorText(150)).toBe(youTubeErrorText(101))
    expect(youTubeErrorText(5)).toBe("YouTube couldn't play this video here.")
  })
})
