import React from 'react';

interface BibleReaderErrorBoundaryState {
  hasError: boolean;
}

export class BibleReaderErrorBoundary extends React.Component<
  React.PropsWithChildren,
  BibleReaderErrorBoundaryState
> {
  state: BibleReaderErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): BibleReaderErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Bible reader render failure:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <section role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
          <h2 className="font-semibold">The Bible reader could not be opened</h2>
          <p className="mt-2 text-sm">The rest of Ecclesia Register is still available. Try opening the reader again. Your saved Bible notes and progress have not been intentionally changed.</p>
          <button
            type="button"
            className="mt-4 rounded-lg bg-amber-900 px-4 py-2 text-sm font-medium text-white"
            onClick={() => this.setState({ hasError: false })}
          >
            Try again
          </button>
        </section>
      );
    }
    return this.props.children;
  }
}
