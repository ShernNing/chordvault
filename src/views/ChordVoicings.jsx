import { useMemo, useState } from 'react'
import { Search, Star, SlidersHorizontal } from 'lucide-react'
import VoicingGrid from '../components/voicings/VoicingGrid'
import { filterVoicings } from '../lib/voicings/filterVoicings'
import ProgressionsLibrary from '../components/voicings/ProgressionsLibrary'
import PracticeMode from '../components/voicings/PracticeMode'
import VoicingEditor from '../components/voicings/VoicingEditor'
import AudioControls from '../components/voicings/AudioControls'
import { CHORD_ROOTS, FAMILIES, RETIRED, VOICINGS_BY_CHORD } from '../lib/voicings/catalog'
import { transposeChordName } from '../lib/voicings/transpose'
import { diatonicInfo } from '../lib/voicings/diatonic'
import { keyPrefersFlats } from '../lib/voicings/notes'
import { Button, Select } from '../components/ui'
import { Segmented } from '../components/ui/Menu'
import { useLocalStorage, useTheme } from '../lib/hooks'
import { useFavorites } from '../lib/voicings/favorites'
import { useUserVoicings } from '../lib/voicings/userVoicings'
import { DEFAULT_AUDIO_OPTIONS } from '../lib/voicings/audio'

const KEY_OPTIONS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

const TABS = [
  { id: 'progressions', label: 'Progressions' },
  { id: 'library',      label: 'All shapes' },
  { id: 'practice',     label: 'Flashcards' },
  { id: 'custom',       label: 'My shapes' },
]

