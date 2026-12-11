import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import Embed from './pages/Embed'
import './theme.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {window.location.pathname.startsWith('/e/') ? <Embed id={window.location.pathname.slice(3)} /> : <App />}
  </React.StrictMode>,
)
