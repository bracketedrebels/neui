import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'

/** Interactive preset and direction comparison. */
export default { title: 'Utilities/Icons', component: Gallery } satisfies Meta<typeof Gallery>

/** The same state change drives inherited, local and static icon variants. */
export const Presets: StoryObj<typeof Gallery> = {}

function Gallery() {
  const [active, setActive] = useState(false)
  const [policy, setPolicy] = useState('icon-preset-navigation')
  const rows = [
    ['Menu → Close', 'icon-menu icon-to-close icon-transition'],
    ['Close → Menu', 'icon-close icon-to-menu icon-transition'],
    ['Play → Pause', 'icon-play icon-to-pause icon-transition'],
    ['Local shift', 'icon-play icon-to-pause icon-transition-quiet'],
    ['Instant', 'icon-menu icon-to-close icon-transition-none'],
    ['Heroicons → Lucide', 'icon-heroicons-play-solid icon-to-lucide-pause icon-transition'],
    ['Custom SVG → Lucide', 'icon-mark icon-to-lucide-camera icon-transition'],
  ]
  return (
    <section className="grid gap-5 p-4 text-slate-800" aria-label="Icon presets">
      <div className="flex flex-wrap gap-3">
        <select
          aria-label="Inherited preset"
          className="rounded border px-3 py-2"
          value={policy}
          onChange={(event) => setPolicy(event.target.value)}
        >
          <option value="icon-preset-navigation">Navigation · morph / dissolve</option>
          <option value="icon-preset-default">Default · crossfade</option>
          <option value="icon-preset-quiet">Quiet · shift</option>
        </select>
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
        {rows.map(([label, classes]) => (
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
