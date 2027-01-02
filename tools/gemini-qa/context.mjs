import { readFileSync, realpathSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
export const maxBytes = 48000

// У переліку лише посилання на джерела. Файли читаємо заново для кожного запиту.
const gdd = (heading) => 'docs/design/GDD.md#' + heading
const ai = (heading) => 'docs/design/ENEMY_AI.md#' + heading
const combat = (heading) => 'docs/design/HEX_COMBAT.md#' + heading
const spell = (heading) => 'docs/design/DIONYS.md#' + heading
const core = (path) => 'engine/src/core/' + path + '.ts'
const hero = (actions) =>
  'content/heroes/dionys.json#id,name,abilities,proficiencyBonus,inventory.equipped,spellcasting,' + actions
const turns = (names) => core('battle/turns') + '#' + names
const geometry = (names) => core('board/hex') + '#steps,' + names
const dog = 'content/heroes/shyp.json'
const killer = 'content/enemies/cautious_fighter.json'
const vision = [gdd('Правила видимості'), core('board/sight')]
const movement = [
  combat('Зайняті гекси'),
  core('board/heroMovement'),
  core('board/navigation'),
  geometry('direction,neighbors,distance,facingToward,nearestAxis'),
]
const search = [ai('Пошук героїв'), core('enemies/search')]
const melee = core('combat/melee')
const opportunity = core('combat/opportunity')
const rules = {
  'core/initiative': ['docs/design/DECISIONS.md#D056', core('battle/initiative')],
  'core/blast': [
    spell('Потойбічний Постріл'),
    core('spells/blast'),
    hero('actions.eldritch_blast'),
    core('board/hex'),
  ],
  'core/mistyStep': [spell('Туманний Крок'), core('spells/mistyStep'), hero('actions.misty_step')],
  'core/movement': movement,
  'core/discover-sight': vision,
  'core/sight': [...vision, geometry('sightObstacle,visibleHexesAfterBlindSpot,visible,visibleAcross,distance,facingToward,nearestAxis')],
  'core/opportunity': [
    ai('Вихід із досяжності'),
    opportunity,
    melee + '#meleeWeapon,strikeInfo,beginStrike,resolveStrike',
  ],
  'core/spike-routing': [ai('Розпізнавання шипів'), core('board/navigation'), core('combat/hazards')],
  'core/thug': [ai('Дії першої трійки'), core('enemies/thug'), 'content/enemies/thug.json'],
  'integration/dagger': [
    'docs/design/DECISIONS.md#D052,D092',
    'content/heroes/dionys.md#Доступні дії',
    hero('itemActions.dagger_opportunity,actions.misty_step'),
    melee + '#meleeWeapon,daggerAction,strikeInfo,meleeTargets,beginStrike,resolveStrike',
    opportunity,
    'engine/src/app/index.ts#dispatch,meleeAttack,dagger,meleeRoll',
    'engine/tests/integration/melee.test.ts#test:Кинджал реагує до кроку',
  ],
  'integration/melee': [gdd('Шип'), dog, melee, opportunity],
  'integration/archer': [
    ai('Насторожі'),
    core('enemies/archer'),
    'content/enemies/archer.json',
    turns('triggerWatch'),
  ],
  'integration/assassin': [
    ai('Дії першої трійки'),
    core('enemies/assassin'),
    killer,
    melee + '#meleeWeapon,strikeInfo,beginStrike,resolveStrike',
  ],
  'integration/shadow-strike': [...vision, killer, core('enemies/assassin'), core('spells/mistyStep')],
  'integration/fog-interface': [...vision, 'engine/src/ui/fog.ts'],
  'integration/hero-sight': vision,
  'integration/battle-log': [
    'docs/design/DECISIONS.md#D105,D111',
    'engine/src/app/battleLog.ts',
    'engine/src/app/index.ts#autoRoll,dispatch,begin,reset',
    turns('decision,enemyRoute,prepareEnemy,waitReason'),
  ],
  'integration/growth': [
    spell('Ріст Шипів'),
    core('spells/growth'),
    hero('actions.spike_growth,actions.misty_step'),
    core('combat/hazards'),
  ],
  'integration/movement': movement,
  'integration/orders': [ai('Накази засідки'), core('battle/turns')],
  'integration/portraits': [gdd('Відображення бойового поля'), 'engine/src/ui/portraits.ts'],
  'integration/pursuit': [
    ai('Порядок вибору'),
    turns('enemyRoute,prepareEnemy,planTravel,walk,explore,waitReason,settle'),
    core('enemies/targets'),
  ],
  'integration/scent': [
    'docs/design/DECISIONS.md#D094',
    core('board/scent'),
    dog,
    core('board/sight') + '#detectsEnemy,seenByHeroes,visibleEnemyIds,revealEnemies',
  ],
  'integration/search': [...search, turns('enemyRoute,planTravel,followOrder,walk,explore,waitReason,settle')],
  'integration/spike-awareness': [
    ai('Розпізнавання шипів'),
    core('combat/hazards'),
    core('board/navigation'),
    turns('enemyRoute,prepareEnemy,planTravel,moveTo,walk,waitReason'),
  ],
  'editor/editor': [gdd('Редактор мап'), 'engine/src/editor/model.ts'],
  'editor/port': [
    gdd('Редактор мап'),
    geometry('sightObstacle,visibleHexesAfterBlindSpot,visible,visibleAcross,distance'),
    'engine/src/content/map.ts',
    'engine/src/editor/model.ts',
    'content/terrain/catalog.json',
  ],
  'editor/orders-panel': [ai('Накази засідки'), 'engine/src/editor/orders.ts'],
  'editor/library': [gdd('Редактор мап'), 'engine/src/editor/library.ts'],
  'editor/mapServer': [gdd('Редактор мап'), 'engine/dev/maps.ts'],
  'editor/search': [...search, 'engine/src/editor/orders.ts'],
  'ui/fog': [...vision, 'engine/src/ui/fog.ts'],
  'ui/rolls': [gdd('Поле кидків'), 'engine/src/ui/rolls.ts'],
  'ui/turns': ['docs/design/DECISIONS.md#D067,D085', 'engine/src/ui/index.ts#beginTurn'],
  'ui/board': [gdd('Відображення бойового поля'), 'engine/src/ui/board.ts'],
  'ui/panels': [gdd('Інтерфейс і керування'), 'engine/src/ui/panels.ts'],
  'ui/effects': [gdd('Візуальна та звукова подача'), 'engine/src/ui/effects.ts#planEffects'],
  'content/load': [gdd('Картки та інвентар'), 'engine/src/content/index.ts'],
  'content/map': [gdd('Редактор мап'), 'engine/src/content/map.ts'],
}
const overview = {
  core: gdd('Ходи та дії'),
  integration: gdd('Підтверджені вимоги'),
  editor: gdd('Редактор мап'),
  ui: gdd('Інтерфейс і керування'),
  content: gdd('Картки та інвентар'),
}

function read(name) {
  const path = resolve(root, name)
  if (realpathSync(path) !== path || !statSync(path).isFile())
    throw Error('Недоступне джерело або посилання: ' + name)
  return readFileSync(path, 'utf8')
}

// Довільні параметри CLI не можуть додати приватні файли чи інструкції агента.
export function source(name) {
  if (!/^(?:engine\/(?:src|tests)\/[\w/-]+(?:\.test)?\.ts|docs\/design\/[\w-]+\.md)$/.test(name))
    throw Error('Недозволений шлях для --file.')
  const text = read(name)
  if (Buffer.byteLength(text) > maxBytes) throw Error('Файл завеликий для --file: ' + name)
  return { name, text }
}

// Парсер з уже встановленого Vite визначає точні межі оголошень, навіть усередині session().
const requireEngine = createRequire(new URL('../../engine/package.json', import.meta.url))
export function codeExcerpt(name, text, selector) {
  const { parseSync } = requireEngine('vite')
  const { program, errors } = parseSync(name, text)
  if (errors.length) throw Error('Не вдалося розібрати TypeScript для QA: ' + name)
  const wanted = selector.split(',')
  const found = new Map()
  function visit(node) {
    if (!node?.type) return
    let key
    if (node.type === 'FunctionDeclaration' && node.body) key = node.id?.name
    if (node.type === 'VariableDeclaration' && node.declarations.length === 1)
      key = node.declarations[0].id.name
    if (node.type === 'Property' && node.value.type === 'ArrowFunctionExpression') key = node.key.name
    if (node.type === 'CallExpression' && node.callee.name === 'test') {
      const title = node.arguments[0]?.value
      if (typeof title === 'string')
        key = wanted.find((part) => part.startsWith('test:') && title.includes(part.slice(5)))
    }
    if (wanted.includes(key)) {
      if (found.has(key)) throw Error('Неоднозначне оголошення QA: ' + name + '#' + key)
      found.set(key, text.slice(node.start, node.end))
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit)
      else if (child?.type) visit(child)
    }
  }
  visit(program)
  for (const key of wanted) {
    if (!found.has(key)) throw Error('Не знайдено оголошення QA: ' + name + '#' + key)
  }
  return wanted.map((key) => found.get(key)).join('\n\n')
}

