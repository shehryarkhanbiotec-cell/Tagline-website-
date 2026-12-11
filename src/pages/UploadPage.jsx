import { CheckCircle2, Film, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import {
  createPendingVideoRecord,
  fetchCategories,
  updateVideoTranscodeResult,
} from '../lib/catalogService.js';
import { REGIONAL_LANGUAGES } from '../lib/constants.js';
import { auth, authFetch } from '../lib/firebase.js';

const MAX_VIDEO_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB
const MAX_THUMB_BYTES = 8 * 1024 * 1024; // 8 MB

function formatFileSize(bytes) {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function uploadMediaWithProgress(formData, onProgress) {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first.');
  }
  const token = await user.getIdToken();

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && parsed.jobId && parsed.videoId) {
          resolve({
            jobId: parsed.jobId,
            videoId: parsed.videoId,
            rawVideoPath: parsed.rawVideoPath ?? '',
            thumbnailUrl: parsed.thumbnailUrl ?? '',
          });
        } else {
          reject(new Error(parsed.error || 'Video upload failed.'));
        }
      } catch {
        reject(new Error('Video upload failed.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error during upload.'));
    xhr.send(formData);
  });
}

export function UploadPage({ onNavigate }) {
  const { authReady, firebaseUser, creatorProfile, emailNeedsVerification } = useAuth();
  const [categories, setCategories] = useState([]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [language, setLanguage] = useState('Hindko');
  const [categoryId, setCategoryId] = useState('short-films');
  const [videoFile, setVideoFile] = useState(null);
  const [thumbFile, setThumbFile] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(null);
  const [stageLabel, setStageLabel] = useState(null);
  const [completedVideoId, setCompletedVideoId] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchCategories()
      .then((cats) => {
        setCategories(cats);
        if (cats.length > 0 && !cats.some((c) => c.id === categoryId)) {
          setCategoryId(cats[0].id);
        }
      })
      .catch(console.error);
  }, [categoryId]);

  if (!authReady) {
    return (
      <main className="max-w-2xl mx-auto px-6 py-16 text-sm text-[#9F9EA8]">
        Loading creator studio...
      </main>
    );
  }

  if (!firebaseUser) {
    return (
      <main className="max-w-xl mx-auto px-6 py-16">
        <div className="bg-[#101014] border border-white/10 rounded-2xl p-8 text-center">
          <h1 className="text-2xl font-semibold mb-3">Creator sign-in required</h1>
          <p className="text-sm text-[#9F9EA8] mb-6">
            Sign in and complete your creator registration before uploading films.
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

  if (emailNeedsVerification || !creatorProfile) {
    return (
      <main className="max-w-xl mx-auto px-6 py-16">
        <div className="bg-[#101014] border border-white/10 rounded-2xl p-8 text-center">
          <h1 className="text-2xl font-semibold mb-3">Complete Creator Registration</h1>
          <p className="text-sm text-[#9F9EA8] mb-6">
            You need a verified creator profile before submitting films to Tagline.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/creator/register')}
            className="px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#08080A] text-sm font-semibold hover:bg-[#F2BC57] cursor-pointer"
          >
            Register as Creator
          </button>
        </div>
      </main>
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!videoFile || !thumbFile) {
      setError('Select both a video file (MP4/MOV/WebM) and a thumbnail image.');
      return;
    }

    if (videoFile.size > MAX_VIDEO_BYTES) {
      setError('Video file exceeds the 5 GB upload limit.');
      return;
    }
    if (thumbFile.size > MAX_THUMB_BYTES) {
      setError('Thumbnail image must be under 8 MB.');
      return;
    }

    const selectedCategory = categories.find((c) => c.id === categoryId) ?? {
      id: categoryId,
      name: 'Short Films',
    };

    setError(null);
    setCompletedVideoId(null);
    setSubmitting(true);
    setUploadPercent(0);
    setStageLabel('Uploading video & thumbnail...');

    const videoId = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    try {
      const formData = new FormData();
      formData.append('videoId', videoId);
      formData.append('video', videoFile);
      formData.append('thumbnail', thumbFile);

      const uploadData = await uploadMediaWithProgress(formData, (pct) => {
        setUploadPercent(pct);
        setStageLabel(`Uploading video & thumbnail (${pct}%)...`);
      });
      setUploadPercent(null);

      setStageLabel('Saving submission record (PENDING review)...');
      await createPendingVideoRecord({
        videoId: uploadData.videoId,
        creatorId: creatorProfile.id,
        creatorName: creatorProfile.displayName,
        categoryId: selectedCategory.id,
        categoryName: selectedCategory.name,
        title,
        description,
        language,
        thumbnailUrl: uploadData.thumbnailUrl,
        rawVideoPath: uploadData.rawVideoPath,
      });

      setStageLabel('Transcoding HLS streams (240p, 360p, 480p, 720p, 1080p)...');

      // Poll FFmpeg transcoding job until READY or FAILED
      let finished = false;
      while (!finished) {
        await new Promise((r) => setTimeout(r, 1500));
        const jobRes = await authFetch(`/api/media/jobs/${uploadData.jobId}`);
        if (!jobRes.ok) {
          throw new Error('Unable to read FFmpeg job status.');
        }
        const job = await jobRes.json();

        if (job.status === 'READY') {
          await updateVideoTranscodeResult({
            videoId: uploadData.videoId,
            processingStatus: 'READY',
            hlsMasterUrl: job.hlsMasterUrl,
            durationSeconds: job.durationSeconds,
            renditions: job.renditions,
          });
          finished = true;
        } else if (job.status === 'FAILED') {
          await updateVideoTranscodeResult({
            videoId: uploadData.videoId,
            processingStatus: 'FAILED',
            hlsMasterUrl: '',
            durationSeconds: 0,
            processingError: job.error || 'FFmpeg transcode failed',
          });
          throw new Error(job.error || 'FFmpeg conversion failed.');
        }
      }

      setCompletedVideoId(uploadData.videoId);
      setTitle('');
      setDescription('');
      setVideoFile(null);
      setThumbFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSubmitting(false);
      setUploadPercent(null);
      setStageLabel(null);
    }
  };

  return (
    <main className="max-w-3xl mx-auto px-6 py-12">
      <div className="bg-[#101014] border border-white/10 rounded-2xl p-8">
        <h1 className="text-2xl font-semibold text-[#F5F4F0] mb-2">Upload a Film</h1>
        <p className="text-sm text-[#9F9EA8] mb-8">
          Uploaded films are converted into 240p–1080p HLS streams and placed in the moderation
          queue (<span className="font-mono text-[#E5A93C]">PENDING</span>) until approved by an
          admin.
        </p>

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-950/40 border border-red-500/30 text-xs text-red-200">
            {error}
          </div>
        )}

        {completedVideoId && (
          <div className="mb-6 p-5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium text-[#F5F4F0]">
                  Film converted to 5 HLS qualities and queued for approval
                </p>
                <p className="text-xs text-[#A1A1AA] mt-1">
                  You can preview your HLS stream or monitor status from your creator profile.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(`/watch/${completedVideoId}`)}
              className="px-4 py-2 rounded-lg bg-[#E5A93C] text-[#08080A] text-xs font-semibold hover:bg-[#F2BC57] whitespace-nowrap cursor-pointer"
            >
              Preview Stream
            </button>
          </div>
        )}

        {stageLabel && (
          <div className="mb-6 p-4 rounded-xl bg-[#17171C] border border-[#E5A93C]/30 space-y-2.5 text-xs text-[#F5F4F0]">
            <div className="flex items-center gap-3">
              <Loader2 className="w-4 h-4 text-[#E5A93C] animate-spin shrink-0" aria-hidden="true" />
              <span>{stageLabel}</span>
            </div>
            {uploadPercent !== null && (
              <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#E5A93C] transition-[width] duration-150"
                  style={{ width: `${uploadPercent}%` }}
                />
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="film-title" className="block text-xs text-[#A1A1AA] mb-1.5">
              Film Title
            </label>
            <input
              id="film-title"
              type="text"
              required
              minLength={2}
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Winter Voices of Balakot"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="film-category" className="block text-xs text-[#A1A1AA] mb-1.5">
                Category
              </label>
              <select
                id="film-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="film-language" className="block text-xs text-[#A1A1AA] mb-1.5">
                Spoken Language
              </label>
              <select
                id="film-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
              >
                {REGIONAL_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="film-desc" className="block text-xs text-[#A1A1AA] mb-1.5">
              Synopsis (10–2000 characters)
            </label>
            <textarea
              id="film-desc"
              required
              minLength={10}
              maxLength={2000}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the story, location, and filmmakers involved..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-xl bg-[#08080A] border border-white/10">
              <label htmlFor="film-video" className="block text-xs font-medium text-[#F5F4F0] mb-2">
                Video File (MP4, MOV, WebM · up to 5 GB)
              </label>
              <input
                id="film-video"
                type="file"
                required
                accept="video/mp4,video/quicktime,video/webm"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  if (file && file.size > MAX_VIDEO_BYTES) {
                    setError('Video file exceeds the 5 GB upload limit.');
                    e.target.value = '';
                    setVideoFile(null);
                    return;
                  }
                  setError(null);
                  setVideoFile(file);
                }}
                className="w-full text-xs text-[#A1A1AA] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#17171C] file:text-[#F5F4F0] cursor-pointer"
              />
              {videoFile && (
                <p className="text-xs text-[#E5A93C] mt-2 truncate">
                  {videoFile.name} ({formatFileSize(videoFile.size)})
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl bg-[#08080A] border border-white/10">
              <label htmlFor="film-thumb" className="block text-xs font-medium text-[#F5F4F0] mb-2">
                Thumbnail Poster (JPEG, PNG, WebP)
              </label>
              <input
                id="film-thumb"
                type="file"
                required
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setThumbFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs text-[#A1A1AA] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#17171C] file:text-[#F5F4F0] cursor-pointer"
              />
              {thumbFile && (
                <p className="text-xs text-[#E5A93C] mt-2 truncate">{thumbFile.name}</p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-3 rounded-xl bg-[#E5A93C] text-[#08080A] text-sm font-semibold hover:bg-[#F2BC57] transition-colors inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            <Film className="w-4 h-4" aria-hidden="true" />
            {submitting ? 'Uploading & Converting...' : 'Submit Film for Review'}
          </button>
        </form>
      </div>
    </main>
  );
}
