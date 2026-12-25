// Name the song in a short microphone clip, via AudD (https://docs.audd.io).
// The API key stays server-side: supabase secrets set AUDD_API_TOKEN=...
import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const MAX_BYTES = 2_000_000 // ~10 s clip is a few hundred KB

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  const authorization = req.headers.get('Authorization')
  if (!authorization) return json({ code: 'unauthorized' }, 401)
  const token = Deno.env.get('AUDD_API_TOKEN')
  if (!token) return json({ code: 'not_configured' }, 503)
  if (Number(req.headers.get('Content-Length') ?? 0) > MAX_BYTES + 10_000) {
    return json({ code: 'too_large' }, 413)
  }

  try {
    const clip = (await req.formData()).get('audio')
    if (!(clip instanceof File) || !clip.size) return json({ code: 'no_audio' }, 400)
    if (clip.size > MAX_BYTES) return json({ code: 'too_large' }, 413)

    // Runs as the caller: rejects anonymous callers and enforces the daily cap
    // before any paid request is made.
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authorization } } },
    )
    const { data: allowed, error } = await supabase.rpc('claim_identify_request')
    if (error) {
      console.error('claim_identify_request failed:', error)
      return json({ code: error.code === '42501' ? 'unauthorized' : 'not_configured' }, error.code === '42501' ? 401 : 503)
    }
    if (!allowed) return json({ code: 'limit' }, 429)

    const form = new FormData()
    form.append('api_token', token)
    form.append('file', clip, 'clip')
    const res = await fetch('https://api.audd.io/', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(20_000),
    })
    const body = await res.json()
    if (body.status !== 'success') {
      console.error('AudD error:', body.error?.error_code, body.error?.error_message)
      return json({ code: 'provider' }, 502)
    }
    const r = body.result
    return json({ match: r ? { title: r.title, artist: r.artist, album: r.album ?? null } : null })
  } catch (e) {
    console.error('identify-song failed:', e)
    return json({ code: 'failed' }, 500)
  }
})
