import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { TopBar } from './components/TopBar.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { AdminPage } from './pages/AdminPage.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { CreatorProfilePage, CreatorsDirectoryPage } from './pages/CreatorProfilePage.jsx';
import { CreatorRegisterPage } from './pages/CreatorRegisterPage.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { UploadPage } from './pages/UploadPage.jsx';
import { WatchPage } from './pages/WatchPage.jsx';
import { WatchPartyPage } from './pages/WatchPartyPage.jsx';

function getCurrentRoute() {
  return `${window.location.pathname || '/'}${window.location.search || ''}`;
}

function TaglineRouter() {
  const [route, setRoute] = useState(getCurrentRoute);

  useEffect(() => {
    const onPopState = () => {
      setRoute(getCurrentRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextPath) => {
    if (nextPath !== getCurrentRoute()) {
      window.history.pushState({}, '', nextPath);
      setRoute(nextPath);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const [pathname, searchString = ''] = route.split('?');

  const renderPage = () => {
    if (pathname === '/' || pathname === '') {
      return <HomePage onNavigate={navigate} />;
    }
    if (pathname === '/login') {
      return <AuthPage mode="login" onNavigate={navigate} />;
    }
    if (pathname === '/signup') {
      return <AuthPage mode="signup" onNavigate={navigate} />;
    }
    if (pathname === '/creator/register') {
      return <CreatorRegisterPage onNavigate={navigate} />;
    }
    if (pathname === '/creators') {
      return <CreatorsDirectoryPage onNavigate={navigate} />;
    }
    if (pathname.startsWith('/creator/')) {
      const creatorId = decodeURIComponent(pathname.slice('/creator/'.length));
      return <CreatorProfilePage creatorId={creatorId} onNavigate={navigate} />;
    }
    if (pathname === '/upload') {
      return <UploadPage onNavigate={navigate} />;
    }
    if (pathname.startsWith('/watch/')) {
      const videoId = decodeURIComponent(pathname.slice('/watch/'.length));
      return <WatchPage videoId={videoId} onNavigate={navigate} />;
    }
    if (pathname.startsWith('/party/')) {
      const roomId = decodeURIComponent(pathname.slice('/party/'.length));
      const params = new URLSearchParams(searchString);
      const fallbackVideoId = params.get('v') || '';
      return (
        <WatchPartyPage
          roomId={roomId}
          fallbackVideoId={fallbackVideoId}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/admin') {
      return <AdminPage onNavigate={navigate} />;
    }

    return <HomePage onNavigate={navigate} />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#08080A] text-[#F5F4F0]">
      <TopBar currentPath={pathname} onNavigate={navigate} />
      <div className="flex-1">{renderPage()}</div>
      <footer className="border-t border-white/8 py-8 px-6 text-xs text-[#71717A]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <span>Tagline · Regional &amp; Independent Cinema from Hazara &amp; Beyond</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="hover:text-[#F5F4F0] cursor-pointer"
            >
              Browse
            </button>
            <button
              type="button"
              onClick={() => navigate('/creators')}
              className="hover:text-[#F5F4F0] cursor-pointer"
            >
              Creators
            </button>
            <button
              type="button"
              onClick={() => navigate('/creator/register')}
              className="hover:text-[#F5F4F0] cursor-pointer"
            >
              Become a Creator
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <TaglineRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
