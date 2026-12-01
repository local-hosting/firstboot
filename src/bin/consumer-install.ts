#!/usr/bin/env node
import { runConsumerInstall } from '../install/consumer-install.js'

const idx = process.argv.indexOf('--cwd')
const repoRoot = idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : process.cwd()

runConsumerInstall({ repoRoot })