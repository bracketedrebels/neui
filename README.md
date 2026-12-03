# NEUI

NEUI — набор небольших UI-утилит. Каждая устанавливается из npm, имеет собственный публичный API, версию и журнал изменений. Storybook в этом репозитории использует те же точки входа, что и внешнее приложение.

| Пакет | Для чего нужен |
| --- | --- |
| [@neui-tools/leaving](./packages/leaving) | CSS-переходы при удалении React-элементов, включая раскрывающиеся блоки и списки со стабильными ключами. |
| [@neui-tools/landscape](./packages/landscape) | Рельеф DOM-элементов, общий свет и две независимые дуги. [Примеры Landscape](https://bracketedrebels.github.io/neui/?path=/docs/utilities-landscape--docs) · [Surface Lab](https://neui-surface-lab.dewyfrog69.chatgpt.site/) |

[Интерактивная документация](https://bracketedrebels.github.io/neui/?path=/docs/utilities-leaving--docs) · [npm](https://www.npmjs.com/package/@neui-tools/leaving)

## Запуск

Используйте Node.js 24 и npm. Из корня репозитория выполните:

```sh
npm ci
npm run storybook
```

На порту 6006 откроется руководство с интерактивными примерами. На GitHub Pages то же руководство доступно как отдельная страница. Примеры и их исходники лежат в [apps/storybook](./apps/storybook/stories). Для работы с самим пакетом достаточно установки из npm.

## Проверки

| Команда | Что проверяет |
| --- | --- |
| `npm run typecheck` | Типы пакетов и примеров |
| `npm run coverage` | JSX-трансформации, таблицы стилей, SSR, refs, порядок элементов и отмену ухода. HTML-отчёт в `coverage/index.html`, LCOV в `coverage/lcov.info` |
| `npm run test:pack` | Сборку независимого Vite-приложения из настоящего npm-архива |
| `npm run build:storybook` | Статическую документацию в `apps/storybook/storybook-static` |
| `npx playwright install chromium` и `npm run test:browser` | Взаимодействие с примерами в собранном Storybook, включая обратный переход и reduced motion |

CI выполняет эти проверки для pull request. После успешной проверки `main` тот же статический Storybook публикуется на GitHub Pages.

## Релизы

Изменение публичного пакета сопровождается changeset: выполните `npm run changeset`, выберите пакет, уровень SemVer и опишите эффект для потребителя. Документацию стенда можно менять отдельно. После слияния в `main` workflow собирает changeset-файлы в PR **Release packages** с новыми версиями и changelog. Слияние этого PR запускает публикацию готовых версий в npm и создание тегов. Имена тегов включают имя пакета, например `@neui-tools/leaving@0.0.1`.

Настройки для владельца репозитория:

1. В GitHub → Settings → Pages выберите **GitHub Actions**.
2. В Settings → Actions → General разрешите GitHub Actions создавать pull request для PR с версиями. Если политика организации этого не позволяет, выполните `npm run version-packages` в отдельной ветке и откройте PR вручную.
3. В npm для каждого публикуемого пакета укажите GitHub Actions как **trusted publisher**: организация `bracketedrebels`, репозиторий `neui`, файл `release.yml`. Поле environment оставьте пустым. Для уже опубликованного `leaving` это перенос доверия из прежнего репозитория. Workflow использует OIDC.

После устранения сбоя публикации запустите **Release packages → Run workflow** для `main`. Changesets сверяет локальные версии с npm перед публикацией.

Код монорепозитория распространяется под [MIT](./LICENSE). Перенесённый пакет сохраняет свою [ISC-лицензию](./packages/leaving/LICENSE).
