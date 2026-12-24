import type { Placement } from '../content'
import { archetypeBadge } from '../ui/archetypeBadges'
import { paintedPortraits } from '../ui/portraits'

export function placementPortrait(unit: Pick<Placement, 'profileId' | 'portraitId'>) {
  return paintedPortraits.get(unit.portraitId ?? unit.profileId) ?? paintedPortraits.get(unit.profileId)!
}

export function portraitThumbnail(profileId: string, portraitId?: string) {
  const { src } = placementPortrait({ profileId, portraitId })
  return `<span class="ed-portrait"><img draggable="false" alt="" src="${src}"/>${archetypeBadge(profileId)}</span>`
}
