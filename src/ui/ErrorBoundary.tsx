import { Component, type ReactNode } from 'react';

/**
 * Keeps one failing piece (for example a lazy-loaded chunk on a bad connection) from blanking the whole app.
 * Used twice: around the whole app in main.tsx (fallback = Reload screen) and around the lazy command palette in
 * App.tsx (onError closes it and shows a toast). Class component because React only has error boundaries as classes.
 * onError is for side effects (closing, toasting) and runs once per failure, after the fallback is chosen.
 * Pinned by tests/ui.test.tsx, 'a broken piece shows a message instead of blanking the app'.
 */
export default class ErrorBoundary extends Component<
  { children: ReactNode; fallback: (reset: () => void) => ReactNode; onError?: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError?.(); }
  reset = () => this.setState({ failed: false });
  render() { return this.state.failed ? this.props.fallback(this.reset) : this.props.children; }
}
