export function utilities({ masks, names }) {
  const rules = [header]
  const emit = (key, body) => rules.push('@utility icon-' + key + ' { ' + body + ' }')
  for (const [name, mask] of Object.entries(masks)) {
    emit(
      name,
      '--icon-from:' +
        name +
        ';--icon-a:' +
        mask +
        ';background-color:currentColor;mask:var(--icon-image,var(--icon-end,var(--icon-a))) center/contain no-repeat;',
    )
    emit('to-' + name, '--icon-to:' + name + ';--icon-b:' + mask + ';')
  }
  for (const name of names) {
    emit('preset-' + name, '--icon-preset:' + name + ';')
    emit('transition-' + name, motion + '--icon-preset:' + name + ';')
  }
  emit('transition', motion)
  emit('transition-none', '--icon-motion:0;--icon-image:initial;transition-property:none;')
  emit('progress-0', '--icon-progress:0;--icon-end:initial;')
  emit('progress-100', '--icon-progress:1;--icon-end:var(--icon-b,var(--icon-a));')
  return rules.join('\n') + '\n'
}

const header = `/* Generated icon utilities. */
@property --icon-progress { syntax:"<number>"; inherits:false; initial-value:0; }
@property --icon-motion { syntax:"<number>"; inherits:false; initial-value:0; }
@property --icon-end { syntax:"*"; inherits:false; }
@property --icon-image { syntax:"*"; inherits:false; }
@property --icon-to { syntax:"*"; inherits:false; }
@property --icon-b { syntax:"*"; inherits:false; }
@property --neui-mask-self { syntax:"*"; inherits:false; }
:root[data-neui-icons] { --neui-icon-property: --icon-progress; }
:root[data-neui-icons="paint"] { --neui-icon-native: paint(neui-icon); }
::before { --neui-icon-frame: var(--neui-mask-before); }
::after { --neui-icon-frame: var(--neui-mask-after); }`
// Nested ancestor selectors get dropped when Tailwind expands before: and after:.
// Inherit the renderer signal, then resolve the actual mask on the painted box.
const motion = `--icon-motion:1;
transition-property:var(--neui-icon-property,none);
transition-duration:var(--tw-duration,var(--default-transition-duration,150ms));
--icon-image:var(--neui-icon-native,var(--neui-icon-frame,var(--neui-mask-self)));
@media (prefers-reduced-motion: reduce) { transition-property:none!important; }
`
