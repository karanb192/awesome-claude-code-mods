// A mod moved or copied by its author, or copied by someone else, can appear twice. Confirmed
// pairs are recorded by hand in data/duplicates.txt; the scanner applies that
// list and flags shared names within an owner and identical plugin trees for review. Automatic matches require a
// GitHub repository rename or an unchanged plugin tree moved within a repository.

import { readFileSync } from 'node:fs'

export function readDuplicates(path = 'data/duplicates.txt') {
  let text; try { text = readFileSync(path, 'utf8') } catch { return new Map() }
  return new Map(text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => l.split(/\s+/)))
}

const pairLines = text => text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => l.split(/\s+/).join(' '))

// A PR that edits this list skips the full rescan only when the edit appends pairs that apply on
// their own: the earlier rules keep their order, and each new pair joins a counted keeper and a
// copy that is counted or already collapsed onto that keeper, both named nowhere else in the list.
// A zero-repository scan keeps every committed classification, so a removed, reversed, reordered
// or chained rule, or one naming a renamed or unpublished copy, rescans.
export function appliesWithoutRescan(beforeText, afterText, mods) {
  const before = pairLines(beforeText), after = pairLines(afterText)
  const old = new Set(before)
  if (after.filter(l => old.has(l)).join('\n') !== before.join('\n')) return false
  const byId = new Map(mods.map(m => [m.id, m]))
  const uses = new Map()
  for (const id of after.flatMap(l => l.split(' '))) uses.set(id, (uses.get(id) ?? 0) + 1)
  return after.filter(l => !old.has(l)).every(l => {
    const [copy, keeper] = l.split(' '), m = byId.get(copy)
    return byId.get(keeper)?.kind === 'mod' && (m?.kind === 'mod' || (m?.kind === 'duplicate' && m.duplicateOf === keeper))
      && uses.get(copy) === 1 && uses.get(keeper) === 1
  })
}

// Marks each listed copy as `duplicate` with a pointer, but only while the copy that counts is
// still in the scan as a mod: once a successor disappears, the superseded copy counts again.
export function applyDuplicates(mods, list) {
  const byId = new Map(mods.map(m => [m.id, m]))
  for (const [dup, keeper] of list) {
    const m = byId.get(dup), k = byId.get(keeper)
    if (!m || !['mod', 'duplicate'].includes(m.kind) || !k || k.kind !== 'mod') continue
    m.kind = 'duplicate'; m.duplicateOf = keeper
  }
  return mods
}

export function suspectDuplicates(mods) {
  const byOwner = new Map(), byTree = new Map()
  const group = (index, key, mod) => {
    if (!index.has(key)) index.set(key, [])
    index.get(key).push(mod)
  }
  const owner = mod => mod.repo.split('/')[0].toLowerCase()
  for (const m of mods) {
    if (m.kind !== 'mod') continue
    group(byOwner, JSON.stringify([owner(m), m.name]), m)
    if (m.name && /^[a-f0-9]{40}$/.test(m.sourceTree ?? '')) {
      group(byTree, JSON.stringify([m.sourceTree, m.name]), m)
    }
  }
  const pairs = []
  for (const index of [byOwner, byTree]) {
    for (const members of index.values()) {
      members.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      for (let i = 0; i < members.length - 1; i++) {
        for (const other of members.slice(i + 1)) {
          // The owner index already reported this pair, even if its trees also match.
          if (index === byTree && owner(members[i]) === owner(other)) continue
          const ids = [members[i].id, other.id]
          const reason = index === byTree ? 'share a manifest name and an identical plugin tree' : 'share an owner and a name'
          pairs.push({ ids, reason })
        }
      }
    }
  }
  return pairs
}

