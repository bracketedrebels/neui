import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'

/** Interactive preset and direction comparison. */
export default { title: 'Utilities/Icons', component: Gallery } satisfies Meta<typeof Gallery>

/** The same state change drives inherited, local and static icon variants. */
export const Presets: StoryObj<typeof Gallery> = {}

/** Compare only built-in policies and custom pairs. */
export const CorePresets: StoryObj<typeof Gallery> = { args: { mode: 'core' } }

/** Show the dissolve extension in isolation. */
export const Dissolve: StoryObj<typeof Gallery> = { args: { mode: 'dissolve' } }

/** Show the shift extension in isolation. */
export const Shift: StoryObj<typeof Gallery> = { args: { mode: 'shift' } }

/** Show icons adapted from local collections. */
export const Collections: StoryObj<typeof Gallery> = { args: { mode: 'collections' } }

type Mode = 'all' | 'core' | 'dissolve' | 'shift' | 'collections'

function Gallery({ mode = 'all' }: { mode?: Mode }) {
  const [active, setActive] = useState(false)
  const [policy, setPolicy] = useState(mode === 'core' ? 'icon-preset-core-navigation' : mode === 'shift' ? 'icon-preset-quiet' : mode === 'collections' ? 'icon-preset-default' : mode === 'dissolve' ? 'icon-preset-dissolve' : 'icon-preset-navigation')
  const rows = [
    ['Menu → Close', 'icon-menu icon-to-close icon-transition'],
    ['Close → Menu', 'icon-close icon-to-menu icon-transition'],
    ['Play → Pause', 'icon-play icon-to-pause icon-transition'],
    ['Local shift', 'icon-play icon-to-pause icon-transition-quiet'],
    ['Instant', 'icon-menu icon-to-close icon-transition-none'],
    ['Heroicons → Lucide', 'icon-heroicons-play-solid icon-to-lucide-pause icon-transition'],
    ['Custom SVG → Lucide', 'icon-mark icon-to-lucide-camera icon-transition'],
  ]
  const visible = mode === 'all' ? rows
    : mode === 'core' ? [...rows.slice(0, 3), ['Local crossfade', 'icon-play icon-to-pause icon-transition-default'], rows[4]]
    : mode === 'collections' ? rows.slice(5)
    : mode === 'shift' ? [rows[0], rows[3]]
    : [rows[2], ['Close → Menu', 'icon-close icon-to-menu icon-transition-dissolve']]
  return (
    <section className="grid gap-5 p-4 text-slate-800" aria-label="Icon presets">
      <div className="flex flex-wrap gap-3">
        {(mode === 'all' || mode === 'core') && <select
          aria-label="Inherited preset"
          className="rounded border px-3 py-2"
          value={policy}
          onChange={(event) => setPolicy(event.target.value)}
        >
          {mode === 'core'
            ? <option value="icon-preset-core-navigation">Navigation · morph / crossfade</option>
            : <option value="icon-preset-navigation">Navigation · morph / dissolve</option>}
          <option value="icon-preset-default">Default · crossfade</option>
          {mode === 'all' && <option value="icon-preset-quiet">Quiet · shift</option>}
        </select>}
        <button
          className="rounded bg-slate-900 px-4 py-2 text-white"
          aria-pressed={active}
          onClick={() => setActive(!active)}
        >
          Toggle icons
        </button>
      </div>
      <div className={policy + ' flex flex-wrap gap-3'}>
        <div className="grid justify-items-center gap-3 rounded-lg bg-slate-100 p-4 text-sm">
          <span
            aria-hidden="true"
            data-icon="Pseudo"
            className={
              'before:block before:size-10 before:icon-menu before:icon-to-close before:icon-transition before:duration-700 text-teal-700 ' +
              (active ? 'before:icon-progress-100' : 'before:icon-progress-0')
            }
          />
          ::before
        </div>
        {visible.map(([label, classes]) => (
          <div key={label} className="grid justify-items-center gap-3 rounded-lg bg-slate-100 p-4 text-sm">
            <span
              aria-hidden="true"
              data-icon={label}
              className={
                classes +
                ' block size-10 text-teal-700 duration-700 ease-in-out ' +
                (active ? 'icon-progress-100' : 'icon-progress-0')
              }
            />
            {label}
          </div>
        ))}
      </div>
    </section>
  )
}
