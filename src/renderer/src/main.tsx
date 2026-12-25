import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { anotarErroresSueltos, Protector } from './components/Protector'
import './styles.css'

anotarErroresSueltos()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Protector entero>
      <App />
    </Protector>
  </React.StrictMode>
)
