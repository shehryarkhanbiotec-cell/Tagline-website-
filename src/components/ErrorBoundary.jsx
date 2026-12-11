import { Component } from 'react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
    };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Tagline ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#08080A] text-[#F5F4F0] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#101014] border border-white/10 rounded-xl p-8">
            <h1 className="text-2xl font-semibold mb-3">Unable to display this view</h1>
            <p className="text-sm text-[#A1A1AA] leading-relaxed mb-6">
              Something interrupted the cinema player or catalog request. You can reload the page or
              return to the home screen.
            </p>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#08080A] text-sm font-semibold hover:bg-[#F2BC57] transition-colors cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
