// A flex or grid <td> stops being a table cell, so its height and border no longer follow the row.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

it('no table cell is laid out as a flex or grid container', () => {
  const src = join(process.cwd(), 'src')
  const bad = []
  for (const file of readdirSync(src, { recursive: true }).map(String).filter((name) => name.endsWith('.vue'))) {
    const text = readFileSync(join(src, file), 'utf8')
    const flex = new Set([...text.matchAll(/\.([\w-]+)\s*\{[^}]*display:\s*(?:inline-)?(?:flex|grid)/g)].map((match) => match[1]))
    for (const [, names] of text.matchAll(/<t[dh]\b[^>]*\sclass="([^"]+)"/g)) {
      bad.push(...names.split(/\s+/).filter((name) => flex.has(name)).map((name) => `${file}: .${name}`))
    }
  }
  expect(bad).toEqual([])
})
