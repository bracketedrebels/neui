import { useState } from 'react'

export function FadeExample() {
  const [visible, setVisible] = useState(true)
  return <section className="neui-example">
    <h2>Уведомление</h2>
    <button onClick={() => setVisible(value => !value)}>{visible ? 'Скрыть' : 'Показать'}</button>
    {visible && <p className="neui-line transition-opacity duration-500 starting:opacity-0 leaving:opacity-0 motion-reduce:transition-none">
      Изменения сохранены
    </p>}
  </section>
}

export function DisclosureExample() {
  const [open, setOpen] = useState(true)
  return <section className="neui-example">
    <h2>Детали сборки</h2>
    <button aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? 'Свернуть' : 'Развернуть'}</button>
    {open && <div className="neui-collapse-block duration-500">
      <div className="min-h-0 overflow-clip"><p className="neui-line">Сборка завершена. Все проверки прошли.</p></div>
    </div>}
  </section>
}

const files = [
  { id: 'types', name: 'types.d.ts' },
  { id: 'runtime', name: 'runtime.js' },
  { id: 'styles', name: 'styles.css' },
]

export function KeyedListExample() {
  const [rows, setRows] = useState(files)
  return <section className="neui-example">
    <h2>Файлы релиза</h2>
    <button disabled={rows.length === files.length} onClick={() => setRows(files)}>Восстановить список</button>
    <ul>{rows.map(file => <li key={file.id} className="neui-line transition-opacity duration-500 leaving:opacity-0 motion-reduce:transition-none">
      {file.name}
      <button aria-label={'Убрать ' + file.name} onClick={() => setRows(current => current.filter(row => row.id !== file.id))}>
        Убрать
      </button>
    </li>)}</ul>
  </section>
}
