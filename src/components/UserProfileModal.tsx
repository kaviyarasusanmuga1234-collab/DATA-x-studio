import React, { useEffect, useState } from 'react';
import { User, Shield, Briefcase, FileText, Check, X } from 'lucide-react';
import { sanitizeAvatarUrl } from '../engine/imageResolver';
import { SafeImage } from './SafeImage';

export interface UserProfileData {
  name: string;
  role: string;
  bio: string;
  avatarUrl?: string;
}

interface UserProfileModalProps {
  isOpen: boolean;
  profile: UserProfileData;
  onClose: () => void;
  onSave: (updated: UserProfileData) => void;
}

export function UserProfileModal({
  isOpen,
  profile,
  onClose,
  onSave,
}: UserProfileModalProps) {
  const [name, setName] = useState(profile.name || 'Workspace Architect');
  const [role, setRole] = useState(profile.role || 'Principal Database & AI Architect');
  const [bio, setBio] = useState(profile.bio || 'Building mission-critical enterprise systems with Jarvis Code Studio.');
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl || '');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(profile.name || 'Workspace Architect');
    setRole(profile.role || 'Principal Database & AI Architect');
    setBio(profile.bio || 'Building mission-critical enterprise systems with Jarvis Code Studio.');
    setAvatarUrl(profile.avatarUrl || '');
  }, [isOpen, profile]);

  if (!isOpen) return null;

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({ name, role, bio, avatarUrl });
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 600);
  };

  return (
    <div
      role="dialog"
      aria-label="User Profile Settings"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#2A3055] bg-white dark:bg-[#0F1222] shadow-2xl p-6 space-y-5 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#1E223D]">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 inline-flex items-center justify-center text-white shadow-md">
              <User className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Architect User Profile
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Local Workspace Session
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile modal"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4 text-xs">
          <div className="flex items-center gap-4">
            <div className="relative w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-700 text-white flex items-center justify-center text-lg font-bold shadow-lg overflow-hidden shrink-0">
              <SafeImage
                src={sanitizeAvatarUrl(avatarUrl)}
                alt="Avatar"
                className="w-full h-full object-cover"
                fallback={<span>{name.slice(0, 2).toUpperCase()}</span>}
              />
            </div>
            <div className="flex-1 space-y-1">
              <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Avatar Image URL
              </label>
              <input
                id="profile-avatar-url"
                name="avatarUrl"
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://example.com/avatar.png"
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-[#252B48] bg-slate-50 dark:bg-[#13172B] text-slate-800 dark:text-slate-100 focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>

          <label className="block space-y-1">
            <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
              <User className="w-3.5 h-3.5 text-violet-500" />
              <span>Full Name</span>
            </div>
            <input
              id="profile-full-name"
              name="fullName"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-[#252B48] bg-slate-50 dark:bg-[#13172B] text-slate-800 dark:text-slate-100 focus:outline-none focus:border-violet-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
              <Briefcase className="w-3.5 h-3.5 text-emerald-500" />
              <span>Professional Role</span>
            </div>
            <input
              id="profile-role"
              name="professionalRole"
              type="text"
              required
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-[#252B48] bg-slate-50 dark:bg-[#13172B] text-slate-800 dark:text-slate-100 focus:outline-none focus:border-violet-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
              <FileText className="w-3.5 h-3.5 text-sky-500" />
              <span>Professional Bio</span>
            </div>
            <textarea
              id="profile-bio"
              name="professionalBio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-[#252B48] bg-slate-50 dark:bg-[#13172B] text-slate-800 dark:text-slate-100 focus:outline-none focus:border-violet-500 resize-none"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#1E223D]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-[#252B48] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-semibold shadow-lg hover:brightness-110 inline-flex items-center gap-1.5"
            >
              {saved ? <Check className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
              <span>{saved ? 'Saved Profile' : 'Save Profile'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
