import { useCaret, useEmail } from '@neui-tools/kit'
import { useId, useRef } from 'react'
import type { CSSProperties } from 'react'
import { Field, Icon, Pill, Row } from '../primitives.js'

/** Text is controlled by the parent. Providing a native input type disables multiline layout. */
export type TextFieldProps = {
  id?: string
  name?: string
  label: string
  icon?: string
  value: string
  type?: 'text' | 'email' | 'tel' | 'url' | 'password' | 'search'
  autoComplete?: string
  limit?: number
  description?: string
  error?: string
  placeholder?: string
  disabled?: boolean
  onBlur?: () => void
} & (
  | { readOnly: true; onChange?: (value: string) => void }
  | { readOnly?: false; onChange: (value: string) => void }
)

/** A growing native editor or a single line with an optional remaining character counter. */
export function TextField({
  id: suppliedId, label, name, icon = 'text', value, type, autoComplete,
  limit, description, error, disabled, placeholder, readOnly, onChange, onBlur,
}: TextFieldProps) {
  const key = useId()
  const id = suppliedId ?? key
  const remaining = limit === undefined ? Infinity : Math.max(0, limit - value.length)
  const counter = remaining <= 50 && <Pill.Status id={id + '-count'} className="neui-count"
    style={{ '--neui-urgency': (50 - remaining) * 2 + '%' } as CSSProperties}>
    {countLabel(remaining)}
  </Pill.Status>
  const attributes = {
    value, name, autoComplete, readOnly, disabled, placeholder, maxLength: limit, onBlur,
    'aria-labelledby': id + '-label',
    'aria-invalid': Boolean(error),
    'aria-describedby': [
      description && id + '-description', error && id + '-error', counter && id + '-count',
    ].filter(Boolean).join(' ') || undefined,
  }
  return <Field id={id} label={label} description={description} error={error} meta={counter}>
    <Row as="label" className={type ? 'neui-entry' : 'neui-edit'}
      leading={<Icon name={icon} />}>
      {type ? <input className="neui-field-input" type={type} {...attributes}
        onChange={event => onChange?.(event.currentTarget.value)} />
        : <GrowingEditor {...attributes} onChange={onChange} />}
    </Row>
  </Field>
}

/** An email draft and its last valid address. Empty text is valid and clears the address. */
export interface EmailFieldProps {
  id?: string
  name?: string
  label?: string
  placeholder?: string
  value: string
  applied: string
  onChange: (value: string, applied: string) => void
}

/** Uses native email validation on edits and exposes the applied value in form data. */
export function EmailField({
  id: suppliedId, name, label = 'Адрес для сводки', placeholder = 'Адрес из профиля', value, applied, onChange,
}: EmailFieldProps) {
  const key = useId()
  const id = suppliedId ?? key
  const { input, reviewed, setReviewed, invalid } = useEmail(value, applied)
  const error = reviewed && invalid
    ? 'Проверьте адрес, например name@example.com. Пока используется ' + (applied || 'адрес из профиля') + '.'
    : undefined
  return <Field id={id} label={label} error={error}>
    <Row as="label" className="neui-entry" leading={<Icon name="mail" />}>
      <input type="email" ref={input} className="neui-field-input" autoComplete="email" placeholder={placeholder}
        aria-labelledby={id + '-label'} aria-invalid={Boolean(error)} aria-describedby={error ? id + '-error' : undefined}
        value={value} onBlur={() => setReviewed(true)} onChange={e => {
          const { value, validity } = e.currentTarget
          onChange(value, validity.valid ? value.trim() : applied)
        }} />
    </Row>
    {name && <input type="hidden" name={name} value={applied} />}
  </Field>
}

const words = new Intl.PluralRules('ru')
const endings: Record<string, string> = { one: 'символ', few: 'символа', many: 'символов' }

function countLabel(remaining: number) {
  const word = words.select(remaining)
  return [word === 'one' ? 'Остался' : 'Осталось', remaining, endings[word] ?? 'символа'].join(' ')
}

type EditorProps = Pick<TextFieldProps, 'value' | 'onChange'> & { 'aria-labelledby': string }

function GrowingEditor({ value, onChange, ...attributes }: EditorProps) {
  const editor = useRef<HTMLTextAreaElement>(null)
  const mirror = useRef<HTMLSpanElement>(null)
  useCaret(editor, mirror, value)
  return <>
    <textarea ref={editor} className="neui-editor" rows={1} value={value} {...attributes}
      onChange={event => onChange?.(event.currentTarget.value)} />
    <span className="neui-caret-mirror" ref={mirror} aria-hidden="true">{value + '\u200b'}</span>
  </>
}
