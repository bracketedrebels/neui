import { createContext, useContext, useState } from 'react'
import { isLeft, right } from 'fp-ts/lib/Either.js'
import { module as field } from '@neui-tools/morph'

import type { Traversal } from '@neui-tools/json-schema'

/**
 * Разрешает схему узла и сохраняет выбор веток внутри дерева React.
 * @param resolve - Выбор активной схемы по значению узла.
 * @returns Модуль, передающий следующим шагам разрешённую модель.
 */
export const branching = (resolve: Traversal['resolve']): ReturnType<typeof everyNode> =>
  everyNode(
    ({ Next }) =>
      function Branch(props: RendererProps) {
        const parent = useContext(Selection)
        const ancestors = props.path.length && parent ? parent.route : []
        const { model, branches } = resolve(props.model)(props.value)
        const route = branches.length ? [...ancestors, ...branches] : ancestors
        const origin = branches.length ? { schema: props.model, resolve, ancestors } : undefined

        return (
          <Selection.Provider value={{ route, origin }}>
            <Next {...props} model={model} />
          </Selection.Provider>
        )
      }
  )

/**
 * Восстанавливает независимые снимки веток в пределах смонтированной формы.
 * @returns Модуль для размещения перед обработчиками полей.
 */
export const drafts = (): ReturnType<typeof everyNode> =>
  everyNode(({ Next, validate }) => {
    const History = createContext<Map<string, unknown> | null>(null)

    function Root(props: RendererProps) {
      const [snapshots] = useState(() => new Map<string, unknown>())
      return (
        <History.Provider value={snapshots}>
          <Field {...props} />
        </History.Provider>
      )
    }

    function Field(props: RendererProps) {
      const { path, value, onChange } = props
      const selection = useContext(Selection)
      const snapshots = useContext(History)
      if (!selection?.origin || !snapshots) return <Next {...props} />

      const { schema, resolve, ancestors } = selection.origin
      const current = JSON.stringify([path, selection.route])
      const remember = (change: Parameters<typeof onChange>[0]) => {
        if (isLeft(change) || validate(schema)(change.right).length) return onChange(change)
        const target = resolve(schema)(change.right)
        const destination = JSON.stringify([path, [...ancestors, ...target.branches]])
        if (current === destination) return onChange(change)
        snapshots.set(current, value)
        return onChange(snapshots.has(destination) ? right(snapshots.get(destination)) : change)
      }

      return <Next {...props} onChange={remember} />
    }

    return props => (props.path.length ? <Field {...props} /> : <Root {...props} />)
  })

const everyNode: ReturnType<typeof field> = field(() => true)
type Factory = Parameters<typeof everyNode>[0]
type RendererProps = Parameters<ReturnType<Factory>>[0]
type Origin = { schema: RendererProps['model']; resolve: Traversal['resolve']; ancestors: string[] }
const Selection = createContext<{ route: string[]; origin?: Origin } | null>(null)
