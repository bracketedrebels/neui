# NEUI

NEUI — набор небольших UI-утилит. Каждая устанавливается из npm, имеет собственный публичный API, версию и журнал изменений. Storybook в этом репозитории использует те же точки входа, что и внешнее приложение.

| Пакет | Для чего нужен |
| --- | --- |
| [neuicli](./packages/cli) | Установка пакетов и просмотр документации из терминала. |
| [@neui-tools/json-schema](./packages/json-schema) | Типы и обработка схем Draft-07. |
| [@neui-tools/json-schema-import](./packages/json-schema-import) | Импорт YAML-схем в Vite и TypeScript. |
| [@neui-tools/morph](./packages/morph) | Управляемые React-формы по JSON Schema. [Пример в Storybook](https://bracketedrebels.github.io/neui/?path=/docs/utilities-morph--docs) |
| [@neui-tools/morph-branching](./packages/morph-branching) | Опциональные модули для выбора веток схемы и восстановления черновиков. |
| [@neui-tools/icons](./packages/icons) | SVG-маски, пресеты переходов и автодополнение Tailwind. [Примеры Icons](https://bracketedrebels.github.io/neui/?path=/docs/utilities-icons--docs) |
| [@neui-tools/icons-iconify](./packages/icons-iconify) | Локальные коллекции Iconify для переходов между иконками. |
| [@neui-tools/icon-transition-dissolve](./packages/icon-transition-dissolve) | Мозаичное растворение маски. |
| [@neui-tools/icon-transition-shift](./packages/icon-transition-shift) | Горизонтальная смена иконок. |
| [@neui-tools/focus-tracker](./packages/focus-tracker) | Координаты сфокусированного потомка и его контейнеров в CSS. |
| [@neui-tools/i18n](./packages/i18n) | Маркировка строк в TypeScript, удаление тегов в Vite и извлечение каталогов для i18next. [I18N в Storybook](https://bracketedrebels.github.io/neui/?path=/docs/utilities-i18n--docs) |
| [@neui-tools/leaving](./packages/leaving) | CSS-переходы при удалении React-элементов, включая раскрывающиеся блоки и списки со стабильными ключами. |
| [@neui-tools/landscape](./packages/landscape) | Рельеф DOM, текста и SVG, два источника света и CSS API. [Примеры Landscape](https://bracketedrebels.github.io/neui/?path=/docs/utilities-landscape--docs) |

[Интерактивная документация](https://bracketedrebels.github.io/neui/?path=/docs/utilities-leaving--docs) · [npm](https://www.npmjs.com/package/@neui-tools/leaving)

## Установка в приложение

В каталоге Vite-приложения с `package.json` запустите [NeUI CLI](https://bracketedrebels.github.io/neui/?path=/docs/utilities-cli--docs) с Node.js 24+ и npm. Команда `list` покажет доступные пакеты, `readme` откроет описание выбранного пакета в терминале, а `add` установит перечисленные утилиты.

```sh
npx neuicli list
npx neuicli readme morph
npx neuicli add morph json-schema
```

В npm workspaces запускайте команду из каталога приложения. CLI обновит его зависимости и настройки, а для неоднозначных конфигураций выведет инструкции.

## Запуск Storybook из исходников

Используйте Node.js 24 и npm. Из корня репозитория выполните:

```sh
npm ci
npm run storybook
```

На порту 6006 откроется руководство с интерактивными примерами. На GitHub Pages то же руководство доступно как отдельная страница. Примеры и их исходники лежат в [apps/storybook](./apps/storybook/stories).

## Проверки

| Команда | Что проверяет |
| --- | --- |
| `npm run typecheck` | Типы пакетов и примеров |
| `npm run coverage` | JSX-трансформации, таблицы стилей, SSR, refs, порядок элементов и отмену ухода. HTML-отчёт в `coverage/index.html`, LCOV в `coverage/lcov.info` |
| `npm run test:pack` | Сборку независимого Vite-приложения из настоящего npm-архива |
| `npm run build:storybook` | Статическую документацию в `apps/storybook/storybook-static` |
| `npx playwright install chromium` и `npm run test:browser` | Взаимодействие с примерами в собранном Storybook, включая обратный переход и reduced motion |

CI выполняет эти проверки для pull request и показывает план релиза в сводке задачи `verify`.

## Релизы

После слияния в `main` workflow **Build release** проверяет итоговый коммит. Пакеты сравниваются с последним GitHub Release, а Storybook — со сборкой коммита, который последним успешно развернули на GitHub Pages.

| Что изменилось в сборке | Что публикуется |
| --- | --- |
| Содержимое npm-архива одного или нескольких пакетов | Независимая версия и файл `.tgz` для каждого изменившегося пакета |
| Только файлы статического Storybook | Обновление документации на GitHub Pages |
| Пакеты и Storybook | Обновление GitHub Pages и релиз изменившихся пакетов |
| Результаты совпали | Только проверки |

При изменении пакета добавьте в PR описание через `npm run changeset`. Для каждого изменившегося пакета CI применяет наибольший указанный уровень SemVer, по умолчанию `patch`. Новый пакет начинает с версии из своего `package.json`. Изменения, которые уже вошли в релиз, повторно не учитываются. Актуальные выпущенные версии хранятся в `release.json` на GitHub и в npm. CI подставляет версию в архив при упаковке, поэтому для релиза достаточно одного слияния.

GitHub Release создаётся при изменении хотя бы одного пакета. После общих проверок GitHub Release и деплой Storybook на Pages запускаются параллельно. Сбой Pages можно повторить отдельно от публикации пакета. В релиз с тегом `neui-release-<SHA>` входят манифест и npm-архивы изменившихся пакетов. Отдельный workflow **Deploy release to npm** запускается на этом теге, скачивает приложенные архивы, сверяет SHA-512 и отправляет их в npm через OIDC.

Если новый пакет объявляет `neui.manualFirstPublish`, первый архив отмечается в release.json как `manual`. Владелец скачивает соответствующий .tgz из GitHub Release, сверяет SHA-512 с integrity, выполняет `npm publish ./имя-архива.tgz --access public` и настраивает trusted publisher. Последующие версии публикуются автоматически.

Для GitHub Pages источником публикации должен быть **GitHub Actions**. В npm trusted publisher каждого пакета указывает на `bracketedrebels/neui`, файл `release.yml`, без environment. При сбое можно повторить задачу в Actions. Для повторной отправки уже созданного релиза используйте `gh workflow run release.yml --ref <тег-релиза>`. Совпадающая версия с тем же SHA-512 пропускается. Если более новая версия уже опубликована, восстановленная старая получает тег `backfill`, а `latest` продолжает указывать на новую.

Код монорепозитория распространяется под [MIT](./LICENSE). Перенесённый пакет сохраняет свою [ISC-лицензию](./packages/leaving/LICENSE).

### Настройка Trusted Publisher после первой публикации

Скачайте `release.json` из соответствующего GitHub Release. После первой ручной публикации всех отмеченных пакетов выполните из корня репозитория в терминале с активным `npm login` и включённой 2FA (Node 24.2+, npm 11.21.3).

```sh
npm run trust:release -- ./release.json
npm run trust:release -- ./release.json --apply
```

Первая команда только проверяет привязки. Вторая создаёт недостающие через `npm trust github` с правом публикации и проверяет результат. Обрабатываются только записи `manual: true` для публичных пакетов монорепозитория. Подтвердите запрос npm ключом безопасности. При пакетной настройке можно включить предложенное npm пятиминутное окно 2FA.

Повторный запуск пропускает настроенные пакеты. Статус `review` требует проверки через `npm trust list <пакет>`. Скрипт не заменяет и не отзывает существующие привязки. Если проверка доступа завершилась ошибкой, проверьте `npm whoami` и обновите сессию через `npm login`.
