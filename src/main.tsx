import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import '@fortawesome/fontawesome-free/css/all.min.css'
import './assets/css/index.scss'
import App from './App.tsx'
import ThemeProvider from './context/ThemeProvider'
import { store } from './store/store'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </Provider>
  </StrictMode>,
)
