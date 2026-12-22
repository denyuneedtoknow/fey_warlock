// Цей модуль потрапляє лише до статичної збірки. У Vite збереження не перезавантажує поле.
const maps = import.meta.glob<string>('../../../content/encounters/saved_*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
})
export const files = Object.fromEntries(
  Object.entries(maps).map(([path, raw]) => [path.split('/').at(-1)!, raw]),
)