function profileExcerpt(name, text, selector) {
  const profile = JSON.parse(text)
  const result = Object.create(null)
  for (const path of selector.split(',')) {
    const keys = path.split('.')
    let source = profile
    let target = result
    for (const [index, key] of keys.entries()) {
      if (!Object.hasOwn(source, key)) throw Error('Не знайдено поле QA: ' + name + '#' + path)
      source = source[key]
      if (index === keys.length - 1) target[key] = source
      else target = target[key] ??= Object.create(null)
    }
  }
  return JSON.stringify(result)
}

function excerpt(ref) {
  const [name, heading] = ref.split('#')
  const text = read(name)
  if (!heading) return { name, text }
  if (name.endsWith('.ts')) return { name: ref, text: codeExcerpt(name, text, heading) }
  if (name.endsWith('.json')) return { name: ref, text: profileExcerpt(name, text, heading) }
  const lines = text.split(/\r?\n/)
  if (name === 'docs/design/DECISIONS.md') {
    const rows = heading.split(',').map((id) => lines.find((line) => line.startsWith('| ' + id + ' |')))
    if (rows.every(Boolean)) return { name: ref, text: rows.join('\n') }
  } else {
    const start = lines.findIndex((line) => line.replace(/^#{2,} /, '') === heading && line.startsWith('##'))
    if (start >= 0) {
      let end = start + 1
      while (end < lines.length && !/^#+ /.test(lines[end])) end++
      return { name: ref, text: lines.slice(start, end).join('\n').trim() }
    }
  }
  throw Error('Не знайдено розділ для QA: ' + ref)
}

export function contextFor(scope, reportOnly = false) {
  const role = read('agents/external/qa.md').trim()
  if (reportOnly) return { instruction: role, sources: [] }
  const instruction = role + '\n\n' + read('agents/PROJECT_CONTEXT.md').trim()
  if (Object.hasOwn(overview, scope)) return { instruction, sources: [excerpt(overview[scope])] }
  if (!scope) return { instruction, sources: [] }
  if (!/^(core|integration|content|editor|ui)(\/[\w-]+)+$/.test(scope)) throw Error('Невідомий набір тестів.')
  const test = source('engine/tests/' + scope + '.test.ts')
  return { instruction, sources: [test, ...(rules[scope] ?? [overview[scope.split('/')[0]]]).map(excerpt)] }
}
