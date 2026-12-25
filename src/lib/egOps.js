// Supabase access for electric guitar parts and setlist players.
// There is no delete for parts on purpose: they are archived and restorable.
import { supabase } from './supabase'
import { PermissionError } from './supabaseOps'
import { normalizePart } from './egParts'

/** Table/column not there yet: the migration hasn't been applied. */
export const isMissingSchema = (error) =>
  ['PGRST205', 'PGRST204', '42P01', '42703'].includes(error?.code)

export class PartConflictError extends Error {
  constructor(latest) {
    super('This part was just changed by someone else')
    this.name = 'PartConflictError'
    this.latest = latest
  }
}

export const egPartOps = {
  async list(songIds) {
    if (!songIds.length) return []
    const { data, error } = await supabase
      .from('song_eg_parts').select('*').in('song_id', songIds).order('position')
    if (error) throw error
    return (data ?? []).map(normalizePart)
  },

  async create(fields) {
    const { data, error } = await supabase.from('song_eg_parts').insert(fields).select().single()
    if (error) throw error
    return normalizePart(data)
  },

  // Optimistic lock: only writes over the version we read, so two people saving
  // at once can't overwrite each other's licks.
  async update(part, changes) {
    const { data, error } = await supabase
      .from('song_eg_parts')
      .update({ ...changes, version: part.version + 1 })
      .eq('id', part.id)
      .eq('version', part.version)
      .select()
    if (error) throw error
    if (data?.[0]) return normalizePart(data[0])
    const { data: latest, error: readErr } = await supabase
      .from('song_eg_parts').select('*').eq('id', part.id).maybeSingle()
    if (readErr) throw readErr
    if (latest && latest.version !== part.version) throw new PartConflictError(normalizePart(latest))
    throw new PermissionError("Not permitted: you can't edit this part")
  },
}

export const setlistPlayerOps = {
  async list(setlistId) {
    const { data, error } = await supabase
      .from('setlist_players').select('*').eq('setlist_id', setlistId).order('created_at')
    if (error) throw error
    return data ?? []
  },
  async add(setlistId, name, partName) {
    const { data, error } = await supabase
      .from('setlist_players')
      .insert({ setlist_id: setlistId, name, part_name: partName })
      .select().single()
    if (error) throw error
    return data
  },
  async update(id, changes) {
    const { data, error } = await supabase
      .from('setlist_players').update(changes).eq('id', id).select().single()
    if (error) throw error
    return data
  },
  async remove(id) {
    const { error } = await supabase.from('setlist_players').delete().eq('id', id)
    if (error) throw error
  },
}
