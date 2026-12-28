// What a plugin with a hooks module is: a mod that counts, or something the scan records
// but keeps out of the table. Fixtures are test material by path or by their own
// description; mirrors copy Anthropic's built-ins; a catalogue repackages other authors'
// mods and is named once instead of once per copy.

import { readFileSync } from 'node:fs'

const NOT_A_MOD = [/\/tests?\//i, /\/fixtures?\//i, /\/probes?\//i, /\/examples?\//i, /\/upstreams?\//i, /\/docs?\//i, /\/templates?\//i, /\/canary\//i, /\/bench(?:marks?)?\//i, /\/stubs?\//i]
// These repositories keep test material or templates outside conventional fixture folders.
const REPO_FIXTURES = new Map([
  ['alexei-led/claude-router', /^experiments\/fork-effort-check(?:\/|$)/],
  ['andrey342/foreman', /^spike\/(?:mod|v02)(?:\/|$)/],
  ['arm-pz/skills-site', /^reports\/runs\/\d{4}-\d{2}-\d{2}\/[^/]+\/files\/mods(?:\/|$)/],
  ['beasaltfish/idle-arcade', /^plugins\/(?:_probe|_shared-tests)(?:\/|$)/],
  ['capibara-html/guildflow', /^poc\/plugin(?:\/|$)/],
  ['cdeust/claude-mods', /^scripts\/replay-dispatch(?:\/|$)/],
  ['chrisvaillancourt/claude-mod-template', /^\.$/],
  ['cookys/autopilot', /^evidence\/(?:2026-10-03-mods-spikes\/artifacts\/S4|2026-10-06-tui-band\/spike-plugin)$/],
  ['cyclopseyeteam/cyclops-fresheye', /^acceptance\/driver(?:\/|$)/],
  ['danielpg95/modster-hunter', /^spikes\/p5-39-desktop-art\/mod(?:\/|$)/],
  ['duanweiye/autohandoff_mod', /^e2e\/queue_mod$/],
  ['gaius-codius/ostrakon', /^tools\/(?:experiments\/(?:spc|spw|spx|spx0)|gallery|mockups)(?:\/|$)/],
  ['gomelhawk/veroplugins', /^shared(?:\/|$)/],
  ['hwanyong/pane-grid', /^verification(?:\/|$)/],
  ['hwanyong/pending-questions', /^verification(?:\/|$)/],
  ['ivokund/claude-account-rotator', /^demo\/harness(?:\/|$)/],
  ['jetsongdev/jet-router', /^eval\/cache-measure(?:\/|$)/],
  ['kopylow/wobbly-volley', /^prototypes\/(?:p1-band|p2-client-court|p4-key-helper)(?:\/|$)/],
  ['kurushiba/claude-mods', /^(?:02-first-mod\/broken|03-events|04-test-pilot|05-ui\/broken|08-testing\/errors|09-distribution)(?:\/|$)/],
  ['malkiz/claude-reply-comments', /^spikes\/transcript-layouts(?:\/|$)/],
  ['milocosmopolitan/redacton', /^qualification(?:\/|$)/],
  ['ninondev/cc-coco', /^source(?:\/|$)/],
  ['ninondev/claude-sama', /^source(?:\/|$)/],
  ['partalemre/modz', /^tools\/(?:bench-links|kit-gallery)(?:\/|$)/],
  ['partalemre/transceiver', /^spike\/tx-probe(?:\/|$)/],
  ['peterting/claude-mod', /^spikes\/crew(?:\/|$)/],
  ['qualixar/modstage', /^scripts\/scroll-repro(?:\/|$)/],
  ['reesmehorst/claude-mods', /^theme-builder\/skills\/theme-builder\/template-live(?:\/|$)/],
  ['robgruhl/claude-mod-learnings', /^experiments\/(?:e[1-7]-[^/]+|claude-lookalike|latency|live-probe)(?:\/|$)/],
  ['ruesato/claude-mods-fathom-progress', /^plugins\/fathom-probe(?:\/|$)/],
  ['synaptik-app/synaptik', /^testbench(?:\/|$)/],
  ['tatimblin/sub-human', /^scripts\/record-fixtures(?:\/|$)/],
  ['tinesoft/claude-mods', /^libs\/mod-kit(?:\/|$)/],
  ['tomstagl/cctop', /^scripts\/host-probe$/],
  ...['xsyetopz/dotclaude', 'xsyetopz/claudetto'].map(repo => [repo, /^(?:openspec\/changes\/(?:archive\/[^/]+-)?release-2-1-319\/evidence\/tmp\/(?:probe-141\/arm-reorder|probe-17-1-lab|probe-tui\/plug)|reports\/\d{4}-\d{2}-\d{2}-research)(?:\/|$)/]),
  ['ysys143/conjev', /^experiments(?:\/|$)/],
  ['ysys143/context-harness', /^experiments(?:\/|$)/],
  ['zahirinatzuke/local-delegate', /^\.sdd\/changes\/claude-plugin-and-mods\/evidence\/(?:F2-live\/drv|F4-live\/drv2?)$/],
])

const readList = path => {
  let text; try { text = readFileSync(path, 'utf8') } catch { return new Set() }
  return new Set(text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')))
}
export const readCatalogs = (path = 'data/catalogs.txt') => readList(path)
export const readFixtureExceptions = (path = 'data/fixture-exceptions.txt') => readList(path)

export function kindOf(repo, rel, manifest, catalogs = new Set(), exceptions = new Set()) {
  if (repo === 'anthropics/claude-code') return 'builtin'
  if (!exceptions.has(`${repo}:${rel}`) && (NOT_A_MOD.some(re => re.test('/' + rel + '/')) || REPO_FIXTURES.get(repo.toLowerCase())?.test(rel))) return 'fixture'
  if (/not a product mod|not a (?:plugin|mod) to install|not an? installable plugin|measurement instrument|test fixture|^\s*(?:for )?development only\b/i.test(manifest?.description ?? '')) return 'fixture'
  if (catalogs.has(repo)) return 'catalog'
  if (/\/mods\/(diff|sec-default|telemetry)$/.test('/' + rel) || ['diff', 'sec-default', 'telemetry'].includes(manifest?.name) && rel.includes('mods/')) return 'mirror'
  return 'mod'
}
