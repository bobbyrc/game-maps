import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { flushSync } from 'react-dom'
import { CATEGORY_STYLE, KIND_LABEL } from '../theme'
import {
  CATEGORIES,
  type Category,
  type CreateWorld,
  type Label,
  type Place,
  type World,
} from '../types'
import { formatView, parseView, type ViewState } from '../url'
import { Detail, Icon } from './Detail'
import { STORAGE_KEY, exportProgress, importProgress, loadProgress, saveProgress } from './progress'
import { searchLabels, searchPlaces } from './search'
import './app.css'

interface Props {
  places: readonly Place[]
  labels: readonly Label[]
  createWorld: CreateWorld
}

function initialView(places: readonly Place[], labels: readonly Label[]): ViewState {
  const view = parseView(location.search)
  const known = places.some((p) => p.id === view.place) || labels.some((l) => l.id === view.place)
  return known ? view : { ...view, place: null }
}

function isEditable(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.matches('input:not([type=checkbox], [type=file]), textarea') || target.isContentEditable)
  )
}

export function App({ places, labels, createWorld }: Props) {
  const [view, setView] = useState<ViewState>(() => initialView(places, labels))
  const [init] = useState(loadProgress)
  const [done, setDone] = useState(init.done)
  const [problem, setProblem] = useState(init.problem)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [viewFailed, setViewFailed] = useState(false)
  const [message, setMessage] = useState('')
  const viewRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<World | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const doneRef = useRef(done)
  const opener = useRef<HTMLElement | null>(null)

  const results = useMemo(
    () => searchPlaces(places, view.hidden, view.query),
    [places, view.hidden, view.query],
  )
  const labelMatches = useMemo(() => searchLabels(labels, view.query), [labels, view.query])
  // The source repeats names of long features; one row per name is enough.
  const names = useMemo(() => {
    const seen = new Set(results.map((p) => p.name))
    return labelMatches.filter((l) => {
      if (seen.has(l.name)) return false
      seen.add(l.name)
      return true
    })
  }, [labelMatches, results])
  const options: (Place | Label)[] = [...results, ...names]
  const active = options.find((o) => o.id === activeId) ?? (view.query.trim() ? options[0] : undefined)
  const selected = places.find((p) => p.id === view.place) ?? labels.find((l) => l.id === view.place)
  // Labels are on the map only when the query is blank or they match it.
  const shown = useMemo(() => {
    const ids = new Set(results.map((p) => p.id))
    for (const l of view.query.trim() ? labelMatches : labels) ids.add(l.id)
    return ids
  }, [results, labelMatches, labels, view.query])
  const doneCount = places.filter((p) => done.has(p.id)).length
  const percent = places.length ? Math.round((doneCount / places.length) * 100) : 0
  const present = CATEGORIES.filter((c) => places.some((p) => p.category === c))
  const nameCount = names.length ? `, ${names.length} ${names.length === 1 ? 'name' : 'names'}` : ''
  const emptyText =
    places.length === 0
      ? 'This map has no places yet.'
      : view.query && view.hidden.length
        ? `Nothing in the shown categories matches “${view.query}”.`
        : view.query
          ? `No place matches “${view.query}”.`
          : 'Every category is hidden.'

  function commitDone(next: Set<string>) {
    doneRef.current = next
    setDone(next)
    setProblem(saveProgress(next))
  }

  function setQuery(query: string) {
    setActiveId(null)
    setView((v) => ({ ...v, query }))
  }

  function clearPlace() {
    setView((v) => ({ ...v, place: null }))
  }

  function choose(id: string, from: HTMLElement | null) {
    opener.current = from
    setView((v) => ({ ...v, place: id }))
  }

  function toggle(c: Category) {
    setView((v) => ({
      ...v,
      hidden: v.hidden.includes(c) ? v.hidden.filter((x) => x !== c) : [...v.hidden, c],
    }))
  }

  function setDoneFor(id: string, on: boolean) {
    const next = new Set(doneRef.current)
    if (on) next.add(id)
    else next.delete(id)
    commitDone(next)
  }

  function onSearchKey(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!options.length) return
      const i = options.findIndex((o) => o.id === active?.id)
      const last = options.length - 1
      const next =
        event.key === 'ArrowDown' ? Math.min(i + 1, last) : i < 0 ? last : Math.max(i - 1, 0)
      setActiveId(options[next]!.id)
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      if (active) choose(active.id, inputRef.current)
    } else if (event.key === 'Escape' && view.query) {
      event.preventDefault()
      event.stopPropagation()
      setQuery('')
    }
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return
    input.value = ''
    try {
      const ids = new Set(importProgress(await file.text()))
      const current = doneRef.current
      const onMap = places.filter((p) => ids.has(p.id)).map((p) => p.id)
      const known = onMap.length
      const added = onMap.filter((id) => !current.has(id)).length
      // Unknown ids are kept: a later version of the map may include them.
      commitDone(new Set([...current, ...ids]))
      const unknown = ids.size - known
      setMessage(
        `Imported ${known} ${known === 1 ? 'place' : 'places'}, ${added} new.` +
          (unknown ? ` ${unknown} not on this map.` : ''),
      )
    } catch (error) {
      setMessage((error as Error).message)
    }
  }

  function exportFile() {
    const url = URL.createObjectURL(
      new Blob([exportProgress(doneRef.current)], { type: 'application/json' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = 'game-maps-botw-progress.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  // Creates the view once: the callback reads only refs and functional state updates.
  useEffect(() => {
    try {
      worldRef.current = createWorld(viewRef.current!, places, labels, (id) => {
        if (id === null) return clearPlace()
        const focused = document.activeElement
        choose(id, viewRef.current?.contains(focused) ? (focused as HTMLElement) : listRef.current)
      })
    } catch (error) {
      console.error(error)
      setViewFailed(true)
    }
    return () => {
      worldRef.current?.dispose()
      worldRef.current = null
    }
  }, [places, labels, createWorld])

  useEffect(() => {
    worldRef.current?.setVisible(shown)
  }, [shown, places, labels, createWorld])

  useEffect(() => {
    worldRef.current?.setDone(done)
  }, [done, places, labels, createWorld])

  useEffect(() => {
    worldRef.current?.select(view.place)
  }, [view.place, places, labels, createWorld])

  useEffect(() => {
    // Safari throws when replaceState is called too often.
    const timer = setTimeout(
      () => history.replaceState(null, '', location.pathname + formatView(view) + location.hash),
      150,
    )
    return () => clearTimeout(timer)
  }, [view])

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEY && event.key !== null) return
      const next = loadProgress()
      doneRef.current = next.done
      setDone(next.done)
      setProblem(next.problem)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditable(event.target)) {
        event.preventDefault()
        inputRef.current?.focus()
        // On small screens the search is hidden while a place is open, so focus fails.
        if (document.activeElement !== inputRef.current) {
          opener.current = inputRef.current
          clearPlace()
        }
      } else if (event.key === 'Escape' && !event.defaultPrevented) {
        clearPlace()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (view.place === null && opener.current && document.activeElement === document.body) {
      opener.current.focus({ preventScroll: true })
    }
  }, [view.place])

  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    // iOS draws the keyboard over a bottom sheet instead of resizing the page.
    function update() {
      const keyboard = Math.max(0, window.innerHeight - vv!.height - vv!.offsetTop)
      document.documentElement.style.setProperty('--keyboard', `${keyboard}px`)
    }
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])

  useEffect(() => {
    if (activeId) document.getElementById(`result-${activeId}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeId])

  return (
    <div className={`app${selected ? ' has-place' : ''}`}>
      <main className={`controls plate${sheetOpen ? ' is-open' : ''}`}>
        <header className="masthead">
          <h1>Game Maps</h1>
          <p className="tally">
            <strong>{doneCount}</strong> of {places.length} done
          </p>
          <button
            type="button"
            className="sheet-toggle"
            aria-expanded={sheetOpen}
            aria-controls="sheet-body"
            onClick={() => setSheetOpen((open) => !open)}
          >
            {sheetOpen ? 'Hide list' : 'Show list'}
          </button>
        </header>
        <div className="scale" aria-hidden="true">
          <span style={{ width: `${percent}%` }} />
        </div>
        <div className="search">
          <label htmlFor="search">Search places</label>
          <kbd aria-hidden="true">/</kbd>
          <input
            id="search"
            ref={inputRef}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            // Lets the CSS show the label inside the empty field on phones.
            placeholder=" "
            role="combobox"
            aria-keyshortcuts="/"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls="results"
            aria-activedescendant={active ? `result-${active.id}` : undefined}
            value={view.query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
            onFocus={() => setSheetOpen(true)}
          />
          {view.query && (
            <button
              type="button"
              className="clear"
              aria-label="Clear search"
              onClick={() => {
                setQuery('')
                inputRef.current?.focus()
              }}
            >
              ×
            </button>
          )}
        </div>
        <div id="sheet-body" className="sheet-body">
          <section className="filters" aria-label="Categories">
            <div className="filter-row">
              {present.map((c) => {
                const { label, color } = CATEGORY_STYLE[c]
                const inCategory = places.filter((p) => p.category === c)
                const doneN = inCategory.filter((p) => done.has(p.id)).length
                return (
                  <button
                    key={c}
                    type="button"
                    className="filter"
                    aria-pressed={!view.hidden.includes(c)}
                    aria-label={`${label}, ${doneN} of ${inCategory.length} done`}
                    onClick={() => toggle(c)}
                    style={{ '--color': color } as CSSProperties}
                  >
                    <Icon category={c} />
                    <span className="filter-label">{label}</span>
                    <span className="filter-count">
                      {doneN}/{inCategory.length}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
          <div className="results-head">
            <h2>
              <span role="status">
                {results.length} {results.length === 1 ? 'place' : 'places'}
                {nameCount}
              </span>
            </h2>
            {view.hidden.length > 0 && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  // The list is display:none while empty, so it must be shown before focus.
                  flushSync(() => setView((v) => ({ ...v, hidden: [] })))
                  listRef.current?.focus({ preventScroll: true })
                }}
              >
                Show all categories
              </button>
            )}
          </div>
          {options.length === 0 && (
            <div className="empty">
              <p>{emptyText}</p>
              {view.query && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setQuery('')
                    inputRef.current?.focus()
                  }}
                >
                  Clear search
                </button>
              )}
            </div>
          )}
          <ul id="results" ref={listRef} className="results" role="listbox" aria-label="Places" tabIndex={-1}>
            {results.map((p) => {
              const { label, color } = CATEGORY_STYLE[p.category]
              return (
                <li
                  key={p.id}
                  id={`result-${p.id}`}
                  role="option"
                  aria-selected={p.id === view.place}
                  className={`result${p === active ? ' is-active' : ''}`}
                  // Keeps focus, so the list does not move under the tap.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(p.id, listRef.current)}
                  style={{ '--color': color } as CSSProperties}
                >
                  <Icon category={p.category} />
                  <span className="result-name">{p.name}</span>
                  {done.has(p.id) && <span className="result-done">Done</span>}
                  <span className="sr-only">{label}</span>
                </li>
              )
            })}
            {names.map((l) => (
              <li
                key={l.id}
                id={`result-${l.id}`}
                role="option"
                aria-selected={l.id === view.place}
                className={`result${l === active ? ' is-active' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(l.id, listRef.current)}
              >
                <span className="name-mark" aria-hidden="true" />
                <span className="result-name">{l.name}</span>
                <span className="result-kind">{KIND_LABEL[l.kind]}, name only</span>
              </li>
            ))}
          </ul>
          <footer className="progress">
            <button type="button" className="button" onClick={exportFile}>
              Export progress
            </button>
            <label className="button file">
              <input type="file" accept=".json,application/json" className="sr-only" onChange={importFile} />
              Import progress
            </label>
            <p role="status" className="message">
              {message}
            </p>
            {problem && (
              <p role="alert" className="problem">
                {problem}
              </p>
            )}
          </footer>
        </div>
      </main>
      {selected && (
        <Detail
          key={selected.id}
          place={selected}
          done={done.has(selected.id)}
          visible={shown.has(selected.id)}
          takeFocus={opener.current !== null}
          onDone={(on) => setDoneFor(selected.id, on)}
          onReveal={() => {
            setActiveId(null)
            // Only places can be hidden by category; labels never show the hidden note.
            const category = 'category' in selected ? selected.category : null
            setView((v) => ({ ...v, query: '', hidden: v.hidden.filter((c) => c !== category) }))
          }}
          onClose={clearPlace}
        />
      )}
      <p className="note">Unofficial fan project, not affiliated with Nintendo</p>
      {viewFailed && (
        <p role="alert" className="view-failed plate">
          The 3D map could not start in this browser. Search, filters and progress still work.
        </p>
      )}
      <div ref={viewRef} className="view" role="region" aria-label="3D map" />
    </div>
  )
}
