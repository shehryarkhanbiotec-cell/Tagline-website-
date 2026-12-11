import { useState } from 'react';
import { CreatorAvatar } from '../components/MediaFrame.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { registerCreatorProfile } from '../lib/catalogService.js';
import { authFetch } from '../lib/firebase.js';

export function CreatorRegisterPage({ onNavigate }) {
  const {
    authReady,
    firebaseUser,
    creatorProfile,
    emailNeedsVerification,
    resendVerificationEmail,
    refreshProfile,
  } = useAuth();

  const [displayName, setDisplayName] = useState(firebaseUser?.displayName ?? '');
  const [region, setRegion] = useState('Mansehra, Hazara');
  const [bio, setBio] = useState('');
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  if (!authReady) {
    return (
      <main className="max-w-2xl mx-auto px-6 py-16 text-sm text-[#9F9EA8]">
        Checking your account...
      </main>
    );
  }

  if (!firebaseUser) {
    return (
      <main className="max-w-xl mx-auto px-6 py-16">
        <div className="bg-[#101014] border border-white/10 rounded-2xl p-8 text-center">
          <h1 className="text-2xl font-semibold mb-3">Sign in to become a Tagline creator</h1>
          <p className="text-sm text-[#9F9EA8] mb-6">
            Create your filmmaker profile to upload regional films and documentaries.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/login')}
            className="px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#08080A] text-sm font-semibold hover:bg-[#F2BC57] cursor-pointer"
          >
            Sign In
          </button>
        </div>
      </main>
    );
  }

  if (emailNeedsVerification) {
    return (
      <main className="max-w-xl mx-auto px-6 py-16">
        <div className="bg-[#101014] border border-[#E5A93C]/30 rounded-2xl p-8">
          <h1 className="text-xl font-semibold mb-2">Verify your email address</h1>
          <p className="text-sm text-[#A1A1AA] mb-6 leading-relaxed">
            Click the verification link sent to {firebaseUser.email}, then click Check Status below.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="px-4 py-2 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold hover:bg-[#F2BC57] cursor-pointer"
            >
              Check Verification Status
            </button>
            <button
              type="button"
              onClick={() => void resendVerificationEmail()}
              className="px-4 py-2 rounded-lg bg-[#17171C] border border-white/10 text-xs text-[#F5F4F0] hover:border-white/25 cursor-pointer"
            >
              Resend Email
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (creatorProfile) {
    return (
      <main className="max-w-xl mx-auto px-6 py-16">
        <div className="bg-[#101014] border border-white/10 rounded-2xl p-8">
          <h1 className="text-2xl font-semibold mb-2">You are already registered as a creator</h1>
          <p className="text-sm text-[#9F9EA8] mb-6">
            Profile active for {creatorProfile.displayName} ({creatorProfile.region}).
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/upload')}
              className="px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#08080A] text-sm font-semibold hover:bg-[#F2BC57] cursor-pointer"
            >
              Upload a Film
            </button>
            <button
              type="button"
              onClick={() => onNavigate(`/creator/${creatorProfile.id}`)}
              className="px-5 py-2.5 rounded-lg bg-[#17171C] border border-white/10 text-sm text-[#F5F4F0] hover:border-white/25 cursor-pointer"
            >
              View Profile
            </button>
          </div>
        </div>
      </main>
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      let avatarUrl = '';
      if (avatarFile) {
        const formData = new FormData();
        formData.append('avatar', avatarFile);
        const res = await authFetch('/api/media/avatar', {
          method: 'POST',
          body: formData,
        });
        if (!res.ok) {
          const payload = await res.json();
          throw new Error(payload.error || 'Avatar upload failed.');
        }
        const data = await res.json();
        avatarUrl = data.avatarUrl;
      }

      const created = await registerCreatorProfile({
        uid: firebaseUser.uid,
        displayName,
        bio,
        avatarUrl,
        region,
      });

      await refreshProfile();
      onNavigate(`/creator/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register creator profile.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="max-w-2xl mx-auto px-6 py-12">
      <div className="bg-[#101014] border border-white/10 rounded-2xl p-8">
        <h1 className="text-2xl font-semibold text-[#F5F4F0] mb-2">
          Register as a Tagline Creator
        </h1>
        <p className="text-sm text-[#9F9EA8] mb-8">
          Share your regional stories with viewers worldwide. Your public profile displays your
          name, region, bio, and approved films.
        </p>

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-950/40 border border-red-500/30 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="flex items-center gap-5">
            <CreatorAvatar
              src={avatarPreview}
              name={displayName || 'Creator'}
              className="w-16 h-16 text-base"
            />
            <div>
              <label htmlFor="creator-avatar" className="block text-xs text-[#A1A1AA] mb-1.5">
                Profile photo (optional, JPEG/PNG/WebP under 5 MB)
              </label>
              <input
                id="creator-avatar"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setAvatarFile(f);
                  if (f) {
                    setAvatarPreview(URL.createObjectURL(f));
                  }
                }}
                className="text-xs text-[#A1A1AA] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#17171C] file:text-[#F5F4F0] hover:file:bg-white/10 cursor-pointer"
              />
            </div>
          </div>

          <div>
            <label htmlFor="creator-name" className="block text-xs text-[#A1A1AA] mb-1.5">
              Filmmaker or Collective Name
            </label>
            <input
              id="creator-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g., Siran Valley Collective"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
            />
          </div>

          <div>
            <label htmlFor="creator-region" className="block text-xs text-[#A1A1AA] mb-1.5">
              City / Region
            </label>
            <input
              id="creator-region"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder="Mansehra, Hazara"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
            />
          </div>

          <div>
            <label htmlFor="creator-bio" className="block text-xs text-[#A1A1AA] mb-1.5">
              Biography (10–600 characters)
            </label>
            <textarea
              id="creator-bio"
              required
              minLength={10}
              maxLength={600}
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell viewers about the stories, dialects, and communities behind your films..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-3 rounded-xl bg-[#E5A93C] text-[#08080A] text-sm font-semibold hover:bg-[#F2BC57] transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Creating Creator Profile...' : 'Complete Creator Registration'}
          </button>
        </form>
      </div>
    </main>
  );
}
