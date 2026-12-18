import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { queryClient } from './core/query'
import { ThemeProvider } from './core/theme'
import { ToastProvider } from './core/toast'
import { AuthProvider } from './core/auth'
import { ErrorBoundary } from './components/ErrorBoundary'
import App from './App'
import './styles.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <MotionConfig reducedMotion="user">
          <ThemeProvider><ToastProvider><AuthProvider><ErrorBoundary><App /></ErrorBoundary></AuthProvider></ToastProvider></ThemeProvider>
        </MotionConfig>
      </QueryClientProvider>
    </BrowserRouter>
  </React.StrictMode>
)
