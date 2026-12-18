#!/usr/bin/env node
import { main } from '../dist/check.mjs'

process.exitCode = await main(process.argv.slice(2), process.env)
