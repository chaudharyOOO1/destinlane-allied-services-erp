import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {import.meta.env.REVIEW_ONLY&&<div className="relative z-[100] bg-amber-100 p-2 text-center text-xs font-medium text-amber-950">Offline preview · Example data only · Changes cannot be saved. Do not enter real information.</div>}
    <App />
  </StrictMode>,
)
