import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import './styles/theme.css'
import { App } from './App'

const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')

const router = createBrowserRouter([{ path: '*', Component: App }])
createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
