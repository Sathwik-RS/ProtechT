import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMessage = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(displayMessage) as { error?: string };
      if (parsed.error) displayMessage = parsed.error;
    } catch {
      // keep raw message
    }
    return { hasError: true, message: displayMessage };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ProTechT ErrorBoundary:', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-[#111614] text-[#E7EAE5] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#202725] border border-[#2E3834] p-8">
            <div className="flex items-center gap-3 mb-4 text-[#B49A57]">
              <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <h1 className="text-2xl font-semibold tracking-tight text-[#E7EAE5]">
                Application Interrupted
              </h1>
            </div>
            <p className="text-sm text-[#AAB2AD] leading-relaxed mb-6">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#26372D] hover:bg-[#31473A] text-[#E7EAE5] text-sm font-medium border border-[#3B5244] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reload Application
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
