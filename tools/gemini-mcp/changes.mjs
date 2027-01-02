import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkSecrets } from '../gemini.mjs'

const root = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
const allowed =
  /^(?:engine\/(?:src|tests)\/[\w/-][\w./-]*\.(?:ts|css)|content\/[\w/-][\w./-]*\.json|tools\/stone-house\/(?:map\.js|placement(?:\.test)?\.mjs|template\.html))$/

function git(cwd, ...args) {
  try {
    return execFileSync('git', ['--no-pager', '--literal-pathspecs', ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 8000,
      maxBuffer: 4_000_000,
      env: { PATH: process.env.PATH, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    })
  } catch {
    throw Error('Не вдалося прочитати зміни Git. Перевір базову гілку або звузь діапазон.')
  }
}

function readLocal(cwd, path) {
  const file = join(cwd, path)
  if (realpathSync(file) !== file || !statSync(file).isFile() || statSync(file).size > 256_000)
    throw Error('Джерело недоступне, завелике або є посиланням.')
  return readFileSync(file, 'utf8')
}

// Модель отримує лише номери вже відібраних фрагментів. Її відповідь не потрапляє в Git.
export function snapshot({ since, workspace = false }, cwd = root) {
  if (
    typeof since !== 'string' ||
    !/^[\w][\w./-]{0,99}$/.test(since) ||
    since.includes('..') ||
    typeof workspace !== 'boolean'
  )
    throw Error('Вкажи локальну гілку, тег або SHA і булеве workspace.')
  const resolve = (ref) => git(cwd, 'rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim()
  const base = resolve(since)
  const head = resolve('HEAD')
  const diff = [
    'diff',
    '--no-renames',
    '--no-ext-diff',
    '--no-textconv',
    '--no-color',
    '--src-prefix=a/',
    '--dst-prefix=b/',
    base,
    ...(workspace ? [] : [head]),
  ]
  const names = (raw) =>
    raw
      .split('\0')
      .filter(
        (p) => allowed.test(p) && !p.includes('/.') && !p.includes('..') && !p.includes('/node_modules/'),
      )
  const tracked = names(git(cwd, ...diff, '--name-only', '-z', '--'))
  const added = workspace ? names(git(cwd, 'ls-files', '--others', '--exclude-standard', '-z')) : []
  if (tracked.length + added.length > 240) throw Error('Забагато файлів. Обери ближчу базову версію.')
  const files = []
  // У профілях беремо також сусідні параметри дії, щоб відрізнити радіус від тривалості.
  const isProfile = (path) => /^content\/(heroes|enemies)\//.test(path)
  for (const profile of [false, true]) {
    const paths = tracked.filter((path) => isProfile(path) === profile)
    if (!paths.length) continue
    const patch = git(cwd, ...diff, profile ? '-U12' : '-U1', '--', ...paths)
    for (const block of patch.split(/^diff --git a\//m).slice(1)) {
      const path = block.split(' ', 1)[0]
      const start = block.indexOf('\n@@ ')
      if (
        !paths.includes(path) ||
        start < 0 ||
        /^(?:new file |deleted file |old |new )mode (120000|160000)/m.test(block)
      )
        continue
      files.push({ path, diff: block.slice(start + 1) })
    }
  }
  for (const path of added) files.push({ path, diff: 'New file\n' + readLocal(cwd, path) })
  if (!files.length) throw Error('У вибраному діапазоні немає доступних змін гри.')
  const context = readLocal(cwd, 'agents/PROJECT_CONTEXT.md')
  const instructions = readLocal(cwd, 'agents/external/release_notes.md')
  checkSecrets([instructions, context, ...files.flatMap((f) => [f.path, f.diff])])
  const profiles = files.filter((f) => isProfile(f.path))
  const data = { base, head, workspace, context, instructions, files, profiles }
  const digest = createHash('sha256').update(JSON.stringify(data)).digest('hex')
  return { ...data, digest }
}
