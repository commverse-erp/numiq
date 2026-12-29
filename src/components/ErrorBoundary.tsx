import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected application error.' };
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught error:', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    let detail = this.state.message;
    try {
      const parsed = JSON.parse(this.state.message);
      if (parsed && parsed.error) {
        detail = `${parsed.error} (Operation: ${parsed.operationType || 'unknown'} on ${parsed.path || 'database'})`;
      }
    } catch {
      // Plain error message
    }
    return (
      <div className="min-h-screen bg-[#FCF9F6] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-[#F5ECE5] border border-[#E5D5C8] shadow-md rounded-2xl p-6">
          <div className="flex items-center gap-3 text-[#8E3B2E] mb-3">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-lg font-bold text-[#421F15]">Something went wrong</h2>
          </div>
          <p className="text-sm text-[#59443B] mb-5 break-words">{detail}</p>
          <button
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#1B4332] text-white text-sm font-semibold rounded-md hover:bg-[#122E22] transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Reload Application
          </button>
        </div>
      </div>
    );
  }
}
