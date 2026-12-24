import { presence } from '@neui-tools/leaving/presence'
import { createContext, forwardRef, useContext, useEffect, useId, useLayoutEffect, useRef } from 'react'
import type { ButtonHTMLAttributes, HTMLAttributes, LabelHTMLAttributes, ReactNode, RefObject } from 'react'

/** Content for a native section with two sticky ends. */
export interface RidgeProps {
  id?: string
  className?: string
  label: ReactNode
  header?: ReactNode
  meta?: ReactNode
  children: ReactNode
}

/** Render only the caption, supplied content and optional footer actions. */
export function Ridge({ id, className = '', label, header, meta, children }: RidgeProps) {
  const generated = useId()
  const key = id ?? generated
  return <section id={key} className={'neui-ridge ' + className} aria-labelledby={key + '-label'}>
    <header className="neui-head">
      <span className="neui-caption" id={key + '-label'}>{label}</span>
      {header}
    </header>
    {children}
    {meta != null && typeof meta !== 'boolean' && <footer className="neui-foot">{meta}</footer>}
  </section>
}

/** Accessible grouping, supporting text and validation feedback for one field. */
export interface FieldProps extends RidgeProps {
  description?: ReactNode
  error?: ReactNode
  disabled?: boolean
}

/** Group controls by a stable caption and link only the notes currently present. */
export function Field({ id, children, description, error, disabled, ...props }: FieldProps) {
  const generated = useId()
  const key = id ?? generated
  const notes = [description && key + '-description', error && key + '-error'].filter(Boolean).join(' ')
  return <Ridge {...props} id={key}>
    <fieldset className="neui-group" disabled={disabled} aria-labelledby={key + '-label'}
      aria-describedby={notes || undefined} aria-invalid={error ? true : undefined}>
      {children}
      {description && <p className="neui-note" id={key + '-description'}>{description}</p>}
      {error && <p className="neui-note neui-error" id={key + '-error'} role="status">{error}</p>}
    </fieldset>
  </Ridge>
}

/** Select the native hit target and its matching HTML attributes. */
export type RowProps = {
  leading?: ReactNode
  trailing?: ReactNode
  description?: ReactNode
  children: ReactNode
} & (
  | ({ as?: 'div'; disabled?: never; type?: never } & HTMLAttributes<HTMLDivElement>)
  | ({ as: 'label' } & LabelHTMLAttributes<HTMLLabelElement>)
  | ({ as: 'button' } & ButtonHTMLAttributes<HTMLButtonElement>)
)

/** One shared grid for an editor, a native option or a button. */
export function Row({ as, className = '', leading, trailing, description, children, ...attributes }: RowProps) {
  const classes = 'neui-row neui-focus-trackable neui-ripple ' + className
  const content = <>
    <span className="neui-row-leading">{leading}</span>
    <span className="neui-row-copy">{children}{description != null && <small>{description}</small>}</span>
    {trailing != null && <span className="neui-row-trailing">{trailing}</span>}
  </>
  if (as === 'button') return <button type="button" {...attributes as ButtonHTMLAttributes<HTMLButtonElement>}
    className={classes}>{content}</button>
  if (as === 'label') return <label {...attributes as LabelHTMLAttributes<HTMLLabelElement>} className={classes}>{content}</label>
  return <div {...attributes as HTMLAttributes<HTMLDivElement>} className={classes}>{content}</div>
}

/** Actions are native non-submit buttons. Status captions stay outside the tab order. */
export const Pill = {
  Action: forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
    function Action({ className = '', ...props }, ref) {
      return <button type="button" {...props} ref={ref}
        className={'neui-pill neui-pill-action neui-focus-trackable neui-ripple ' + className} />
    },
  ),
  Status({ className = '', ...props }: HTMLAttributes<HTMLSpanElement>) {
    return <span {...props} className={'neui-pill ' + className} />
  },
}

/** Names refer to the field icon registry. Use active for a transition or drive --icon-progress in CSS. */
export interface IconProps {
  name: string
  to?: string
  active?: boolean
  className?: string
}

/** Decorative reversible mask. The enclosing control supplies the accessible name. */
export function Icon({ name, to, active, className = '' }: IconProps) {
  return <span aria-hidden="true" className={[
    'neui-icon', 'icon-kit-' + name, to && 'icon-to-kit-' + to,
    to && 'icon-transition-fields', to && active && 'icon-progress-100', className,
  ].filter(Boolean).join(' ')} />
}

/** Inline or block disclosure with optional focus restoration. */
export interface RevealProps {
  id?: string
  open: boolean
  axis?: 'block' | 'inline'
  children: ReactNode
  returnFocusRef?: RefObject<HTMLElement | null>
}

/** Retain the native transition host during exit. Disable its form controls immediately. */
export function Reveal({ id, open, axis = 'block', children, returnFocusRef }: RevealProps) {
  const inside = useRef(false)
  useCommit(() => {
    if (!open && inside.current) {
      returnFocusRef?.current?.focus({ preventScroll: true })
      inside.current = false
    }
  }, [open, returnFocusRef])
  return <Open.Provider value={open}>{presence(open && (
    <div id={id} className={'neui-collapse-' + axis}
      onFocusCapture={() => { inside.current = true }}
      onBlurCapture={e => { inside.current = e.currentTarget.contains(e.relatedTarget) }}>
      <Clip>{children}</Clip>
    </div>
  ))}</Open.Provider>
}

const Open = createContext(false)
const useCommit = typeof document === 'undefined' ? useEffect : useLayoutEffect

function Clip({ children }: { children: ReactNode }) {
  return <fieldset disabled={!useContext(Open)} className="neui-reveal-clip">{children}</fieldset>
}