export function exactMovePairs(mods, freshIds, checkedRepos, pluginTrees, currentName = new Map()) {
  const groups = new Map()
  for (const m of mods) {
    if (m.kind !== 'mod' || !m.name || !/^[a-f0-9]{40}$/.test(m.sourceTree ?? '')) continue
    let repo = m.repo.toLowerCase()
    const fresh = freshIds.has(m.id)
    const canonical = currentName.get(repo)?.toLowerCase()
    // Compare across a rename only when GitHub confirms both names and both complete
    // checkouts saw the same commit. Only the canonical checkout can supply the successor.
    if (!fresh && canonical && currentName.get(canonical)?.toLowerCase() === canonical &&
        checkedRepos.has(canonical) && checkedRepos.get(repo) === checkedRepos.get(canonical)) {
      repo = canonical
    }
    const trees = pluginTrees.get(repo)
    if (!checkedRepos.has(repo) || !trees) continue
    // A plugin omitted by footprint deduplication is still present, not evidence of a move.
    if (!fresh && trees.has(m.path)) continue
    const hashes = [...trees.values()]
    if (hashes.includes(null) || hashes.filter(tree => tree === m.sourceTree).length !== 1) continue
    const key = JSON.stringify([repo, m.name, m.sourceTree])
    if (!groups.has(key)) groups.set(key, { old: [], fresh: [] })
    groups.get(key)[fresh ? 'fresh' : 'old'].push(m)
  }
  const pairs = new Map()
  for (const { old, fresh } of groups.values()) {
    if (old.length !== 1 || fresh.length !== 1) continue
    const [keeper] = fresh
    if (pluginTrees.get(keeper.repo.toLowerCase()).get(keeper.path) === keeper.sourceTree) pairs.set(old[0].id, keeper.id)
  }
  return pairs
}

// GitHub answers an old repository name with the renamed repository, and discovery can miss the
// new name, so a candidate list may hold only the old one. Returns each current name that
// metadata reports for a candidate and the list lacks, with that metadata, so the scan also reads
// the repository under its current name and renamePairs has a fresh copy to keep. Names match
// without case, so a change in letter case alone adds nothing.
export function currentNames(repos, metas) {
  const listed = new Set(repos.map(repo => repo.toLowerCase()))
  const added = new Map()
  for (const repo of repos) {
    const meta = metas.get(repo.toLowerCase()), now = meta?.fullName
    if (!now || listed.has(now.toLowerCase())) continue
    listed.add(now.toLowerCase())
    added.set(now, meta)
  }
  return added
}

// A renamed repository still clones under its old name, so a scan that lists both names finds
// every plugin twice. Pairs each plugin under the old name with the same path under the name
// GitHub now reports, only when that copy came from this scan: a retained record of a failed
// clone must not hide a fresh one. Repository names match without case; plugin paths do not.
// When the current name is not on the candidate list but two or more old names are, their fresh
// copies of a plugin collapse onto the first by id, only when they checked out the same commit.
export function renamePairs(mods, currentName, freshIds) {
  const at = (repo, path) => `${repo.toLowerCase()}:${path}`
  const byPlace = new Map(mods.filter(m => freshIds.has(m.id)).map(m => [at(m.repo, m.path), m]))
  const pairs = new Map()
  for (const m of mods) {
    const now = currentName.get(m.repo.toLowerCase())
    if (!now || now.toLowerCase() === m.repo.toLowerCase()) continue
    const keeper = byPlace.get(at(now, m.path))
    if (keeper && keeper !== m) pairs.set(m.id, keeper.id)
  }
  const orphans = new Map()
  for (const m of mods) {
    const now = currentName.get(m.repo.toLowerCase())
    if (!now || now.toLowerCase() === m.repo.toLowerCase() || !freshIds.has(m.id) || byPlace.has(at(now, m.path))) continue
    orphans.set(at(now, m.path), [...(orphans.get(at(now, m.path)) ?? []), m])
  }
  for (const group of orphans.values()) {
    const [keeper, ...copies] = group.sort((a, b) => a.id.localeCompare(b.id))
    for (const copy of copies) if (copy.sourceCommit === keeper.sourceCommit) pairs.set(copy.id, keeper.id)
  }
  return pairs
}

// Renames come first, and a hand-written pair that names an old repository name is read as the
// current name, so a rename followed by a listed move still leaves exactly one copy counted.
export function applyDuplicatesWithRenames(mods, list, renames) {
  applyDuplicates(mods, renames)
  const current = id => renames.get(id) ?? id
  applyDuplicates(mods, new Map([...list].map(([copy, keeper]) => [current(copy), current(keeper)]).filter(([copy, keeper]) => copy !== keeper)))
  return mods
}
