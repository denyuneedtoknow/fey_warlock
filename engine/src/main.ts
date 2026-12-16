import '@fontsource/alegreya/600.css'
import '@fontsource/ibm-plex-mono/600.css'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/600.css'
import './ui/style.css'
import { loadContent } from './content'
import { mount } from './ui'

const root = document.querySelector<HTMLElement>('#game')!
try {
  mount(root, loadContent())
} catch (error) {
  root.setAttribute('role', 'alert')
  root.textContent = 'Не вдалося відкрити сутичку. ' + String(error)
  console.error(error)
}
