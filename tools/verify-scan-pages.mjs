import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { identity, readRegistry } from './pages.mjs'

export function verifyScanPages(previous, current, published, hasPage) {
  for (const [slug, owner] of Object.entries(previous)) {
    if (!current[slug] || identity(current[slug].id) !== identity(owner.id)) {
      throw new Error(`Published page owner changed: ${slug} (${owner.id})`)
    }
  }
  for (const slug of published) {
    if (!hasPage(slug)) throw new Error(`Published mod page removed: ${slug}`)
  }
  for (const [slug, entry] of Object.entries(current)) {
    if (entry.to && hasPage(slug) && (!current[entry.to] || !hasPage(entry.to))) {
      throw new Error(`Broken mod redirect: ${slug} -> ${entry.to}`)
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const previous = readRegistry(git('show', 'HEAD:data/pages.json'))
  const current = readRegistry(readFileSync('data/pages.json', 'utf8'))
  const published = git('ls-tree', '-r', '--name-only', '-z', 'HEAD', '--', 'docs/mods').split('\0')
    .flatMap(path => /^docs\/mods\/([^/]+)\/index\.html$/.exec(path)?.slice(1) ?? [])
  verifyScanPages(previous, current, published, slug => existsSync(`docs/mods/${slug}/index.html`))
}
