import { Component, type ErrorInfo, type PropsWithChildren } from 'react'
import { ErrorState } from './FeedbackStates'

export class ErrorBoundary extends Component<PropsWithChildren, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Module boundary caught an error', { error, info }) }
  render() {
    if (this.state.error) {
      return (
        <ErrorState
          title="This module hit a problem"
          description="Your work outside this view is safe. Reload this module to continue."
          retry={() => { this.setState({ error: null }); window.location.reload() }}
        />
      )
    }
    return this.props.children
  }
}
