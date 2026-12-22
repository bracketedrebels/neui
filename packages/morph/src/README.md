# Формы по JSON Schema

Функция по умолчанию принимает настройки, затем корневую схему. Назовём её `create`, а именованный экспорт `module` импортируем как `field`.

```tsx
import create, { module as field, pathEq } from './index'

const { predicate, configure } = create()({ type: 'number', minimum: 0 })
const root = predicate(pathEq(''))
const Form = configure(
  field(root)(() => ({ value }) => <output>{value.toFixed(2)}</output>)
)

type Props = Parameters<typeof Form>[0]
```

TypeScript выводит тип `value` из схемы и пути. В этом примере он равен `number`. Для обёрток извлекайте параметры готовой формы через `Parameters`. Публичная точка входа экспортирует только функции.

Модули обрабатывают узел по порядку. `Next` продолжает цепочку, `Restart` запускает её заново для переданного узла. Если ни один модуль не вывел результат, форма возвращает `null`. Оба продолжения принимают все данные узла, например `<Next {...props} errors={[]} />`.

После привязки схемы доступны `configure`, `predicate` и `validate`. Вызов `validate(schema)(value)` возвращает список ошибок. Начальное значение выбирает приложение. Выбор активной схемы и хранение снимков подключаются отдельно на уровне пайплайна.
