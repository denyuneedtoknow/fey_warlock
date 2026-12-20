import '@fontsource/alegreya/600.css'
import '@fontsource/ibm-plex-mono/600.css'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/600.css'
import './ui/style.css'
import { randomEncounter } from './editor/library'
import { mount } from './ui'

const root = document.querySelector<HTMLElement>('#game')!
try {
  if (location.pathname.replace(/\/$/, '').endsWith('/editor')) {
    const { mountEditor } = await import('./editor')
    mountEditor(root)
  } else {
    const content = randomEncounter()
    document.title = content.name + ' · Fey Warlock'
    mount(root, content)
  }
} catch (error) {
  root.setAttribute('role', 'alert')
  root.textContent = 'Не вдалося відкрити сутичку. ' + String(error)
  console.error(error)
}
