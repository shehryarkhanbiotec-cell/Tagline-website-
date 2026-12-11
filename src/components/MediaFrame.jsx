import { Film, User } from 'lucide-react';
import { useState } from 'react';

export function FilmPoster({ src, title, subtitle, className = '' }) {
  const [failed, setFailed] = useState(false);
  const showFallback = !src || failed;

  return (
    <div className={`relative overflow-hidden bg-[#17171C] ${className}`}>
      {showFallback ? (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-[#1B1813] via-[#121216] to-[#08080A] text-center">
          <Film className="w-8 h-8 text-[#E5A93C]/70 mb-3" aria-hidden="true" />
          <span className="text-sm font-medium text-[#F5F4F0]/90 line-clamp-2">{title}</span>
          {subtitle && <span className="text-xs text-[#9F9EA8] mt-1">{subtitle}</span>}
        </div>
      ) : (
        <img
          src={src}
          alt={title}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      )}
    </div>
  );
}

export function CreatorAvatar({ src, name, className = 'w-14 h-14' }) {
  const [failed, setFailed] = useState(false);
  const isDefault = !src || src === '/media/avatars/default' || failed;
  const initials = String(name || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div
      className={`relative overflow-hidden rounded-full bg-[#1B1914] border border-white/10 flex items-center justify-center shrink-0 ${className}`}
    >
      {isDefault ? (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#231D12] to-[#101014] text-[#E5A93C] font-semibold tracking-wide">
          {initials || <User className="w-5 h-5" aria-hidden="true" />}
        </div>
      ) : (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      )}
    </div>
  );
}
