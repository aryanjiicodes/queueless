import { Component, type ErrorInfo, type ReactNode } from 'react';
import { QueuelessLogo } from '../brand/QueuelessLogo';
import { ActionButton } from './ActionButton';
import { ErrorAlert } from './ErrorAlert';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Queueless UI error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-gutter-xl">
          <div className="w-full max-w-[460px] rounded-lg bg-surface-card border border-border-subtle p-gutter-xl flex flex-col gap-gutter-md">
            <QueuelessLogo />
            <ErrorAlert
              title="Something went wrong"
              message={this.state.message}
            />
            <div className="grid grid-cols-2 gap-gutter-sm">
              <ActionButton
                variant="outline"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  window.location.href = '/';
                }}
              >
                Return home
              </ActionButton>
              <ActionButton
                variant="primary"
                onClick={() => window.location.reload()}
              >
                Reload page
              </ActionButton>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
