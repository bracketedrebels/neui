import { defineConfig } from 'vite'
import { neuiLandscape } from '@neui-tools/landscape/vite'
import options from './material.mjs'

export default defineConfig({ base: './', plugins: [neuiLandscape(options)] })
