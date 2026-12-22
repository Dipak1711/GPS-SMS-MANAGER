import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initStorage } from './services/bootstrap'
import { errorMessage } from './services/errors'

const root = createRoot(document.getElementById('root')!)

initStorage()
  .then(() =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  )
  .catch((e) => {
    root.render(
      <div style={{ padding: 32, fontFamily: 'system-ui' }}>
        <h1 style={{ fontSize: 20, fontWeight: 600 }}>Could not start GPS SMS Manager</h1>
        <p style={{ marginTop: 8, color: '#475569' }}>{errorMessage(e)}</p>
      </div>,
    )
  })
