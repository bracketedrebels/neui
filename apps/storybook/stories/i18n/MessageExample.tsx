import { useState } from 'react'
import { createInstance } from 'i18next'
import ICU from 'i18next-icu'
import { I18nextProvider, useTranslation } from 'react-i18next'
import en from './locales/en.json'
import ru from './locales/ru.json'
import { fileCount } from './messages'

function Selection() {
  const { t, i18n } = useTranslation()
  const [count, setCount] = useState(2)
  return <section className="neui-example sb-unstyled" aria-label="ICU translation example">
    <div className="flex flex-wrap gap-4">
      <label>Language <select value={i18n.language} onChange={event => void i18n.changeLanguage(event.target.value)}>
        <option value="en">English</option><option value="ru">Русский</option>
      </select></label>
      <label>File count <select value={count} onChange={event => setCount(Number(event.target.value))}>
        {[0, 1, 2, 5, 21].map(value => <option key={value} value={value}>{value}</option>)}
      </select></label>
    </div>
    <p className="neui-line" aria-live="polite" lang={i18n.language}>{t('Selection')} · {t(fileCount, { count })}</p>
  </section>
}

export function MessageExample() {
  const [i18n] = useState(() => {
    const instance = createInstance().use(ICU)
    void instance.init({ lng: 'en', initAsync: false, fallbackLng: false, keySeparator: false, nsSeparator: false,
      resources: { en: { translation: en }, ru: { translation: ru } } })
    return instance
  })
  return <I18nextProvider i18n={i18n}><Selection /></I18nextProvider>
}
