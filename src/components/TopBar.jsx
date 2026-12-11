import { LogOut, ShieldCheck, Upload, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';

export function TopBar({ currentPath, onNavigate }) {
  const { firebaseUser, creatorProfile, isAdmin, signOutUser } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const linkClass = (active) =>
    `text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
      active
        ? 'text-[#E5A93C] underline underline-offset-8 decoration-[#E5A93C]'
        : 'text-[#A1A1AA] hover:text-[#F5F4F0]'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-[#08080A]/90 backdrop-blur-md border-b border-white/8">
      <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          className="text-xl font-bold tracking-tight text-[#F5F4F0] whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Tagline
        </a>

        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            className={linkClass(currentPath === '/')}
          >
            Browse
          </a>
          <a
            href="/creators"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/creators');
            }}
            className={linkClass(currentPath.startsWith('/creator') && currentPath !== '/creator/register')}
          >
            Creators
          </a>
          <a
            href="/upload"
            onClick={(e) => {
              e.preventDefault();
              onNavigate(creatorProfile ? '/upload' : '/creator/register');
            }}
            className={linkClass(currentPath === '/upload' || currentPath === '/creator/register')}
          >
            {creatorProfile ? 'Upload' : 'Submit Film'}
          </a>
          {isAdmin && (
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/admin');
              }}
              className={linkClass(currentPath === '/admin')}
            >
              Moderation
            </a>
          )}
        </nav>

        <div className="relative shrink-0">
          {!firebaseUser ? (
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="px-4 py-2 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold hover:bg-[#F2BC57] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          ) : (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="px-4 py-2 rounded-lg bg-[#17171C] border border-white/10 text-xs font-medium text-[#F5F4F0] hover:border-[#E5A93C]/50 transition-colors whitespace-nowrap shrink-0 max-w-[180px] truncate cursor-pointer"
              >
                {creatorProfile?.displayName || firebaseUser.displayName || firebaseUser.email}
              </button>

              {menuOpen && (
                <div
                  className="absolute right-0 mt-2 w-56 rounded-xl bg-[#121216] border border-white/10 shadow-2xl py-2 z-50"
                  onMouseLeave={() => setMenuOpen(false)}
                >
                  {creatorProfile ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigate(`/creator/${creatorProfile.id}`);
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs text-[#F5F4F0] hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                      >
                        <UserCheck className="w-4 h-4 text-[#E5A93C]" aria-hidden="true" />
                        Creator Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigate('/upload');
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs text-[#F5F4F0] hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Upload className="w-4 h-4 text-[#E5A93C]" aria-hidden="true" />
                        Upload Film
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onNavigate('/creator/register');
                      }}
                      className="w-full px-4 py-2.5 text-left text-xs text-[#F5F4F0] hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4 text-[#E5A93C]" aria-hidden="true" />
                      Become a Creator
                    </button>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onNavigate('/admin');
                      }}
                      className="w-full px-4 py-2.5 text-left text-xs text-[#F5F4F0] hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#E5A93C]" aria-hidden="true" />
                      Moderation Queue
                    </button>
                  )}

                  <div className="my-1 border-t border-white/8" />
                  <button
                    type="button"
                    onClick={async () => {
                      setMenuOpen(false);
                      await signOutUser();
                      onNavigate('/');
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs text-[#A1A1AA] hover:text-[#F5F4F0] hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
