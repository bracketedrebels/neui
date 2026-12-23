import { useId, useRef, useState } from 'react'
import { Field, Icon, Pill, Reveal, Row } from '../primitives.js'

/** Controlled numeric draft with finite bounds, a positive step and an applied value on the scale. */
export interface NumberFieldProps {
  id?: string
  name?: string
  label: string
  icon?: string
  draft: string
  applied: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (draft: string, applied: number) => void
}

/** Keeps partial text while the native slider and submitted value retain their last valid number. */
export function NumberField({
  id: suppliedId, name, label, icon = 'clock', draft, applied, min, max, step = 1, unit, onChange,
}: NumberFieldProps) {
  const key = useId()
  const id = suppliedId ?? key
  const [open, setOpen] = useState(false)
  const editor = useRef<HTMLInputElement>(null)
  const returning = useRef(false)
  const parse = parseScale({ min, max, step })
  const error = parse(draft) === undefined
    ? `Диапазон от ${min} до ${max} с шагом ${step}. Сейчас используется ${applied}${unit ? ' ' + unit : ''}.`
    : undefined
  function close() {
    returning.current = true
    editor.current?.focus({ preventScroll: true })
    returning.current = false
    setOpen(false)
  }
  return <Field id={id} label={label} error={error}>
    <div onKeyDown={e => {
      if (e.key === 'Escape' && open) {
        e.preventDefault()
        close()
      }
    }}>
      <div className="neui-number-entry">
        <Row as="label" className="neui-entry" leading={<Icon name={icon} />}>
          <span className="neui-quantity">
            <span className="neui-quantity-value">
              <span aria-hidden="true">{draft || '0'}</span>
              <input ref={editor} type="text" inputMode="decimal" className="neui-field-input" value={draft}
                aria-labelledby={id + '-label'} aria-describedby={[unit && id + '-unit', error && id + '-error'].filter(Boolean).join(' ') || undefined}
                aria-invalid={!!error} aria-controls={open ? id + '-scale' : undefined}
                onFocus={() => { if (!returning.current) setOpen(true) }} onClick={() => setOpen(true)}
                onChange={e => {
                  const text = e.currentTarget.value
                  setOpen(true)
                  onChange(text, parse(text) ?? applied)
                }} />
            </span>
            {unit && <span id={id + '-unit'}>{unit}</span>}
          </span>
        </Row>
        {open && <Pill.Action aria-label="Свернуть шкалу" aria-expanded={open} aria-controls={id + '-scale'}
          onClick={close}>Свернуть</Pill.Action>}
      </div>
      {name && <input type="hidden" name={name} value={applied} />}
      <Reveal open={open}>
        <div className="neui-scale" id={id + '-scale'}>
          <input type="range" className="neui-range neui-focus-trackable" aria-labelledby={id + '-label'}
            aria-valuetext={unit ? applied + ' ' + unit : undefined}
            min={min} max={max} step={step} value={applied}
            onChange={e => onChange(e.currentTarget.value, e.currentTarget.valueAsNumber)} />
          {parse(String(max)) === max && (max - min) / step <= 40 &&
            <div className="neui-range-ticks" aria-hidden="true">
              {Array.from({ length: Math.round((max - min) / step) + 1 }, (_, index) => <i key={index} />)}
            </div>}
          <div className="neui-scale-labels" aria-hidden="true"><span>{min} {unit}</span><span>{max} {unit}</span></div>
        </div>
      </Reveal>
    </div>
  </Field>
}

function parseScale({ min, max, step }: Pick<Required<NumberFieldProps>, 'min' | 'max' | 'step'>) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min || !Number.isFinite(step) || step <= 0) {
    throw new RangeError('Expected finite min < max and a positive finite step.')
  }
  return (draft: string) => {
    if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(draft.trim())) return undefined
    const value = Number(draft.replace(',', '.'))
    if (value < min || value > max) return undefined
    const units = (value - min) / step
    const tolerance = Number.EPSILON * 8 * Math.max(1, Math.abs(units))
    return Math.abs(units - Math.round(units)) <= tolerance ? value : undefined
  }
}
