#!/usr/bin/env node
import { readFileSync } from 'fs'

const { name, engines } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const minimum = Number(/^>=(\d+)$/.exec(engines.node)[1])

if (Number(process.versions.node.split('.')[0]) < minimum) {
  console.error(name + ' requires Node.js ' + minimum + ' or later. Found v' + process.versions.node +
    '. With nvm, run "nvm use ' + minimum + '".')
  process.exitCode = 1
} else {
  import('./main.js').catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
