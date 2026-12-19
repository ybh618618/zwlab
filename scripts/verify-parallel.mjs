#!/usr/bin/env node
// Run independent audio and browser regressions concurrently to shorten the verify gate.
import { spawn } from 'node:child_process'

const jobs = [
  { name: 'test:audio', command: process.execPath, args: ['tests/audio-browser.mjs'] },
  { name: 'test:browser', command: process.execPath, args: ['tests/browser.mjs'] },
]

let failed = false
const run = (job) =>
  new Promise((resolve) => {
    const child = spawn(job.command, job.args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const pipe = (stream, target) => {
      let buffer = ''
      stream.setEncoding('utf8')
      stream.on('data', (chunk) => {
        buffer += chunk
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) target.write(`[${job.name}] ${line}\n`)
      })
      stream.on('end', () => {
        if (buffer) target.write(`[${job.name}] ${buffer}\n`)
      })
    }
    pipe(child.stdout, process.stdout)
    pipe(child.stderr, process.stderr)
    child.on('error', (error) => {
      failed = true
      console.error(`[${job.name}] failed to start: ${error.message}`)
      resolve()
    })
    child.on('close', (code) => {
      if (code !== 0) {
        failed = true
        console.error(`[${job.name}] exited with code ${code}`)
      }
      resolve()
    })
  })

await Promise.all(jobs.map(run))
if (failed) process.exit(1)
console.log('音频验收与浏览器回归并行完成')
