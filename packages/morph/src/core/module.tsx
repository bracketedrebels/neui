import type { ReactNode } from 'react'
import type { Bound, Renderer, RendererFactory, RendererProps, Situation } from './types.js'

/**
 * Связывает модуль с настройками формы и возвращает шаг обхода.
 * @param fabricate - Создаёт рендерер из фабрики и продолжений текущего шага.
 */
export type Module<Scope extends Situation = Situation> = (
  fabricate: Fabricate
) => (Continue: Renderer) => (props: Scope & RendererProps) => ReactNode

/**
 * Создаёт модуль в два вызова: module(test)(factory).
 * @typeParam Scope - Все ситуации, на которых можно проверить предикат.
 * @typeParam Match - Подмножество ситуаций, доступное обработчику при совпадении.
 * @param test - Предикат узла. Для конкретного пути используйте predicate(pathEq(...)).
 * @returns Функция, принимающая фабрику рендерера и возвращающая модуль для configure.
 */
export const bind =
  <Scope extends Situation, Match extends Scope = Scope>(test: Bound<Scope, Match>) =>
  /**
   * @param factory - Создаёт рендерер для ситуаций, отобранных предикатом.
   */
  (factory: RendererFactory<Match>): Module<Scope> =>
  fabricate =>
  Continue => {
    const Render = fabricate(factory as unknown as RendererFactory, Continue)
    return props => (test(props) ? <Render {...props} /> : <Continue {...props} />)
  }

type Fabricate = (factory: RendererFactory, Continue: Renderer) => Renderer
