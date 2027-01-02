import '@fontsource/alegreya/600.css'
import '@fontsource/ibm-plex-mono/600.css'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/600.css'
import './ui/style.css'
import { loadLibrary, randomEncounter } from './editor/library'
import { mount } from './ui'
import { loadPort } from './ui/port'

const root = document.querySelector<HTMLElement>('#game')!
try {
  const library = await loadLibrary()
  if (library.errors.length) console.warn(library.errors.join('\n'))
  if (location.pathname.replace(/\/$/, '').endsWith('/editor')) {
    const [{ mountEditor }] = await Promise.all([import('./editor'), loadPort()])
    const notices = library.count ? ['Перенесено мап у content/encounters/ — ' + library.count] : []
    mountEditor(root, [...notices, ...library.errors].join(' · '))
  } else {
    const content = randomEncounter(library.maps)
    await loadPort(Object.values(content.cells))
    document.title = content.name + ' · Fey Warlock'
    mount(root, content)
  }
} catch (error) {
  root.setAttribute('role', 'alert')
  root.textContent = 'Не вдалося відкрити сутичку. ' + String(error)
  console.error(error)
}
