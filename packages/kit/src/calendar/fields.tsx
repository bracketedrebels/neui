import { useId, useRef, useState } from 'react'
import { Field, Icon, Pill, Reveal } from '../primitives.js'
import { CalendarPanel } from './CalendarPanel.js'
import { DateSegments, segmentValidation } from './DateSegments.js'
import { calendarLabels } from './labels.js'
import type { CalendarPart, RangeEndpoint } from './model.js'
import { useCalendar } from './useCalendar.js'
import type { CalendarOptions } from './useCalendar.js'
import { useCalendarRange } from './useCalendarRange.js'
import type { CalendarRangeOptions } from './useCalendarRange.js'

/** One civil date. A fully valid draft is submitted as YYYY-MM-DD. */
export interface CalendarFieldProps extends CalendarOptions, FieldIdentity {}

/** A date range. Only a complete ordered pair submits name.start and name.end. */
export interface CalendarRangeFieldProps extends CalendarRangeOptions, FieldIdentity {}

/** Edit a date by typing segments or using an inline calendar. */
export function CalendarField({ id, name, label, ...options }: CalendarFieldProps) {
  const calendar = useCalendar(options)
  return <Editor id={id} name={name} label={label} calendar={calendar} />
}

/** Edit either boundary first, with one calendar shared by both dates. */
export function CalendarRangeField({ id, name, label, ...options }: CalendarRangeFieldProps) {
  const range = useCalendarRange(options)
  return <Editor id={id} name={name} label={label} calendar={range.calendar} range={range} />
}

interface FieldIdentity {
  id?: string
  name: string
  label: string
}

type Calendar = ReturnType<typeof useCalendar>
type RangePicker = ReturnType<typeof useCalendarRange>
const bounds = ['start', 'end'] as const

function Editor({ id: customId, name, label, calendar, range }: FieldIdentity & {
  calendar: Calendar
  range?: RangePicker
}) {
  const generated = useId()
  const id = customId ?? generated
  const panelId = id + '-assistant'
  const entry = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [validate, setValidate] = useState(false)
  const labels = calendarLabels(calendar.locale.code)
  const { isOpen, part } = calendar
  const actions = range ?? calendar
  const present = range ? bounds.some(key => hasInput(range.endpoints[key])) : hasInput(calendar)
  const validation = segmentValidation(calendar, validate)
  const interval = range && validateInterval(range, validate && present)
  const error = interval?.error ?? validation.error

  function focus(endpoint?: RangeEndpoint, segment: CalendarPart = 'day') {
    const prefix = endpoint ? '[data-endpoint-entry="' + endpoint + '"] ' : ''
    entry.current?.querySelector<HTMLElement>(prefix + '[data-segment="' + segment + '"]')?.focus({ preventScroll: true })
  }

  function close() {
    calendar.close()
    setValidate(true)
    focus(range?.endpoint, part)
  }

  const actionLabel = actions.canUndo ? labels.undo : labels.reset
  const reset = (present || actions.canUndo) && <Pill.Action
    aria-label={actionLabel + ' ' + (range ? labels.range : labels.date)}
    onClick={() => {
      if (actions.canUndo) actions.undo()
      else actions.reset()
      setValidate(false)
      focus(range ? 'start' : undefined)
    }}>{actionLabel}</Pill.Action>
  const meta = (isOpen || (range && reset)) && <>
    {isOpen && <Pill.Action aria-expanded aria-controls={panelId}
      aria-label={labels.close + ' ' + (range ? labels.rangeCalendar : labels.calendar)}
      onClick={close}>{labels.close}</Pill.Action>}
    {reset}
  </>
  const shared = { id, panelRef: panel, close, errorId: error ? id + '-error' : undefined }
  return <div className="neui-date-field" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setValidate(true)
  }} onKeyDown={event => {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault()
      close()
    }
  }}>
    <Field id={id} label={label} meta={meta} error={error || undefined}>
      <div ref={entry} className="neui-row neui-date-entry">
        <Icon name="calendar" className="neui-date-icon" />
        {range && interval ? <div className="neui-date-pair">
          {bounds.map(key => <div key={key} className="neui-date-bound">
            {key === 'end' && <span aria-hidden="true" className="neui-date-separator">—</span>}
            <DateSegments {...shared} endpoint={key} calendar={range.endpoints[key]} validation={interval[key]}
              focusEndpoint={focus} open={range.endpoints[key].open} />
          </div>)}
        </div> : <DateSegments {...shared} calendar={calendar} open={calendar.open} validation={validation} />}
        {!range && !isOpen && reset && <span className="neui-date-action">{reset}</span>}
      </div>
      <div id={panelId}>
        <Reveal open={isOpen}>
          <CalendarPanel calendar={calendar} range={range?.range} panelRef={panel} />
        </Reveal>
      </div>
      {range ? bounds.map(key => <input key={key} type="hidden" name={name + '.' + key} disabled={!range.value}
        value={range.value?.[key] ?? ''} />)
        : <input type="hidden" name={name} disabled={!calendar.value} value={calendar.value ?? ''} />}
    </Field>
  </div>
}

function hasInput(calendar: Calendar) {
  return Object.values(calendar.draft).some(Boolean)
}

function validateInterval({ endpoints, calendar }: RangePicker, validate: boolean) {
  const labels = calendarLabels(calendar.locale.code)
  const validation = {
    start: segmentValidation(endpoints.start, validate),
    end: segmentValidation(endpoints.end, validate),
  }
  const { start, end } = endpoints
  const missing = bounds.find(key => !endpoints[key].value)
  const errors = bounds.filter(key => validation[key].error)
  const error = start.value && end.value && start.value > end.value ? labels.reversed
    : errors.length ? errors.map(key => labels.endpoint[key] + '. ' + validation[key].error).join(' ')
    : validate && missing ? labels.missing[missing] : ''
  return { ...validation, error }
}
