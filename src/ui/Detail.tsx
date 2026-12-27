import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { CATEGORY_STYLE, KIND_LABEL } from '../theme'
import type { Category, Label, Place } from '../types'
import { formatView } from '../url'

export function Icon({ category }: { category: Category }) {
  const style = { '--icon': `url(${import.meta.env.BASE_URL}icons/${category}.svg)` } as CSSProperties
  return <span className="icon" aria-hidden="true" style={style} />
}

const n = (v: number) => (Math.round(v) || 0).toLocaleString('en')

interface Props {
  place: Place | Label
  done: boolean
  visible: boolean
  takeFocus: boolean
  onDone: (on: boolean) => void
  onReveal: () => void
  onClose: () => void
}

export function Detail({ place, done, visible, takeFocus, onDone, onReveal, onClose }: Props) {
  const isPlace = 'category' in place
  const heading = useRef<HTMLHeadingElement>(null)
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const link = location.origin + location.pathname + formatView({ place: place.id, hidden: [], query: '' })

  useEffect(() => {
    if (takeFocus) heading.current?.focus({ preventScroll: true })
  }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      setCopyFailed(true)
    }
  }

  return (
    <aside
      className="detail plate"
      aria-labelledby="detail-name"
      style={isPlace ? ({ '--color': CATEGORY_STYLE[place.category].color } as CSSProperties) : undefined}
    >
      <p className="detail-category">
        {isPlace ? <Icon category={place.category} /> : <span className="name-mark" aria-hidden="true" />}
        {isPlace ? CATEGORY_STYLE[place.category].label : KIND_LABEL[place.kind]}
      </p>
      <h2 id="detail-name" ref={heading} tabIndex={-1}>
        {place.name}
      </h2>
      <dl>
        <div>
          <dt>East</dt>
          <dd>{n(place.x)}</dd>
        </div>
        <div>
          <dt>North</dt>
          <dd>{n(place.y)}</dd>
        </div>
        {isPlace && (
          <div>
            <dt>Height</dt>
            <dd>{n(place.elevation)}</dd>
          </div>
        )}
      </dl>
      {!visible && isPlace && (
        <p className="hidden-note">
          Hidden by your search or filters.{' '}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              onReveal()
              heading.current?.focus({ preventScroll: true })
            }}
          >
            Show on map
          </button>
        </p>
      )}
      {isPlace ? (
        <label className="done">
          <input type="checkbox" checked={done} onChange={(e) => onDone(e.target.checked)} />
          Done
        </label>
      ) : (
        <p className="name-only">Name only. There is nothing to check off here.</p>
      )}
      <button type="button" className="button" onClick={copy}>
        {copied ? 'Link copied' : 'Copy link'}
      </button>
      <span role="status" className="sr-only">
        {copied ? 'Link copied' : ''}
      </span>
      {copyFailed && (
        <label className="copy-fallback">
          Copying is blocked. Copy this link:
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
      <button type="button" className="close" aria-label="Close" title="Close" onClick={onClose}>
        ×
      </button>
    </aside>
  )
}
