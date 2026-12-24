const symbols = {
  thug: '<path d="M6.5 16.7 12 10l1.2-3.3 2.4-2 2.7 1.1 1 2.7-2 2.4-3.3 1.2-6.7 5.6z" fill="#fff3da" stroke="none"/>',
  cautious_fighter: '<path d="m8 16 2-2m-2-2 4 4m-2-2 1-3 7-5-5 7z" stroke-width="1.05"/>',
  archer: '<path d="M7 5c6 0 10 4 10 11L7 5zM7 16l9-9m-4 0h4v4"/>',
}

export const archetypeBadges = new Map(
  Object.entries(symbols).map(([profileId, symbol]) => {
    const artwork = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="11" fill="#251c20" stroke="#ff9480"/>
      <g fill="none" stroke="#fff3da" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${symbol}</g>
    </svg>`
    return [profileId, 'data:image/svg+xml,' + encodeURIComponent(artwork)]
  }),
)

export function archetypeBadgeSource(profileId: string) {
  return archetypeBadges.get(profileId)
}

export function archetypeBadge(profileId: string) {
  const src = archetypeBadgeSource(profileId)
  return src ? `<img class="archetype-badge" src="${src}" alt="" draggable="false"/>` : ''
}