export default function ChordVoicings() {
  const { isStage } = useTheme()
  const [savedTab, setTab] = useLocalStorage('chordvault-voicings-tab', 'progressions')
  const tab = TABS.some(t => t.id === savedTab) ? savedTab : 'progressions'

  const [displayKey, setDisplayKey] = useLocalStorage('chordvault-voicings-key', 'G')
  const [displayMode, setDisplayMode] = useLocalStorage('chordvault-voicings-display', 'both')

  const [highlightRoot, setHighlightRoot] = useLocalStorage('chordvault-voicings-highlightroot', true)
  const [dotLabels, setDotLabels] = useLocalStorage('chordvault-voicings-dotlabels', 'fret')
  const [showEnharmonic, setShowEnharmonic] = useLocalStorage('chordvault-voicings-enharmonic', false)

  const [search, setSearch] = useState('')
  const [difficulty, setDifficulty] = useLocalStorage('chordvault-voicings-difficulty', 'all')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [family, setFamily] = useState('all')

  const [audioOptions, setAudioOptions] = useLocalStorage('chordvault-voicings-audio', DEFAULT_AUDIO_OPTIONS)
  const [showOptions, setShowOptions] = useState(false)

  const [picked, setPicked] = useState(null)

  const { ids: favoriteIds, has: isFavorite } = useFavorites()
  const { list: userVoicings } = useUserVoicings()

  const preferFlats = keyPrefersFlats(displayKey)

  // Combine catalog + user voicings, grouped by chord root.
  const allVoicingsByChord = useMemo(() => {
    const combined = { ...VOICINGS_BY_CHORD }
    for (const v of userVoicings) {
      const key = v.rootChord
      combined[key] = combined[key] ? [...combined[key], v] : [v]
    }
    // Shapes since taken off the page stay for whoever starred them.
    for (const v of RETIRED) if (isFavorite(v.id)) combined[v.rootChord] = [...combined[v.rootChord], v]
    return combined
  }, [userVoicings, isFavorite])

  const allChordRoots = useMemo(() => {
    const fromCatalog = CHORD_ROOTS
    const fromUser = userVoicings.map(v => v.rootChord)
    return [...new Set([...fromCatalog, ...fromUser])]
  }, [userVoicings])

  // Library shows chords at their ABSOLUTE names. The selected key only decides
  // which chords are diatonic (highlighted + ordered first) and sharp/flat spelling.
  const chordChips = useMemo(() => {
    return allChordRoots
      .map((root) => {
        const voicings = allVoicingsByChord[root] || []
        const dia = diatonicInfo(root, displayKey)
        return {
          rootChord: root,
          label: transposeChordName(root, 0, preferFlats),
          count: voicings.length,
          roman: dia?.roman ?? null,
          diatonic: !!dia,
          degree: dia?.degree ?? 99,
        }
      })
      .filter(c => c.count > 0)
      .sort((a, b) => {
        if (a.diatonic !== b.diatonic) return a.diatonic ? -1 : 1
        if (a.diatonic) return a.degree - b.degree
        return 0
      })
  }, [preferFlats, displayKey, allChordRoots, allVoicingsByChord])

  // One chord at a time, starting with the key's own; a search or the favourites
  // look through every chord.
  const everywhere = search.trim() !== '' || favoritesOnly
  const activeChord = picked && allVoicingsByChord[picked] ? picked : chordChips[0]?.rootChord
  const visibleChords = everywhere ? chordChips : chordChips.filter(c => c.rootChord === activeChord)

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 flex flex-col gap-5">
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">Guitar shapes</h1>

      <nav aria-label="Guitar shapes" className="flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] border-b border-[var(--color-border)]">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            aria-current={tab === id ? 'page' : undefined}
            className={`px-3 h-10 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors ${tab === id
              ? 'border-[var(--color-ink)] text-[var(--color-ink)]'
              : 'border-transparent text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* ─────────── LIBRARY TAB ─────────── */}
      {tab === 'library' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-ink-muted)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search shapes"
                placeholder="Search by name or tag"
                className="w-full h-9 pl-9 pr-2 text-sm rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)]"
              />
            </div>
            <Select
              aria-label="Key"
              className="w-24"
              value={displayKey}
              onChange={(e) => { setDisplayKey(e.target.value); setPicked(null) }}
            >
              {KEY_OPTIONS.map(k => <option key={k} value={k}>Key {k}</option>)}
            </Select>
            <Button variant={favoritesOnly ? 'primary' : 'secondary'} aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly(f => !f)}>
              <Star size={14} fill={favoritesOnly ? 'currentColor' : 'none'} /> Favourites
            </Button>
            <Button variant={showOptions ? 'primary' : 'secondary'} aria-expanded={showOptions} onClick={() => setShowOptions(p => !p)}>
              <SlidersHorizontal size={14} /> Options
            </Button>
          </div>

          {showOptions && (
            <div className="flex flex-col gap-4 border border-[var(--color-border)] rounded-lg p-4">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm text-[var(--color-ink-soft)]">
                <span className="flex items-center gap-2">Difficulty
                  <Segmented label="Difficulty" value={difficulty} onChange={setDifficulty}
                    options={[{ id: 'all', label: 'All' }, { id: 'easy', label: 'Easy' }, { id: 'medium', label: 'Medium' }, { id: 'hard', label: 'Hard' }]} />
                </span>
                <span className="flex items-center gap-2">Show as
                  <Segmented label="Show as" value={displayMode} onChange={setDisplayMode}
                    options={[{ id: 'svg', label: 'Diagram' }, { id: 'text', label: 'Text' }, { id: 'both', label: 'Both' }]} />
                </span>
                <span className="flex items-center gap-2">On the dots
                  <Segmented label="On the dots" value={dotLabels} onChange={setDotLabels}
                    options={[{ id: 'fret', label: 'Frets' }, { id: 'interval', label: 'Intervals' }, { id: 'none', label: 'Nothing' }]} />
                </span>
                {[
                  ['Highlight root', highlightRoot, setHighlightRoot],
                  ['Other names', showEnharmonic, setShowEnharmonic],
                ].map(([label, on, set]) => (
                  <label key={label} className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={on} onChange={e => set(e.target.checked)} className="w-4 h-4 accent-[var(--color-ink)]" />
                    {label}
                  </label>
                ))}
              </div>
              <AudioControls value={audioOptions} onChange={setAudioOptions} />
            </div>
          )}

              {/* chord chips */}
              <div className="flex flex-wrap gap-2">
                {chordChips.map(c => (
                  <button
                    key={c.rootChord}
                    onClick={() => { setPicked(c.rootChord); setSearch(''); setFavoritesOnly(false) }}
                    aria-pressed={!everywhere && activeChord === c.rootChord}
                    title={c.roman ? `${c.label} · ${c.roman} of ${displayKey}` : c.label}
                    className={`h-8 px-3 text-xs rounded-full border inline-flex items-center gap-1 ${
                      !everywhere && activeChord === c.rootChord
                        ? 'bg-[var(--color-accent)] text-black border-[var(--color-accent)]'
                        : c.diatonic
                          ? 'bg-[var(--color-accent-soft)] text-[var(--color-ink)] border-[var(--color-accent)]'
                          : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border-[var(--color-border)] hover:border-[var(--color-ink-muted)]'
                    }`}
                  >
                    {c.label}
                    {c.roman && <span className="text-[10px] opacity-70">{c.roman}</span>}
                    <span className="text-[var(--color-ink-muted)]">{c.count}</span>
                  </button>
                ))}
              </div>
              <p className="-mt-1 text-[11px] text-[var(--color-ink-muted)]">
                Highlighted chords belong to the key of {displayKey}.
              </p>

              <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
                <Segmented label="Kind of shape" value={family} onChange={setFamily}
                  options={[{ id: 'all', label: 'All kinds' }, ...FAMILIES]} />
              </div>

              <div className="flex flex-col gap-8">
                {visibleChords.map(({ rootChord, label, roman }) => {
                  const voicings = allVoicingsByChord[rootChord] || []
                  if (voicings.length === 0) return null
                  // Families in order, then the player's own; skip any the filters empty.
                  const groups = [...FAMILIES, { id: null, label: 'Yours' }]
                    .filter(f => family === 'all' || f.id === family)
                    .map(f => ({ ...f, items: filterVoicings(voicings.filter(v => (v.family ?? null) === f.id), { searchQuery: search, difficulty, favoritesOnly, favoriteIds }) }))
                    .filter(f => f.items.length)
                  if (!groups.length) return everywhere ? null : (
                    <p key={rootChord} className="text-sm text-[var(--color-ink-muted)] py-4">No shapes for {label} with these filters.</p>
                  )
                  return (
                    <section key={rootChord} className="flex flex-col gap-3">
                      <h2 className="text-lg font-semibold text-[var(--color-ink)] flex items-baseline gap-2">
                        {label}
                        {roman && <span className="font-sans text-xs text-[var(--color-accent-text)]">{roman} · key of {displayKey}</span>}
                      </h2>
                      {groups.map(g => (
                        <div key={g.label} className="flex flex-col gap-2">
                          <h3 className="text-sm font-medium text-[var(--color-ink)]">
                            {g.label}
                            {g.hint && <span className="font-normal text-[var(--color-ink-soft)]"> · {g.hint}</span>}
                          </h3>
                          <VoicingGrid
                            voicings={g.items}
                            displayKey={displayKey}
                            displayMode={displayMode}
                            highlightRoot={highlightRoot}
                            dotLabels={dotLabels}
                            stageMode={isStage}
                            showEnharmonic={showEnharmonic}
                            audioOptions={audioOptions}
                            preferFlats={preferFlats}
                          />
                        </div>
                      ))}
                    </section>
                  )
                })}
              </div>
        </>
      )}

      {/* ─────────── OTHER TABS ─────────── */}
      {tab === 'progressions' && <ProgressionsLibrary />}
      {tab === 'practice'     && <PracticeMode />}
      {tab === 'custom'       && <VoicingEditor />}
    </div>
  )
}
