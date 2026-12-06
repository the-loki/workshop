// Demo agent: calls no model; writes plausible artifacts and verdicts per stage so the whole pipeline
// (including one rework loop) can be walked. Usage: node mock-agent.ts <stage> <resultPath> <runDir>, cwd = worktree.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const [stage, resultPath, runDir] = process.argv.slice(2)
const delay = Number(process.env.MOCK_DELAY_MS ?? 900)

/** How many earlier sessions of this stage already wrote a result. */
function earlier(name: string): number {
  const dir = join(runDir, 'sessions')
  return readdirSync(dir).filter((d) => d.endsWith(`-${name}`) && existsSync(join(dir, d, 'result.md')))
    .length
}

async function step(text: string): Promise<void> {
  console.log(`● ${text}`)
  await sleep(delay)
}

function result(status: string, body: string): void {
  writeFileSync(resultPath, `STATUS: ${status}\n\n${body}\n`)
  console.log(`\nResult written: STATUS: ${status}`)
}

console.log(`[mock] stage ${stage}, cwd ${process.cwd()}\n`)
mkdirSync(join(runDir, 'tracker', 'tickets'), { recursive: true })

switch (stage) {
  case 'wayfinder': {
    if (earlier('wayfinder') === 0) {
      await step('Naming the destination: a spec ready for implementation')
      await step('Fanning out across the decision space: 1 open decision')
      writeFileSync(
        join(runDir, 'tracker', 'map.md'),
        '## Destination\n\nA spec ready for implementation.\n\n## Notes\n\nDemo run.\n\n## Decisions so far\n\n## Not yet specified\n\n## Out of scope\n',
      )
      writeFileSync(
        join(runDir, 'tracker', 'wf-01-output-format.md'),
        'Type: grilling\nStatus: open\nAssignee:\nBlocked by:\n\n## Question\n\nWhat format should the output use?\n',
      )
      result('OPEN', `Map: ${join(runDir, 'tracker', 'map.md')}; 1 ticket on the frontier.`)
    } else {
      await step('Claiming the first frontier ticket: What format should the output use?')
      await step('AFK assumption: markdown')
      result('CLEAR', 'Resolved the last ticket; the way is clear.')
    }
    break
  }
  case 'spec':
    await step('Synthesizing the request and the Wayfinder decisions')
    writeFileSync(
      join(runDir, 'spec.md'),
      '## Problem Statement\n\nDemo.\n\n## Solution\n\nWrite a markdown artifact.\n',
    )
    result('DONE', `Spec: ${join(runDir, 'spec.md')}`)
    break
  case 'tickets':
    await step('Slicing into 1 tracer-bullet ticket')
    writeFileSync(join(runDir, 'tickets.md'), '1. Produce the markdown artifact (no blockers)\n')
    result('DONE', `Tickets: ${join(runDir, 'tickets.md')}`)
    break
  case 'implement': {
    const n = earlier('implement') + 1
    await step(n > 1 ? 'Reading the review feedback and fixing each point' : 'Implementing the ticket')
    mkdirSync('factory-demo', { recursive: true })
    writeFileSync(join('factory-demo', `output-${n}.md`), `# Implementation ${n}\n`)
    execFileSync('git', ['add', 'factory-demo'])
    execFileSync('git', ['commit', '-q', '-m', `feat: demo artifact (implementation ${n})`])
    await step('Full suite green; committed')
    result('DONE', `Commit: ${execFileSync('git', ['rev-parse', '--short', 'HEAD']).toString().trim()}`)
    break
  }
  case 'test':
    await step('Running the full suite, typecheck and lint')
    result('PASS', 'All green.')
    break
  case 'review':
    await step('Reviewing the Standards and Spec axes in parallel')
    if (earlier('review') === 0)
      result('CHANGES_REQUESTED', '- factory-demo/output-1.md: missing a description (a demo rejection)')
    else result('PASS', 'Nothing must be fixed.')
    break
  default:
    result('BLOCKED', `unknown stage ${stage}`)
}
