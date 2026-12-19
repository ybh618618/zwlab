import { createRoot } from 'react-dom/client'
import App from './app-v2/App'
import { installSound } from './audio'

installSound()
createRoot(document.getElementById('root')!).render(<App />)
