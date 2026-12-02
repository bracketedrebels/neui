import { addons } from 'storybook/manager-api'
import { create } from 'storybook/theming'

addons.setConfig({
  theme: create({
    base: 'light', brandTitle: 'NEUI / Utilities', brandUrl: './', brandTarget: '_self',
    colorPrimary: '#186554', colorSecondary: '#20705c', appBorderRadius: 6,
  }),
})
