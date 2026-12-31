/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { VOICE_DATA } from './constants';
import Carousel3D from './components/Carousel3D';
import GridView from './components/GridView';
import FilterBar from './components/FilterBar';
import VoiceFinder from './components/VoiceFinder';
import PersonalVoiceStudio from './components/PersonalVoiceStudio';
import CpHandoffPipeline from './components/CpHandoffPipeline';
import LiveHandoutReader from './components/LiveHandoutReader';
import StaffGuideDoc from './components/StaffGuideDoc';
import FirebaseErrorBoundary from './components/FirebaseErrorBoundary';
import { FilterState, AiRecommendation, PersonalVoiceProfile } from './types';
import { auth, signInWithGoogle, signOutUser } from './utils/firebase';
import {
  deleteCloudPersonalVoice,
  listCloudPersonalVoices,
  saveCloudPersonalVoice,
} from './utils/handoutStorage';
import { Info } from 'lucide-react';

const PERSONAL_VOICES_STORAGE_KEY = 'voice_library_personal_voices_v1';

function loadPersonalVoices(): PersonalVoiceProfile[] {
  try {
    const raw = localStorage.getItem(PERSONAL_VOICES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p: any): p is PersonalVoiceProfile =>
        p &&
        typeof p.id === 'string' &&
        typeof p.name === 'string' &&
        typeof p.baseVoice === 'string' &&
        p.eq &&
        typeof p.eq === 'object'
    );
  } catch {
    return [];
  }
}

const VALID_READER_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function getLiveReaderIdFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const qId = params.get('reader')?.trim() || '';
    if (VALID_READER_ID_RE.test(qId)) return qId;
    const pathMatch = window.location.pathname.match(/^\/reader\/([a-zA-Z0-9_-]{1,128})\/?$/);
    if (pathMatch?.[1]) return pathMatch[1];
  } catch {}
  return null;
}

const App: React.FC = () => {
  const [liveReaderId] = useState<string | null>(() => getLiveReaderIdFromUrl());
  const [activeTab, setActiveTab] = useState<'qr' | 'studio' | 'library' | 'guide'>('qr');
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiRecommendation | null>(null);
  const [showVoiceFinder, setShowVoiceFinder] = useState(false);
  const [voiceFinderMode, setVoiceFinderMode] = useState<'describe' | 'match'>('describe');
  const [viewMode, setViewMode] = useState<'carousel' | 'grid'>('grid');
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudVoiceIds, setCloudVoiceIds] = useState<Set<string>>(new Set());

  // Carousel state
  const [activeIndex, setActiveIndex] = useState(0);
  const [personalVoices, setPersonalVoices] = useState<PersonalVoiceProfile[]>(() =>
    loadPersonalVoices()
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !authUser?.uid) {
      setCloudVoiceIds(new Set());
      return;
    }
    let cancelled = false;
    void listCloudPersonalVoices(authUser.uid)
      .then((cloudVoices) => {
        if (cancelled) return;
        setCloudVoiceIds(new Set(cloudVoices.map((v) => v.id)));
        if (cloudVoices.length > 0) {
          setPersonalVoices((prev) => {
            const byId = new Map<string, PersonalVoiceProfile>();
            cloudVoices.forEach((v) => byId.set(v.id, v));
            prev.forEach((v) => {
              if (!byId.has(v.id)) byId.set(v.id, v);
            });
            return Array.from(byId.values()).slice(0, 20);
          });
        }
      })
      .catch((err) => console.warn('Could not load cloud personal voices:', err));

    return () => {
      cancelled = true;
    };
  }, [authReady, authUser?.uid]);

  useEffect(() => {
    try {
      localStorage.setItem(PERSONAL_VOICES_STORAGE_KEY, JSON.stringify(personalVoices));
    } catch {}
  }, [personalVoices]);

  const [filters, setFilters] = useState<FilterState>({
    gender: 'All',
    pitch: 'All',
    search: '',
  });

  // Theme Management
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const toggleTheme = () => setIsDarkMode(!isDarkMode);

  const uniqueGenders = useMemo(
    () => Array.from(new Set(VOICE_DATA.map((v) => v.analysis.gender))).sort(),
    []
  );
  const uniquePitches = useMemo(
    () => Array.from(new Set(VOICE_DATA.map((v) => v.analysis.pitch))).sort(),
    []
  );

  const filteredVoices = useMemo(() => {
    return VOICE_DATA.filter((voice) => {
      const matchGender = filters.gender === 'All' || voice.analysis.gender === filters.gender;
      const matchPitch = filters.pitch === 'All' || voice.analysis.pitch === filters.pitch;

      const searchLower = filters.search.toLowerCase();
      const matchSearch =
        filters.search === '' ||
        voice.name.toLowerCase().includes(searchLower) ||
        voice.characteristics.some((c) => c.toLowerCase().includes(searchLower)) ||
        voice.analysis.characteristics.some((c) => c.toLowerCase().includes(searchLower)) ||
        voice.analysis.gender.toLowerCase().startsWith(searchLower) ||
        voice.pitch.toLowerCase().includes(searchLower) ||
        voice.analysis.pitch.toLowerCase().includes(searchLower);

      return matchGender && matchPitch && matchSearch;
    });
  }, [filters]);

  useEffect(() => {
    setActiveIndex(0);
  }, [filteredVoices.length]);

  const handlePlayToggle = (voiceName: string) => {
    setPlayingVoice((current) => (current === voiceName ? null : voiceName));
  };

  const handleSavePersonalVoice = (profile: PersonalVoiceProfile) => {
    setPersonalVoices((prev) =>
      [profile, ...prev.filter((p) => p.id !== profile.id)].slice(0, 20)
    );
    if (authUser?.uid && authUser.emailVerified) {
      const existsInCloud = cloudVoiceIds.has(profile.id);
      void saveCloudPersonalVoice(authUser.uid, profile, existsInCloud)
        .then(() => {
          setCloudVoiceIds((prev) => new Set(prev).add(profile.id));
        })
        .catch((err) => console.warn('Could not save personal voice to cloud:', err));
    }
  };

  const handleDeletePersonalVoice = (id: string) => {
    setPersonalVoices((prev) => prev.filter((p) => p.id !== id));
    if (authUser?.uid && cloudVoiceIds.has(id)) {
      void deleteCloudPersonalVoice(id)
        .then(() => {
          setCloudVoiceIds((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        })
        .catch((err) => console.warn('Could not delete personal voice from cloud:', err));
    }
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError(
          'Sign-in popup was blocked by your browser. Allow popups or open the app in a new tab to cloud-sync — your handouts still auto-save locally in this browser.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `This preview domain (${window.location.hostname}) is not authorized in Firebase Authentication yet. Add it under Firebase Console → Authentication → Settings → Authorized domains, or continue using local browser saving.`
        );
      } else {
        setAuthError(
          'Could not complete Google sign-in right now. Your handouts still auto-save locally in this browser.'
        );
      }
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutUser();
    } catch {
      setAuthError('Could not sign out right now. Please try again.');
    }
  };

  const handleOpenVoiceFinder = (mode: 'describe' | 'match') => {
    setVoiceFinderMode(mode);
    setShowVoiceFinder(true);
  };

  const handleTabChange = (tab: 'qr' | 'studio' | 'library' | 'guide') => {
    if (tab !== 'library') {
      setPlayingVoice(null);
    }
    setActiveTab(tab);
  };

  if (liveReaderId) {
    return (
      <FirebaseErrorBoundary>
        <div className="h-screen w-screen overflow-y-auto custom-scrollbar bg-[#FAFAFB] dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 font-sans">
          <LiveHandoutReader handoutId={liveReaderId} />
        </div>
      </FirebaseErrorBoundary>
    );
  }

  const isModalOpen = Boolean(showVoiceFinder);

  return (
    <FirebaseErrorBoundary>
      <div className="h-screen w-screen bg-[#FAFAFB] dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 font-sans overflow-hidden flex flex-col relative transition-colors duration-200">
        {/* Main App Content */}
        <div
          className="flex flex-col flex-1 overflow-hidden"
          aria-hidden={isModalOpen}
          inert={isModalOpen}
          style={isModalOpen ? { pointerEvents: 'none' } : {}}
        >
          <FilterBar
            activeTab={activeTab}
            onTabChange={handleTabChange}
            filters={filters}
            onFilterChange={setFilters}
            uniqueGenders={uniqueGenders}
            uniquePitches={uniquePitches}
            onOpenAiCasting={() =>
              handleOpenVoiceFinder(activeTab === 'studio' ? 'match' : 'describe')
            }
            personalVoiceCount={personalVoices.length}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            isDarkMode={isDarkMode}
            toggleTheme={toggleTheme}
          />

          <main className="flex-1 relative flex flex-col overflow-hidden">
            {activeTab === 'qr' ? (
              <CpHandoffPipeline
                allVoices={VOICE_DATA}
                personalVoices={personalVoices}
                authUser={authUser}
                authReady={authReady}
                authError={authError}
                onClearAuthError={() => setAuthError(null)}
                onSignIn={handleSignIn}
                onSignOut={handleSignOut}
              />
            ) : activeTab === 'studio' ? (
              <PersonalVoiceStudio
                allVoices={VOICE_DATA}
                activeRecommendation={aiResult}
                personalVoices={personalVoices}
                onSavePersonalVoice={handleSavePersonalVoice}
                onDeletePersonalVoice={handleDeletePersonalVoice}
                onOpenVoiceMatch={handleOpenVoiceFinder}
              />
            ) : activeTab === 'guide' ? (
              <StaffGuideDoc onNavigateTab={handleTabChange} />
            ) : (
            <>
              {filteredVoices.length > 0 ? (
                viewMode === 'carousel' ? (
                  <div className="w-full flex-1 flex items-center justify-center pb-8 min-h-0">
                    <Carousel3D
                      voices={filteredVoices}
                      activeIndex={activeIndex}
                      onChange={setActiveIndex}
                      playingVoice={playingVoice}
                      onPlayToggle={handlePlayToggle}
                      disabled={isModalOpen}
                    />
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto custom-scrollbar">
                    <GridView
                      voices={filteredVoices}
                      playingVoice={playingVoice}
                      onPlayToggle={handlePlayToggle}
                    />
                  </div>
                )
              ) : (
                <div className="w-full h-full flex items-center justify-center pb-24">
                  <div className="text-center animate-fade-in">
                    <div className="inline-flex h-14 w-14 items-center justify-center rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 mb-4">
                      <Info size={26} className="text-zinc-400 dark:text-zinc-500" />
                    </div>
                    <h3 className="text-lg font-semibold text-zinc-900 dark:text-white mb-1.5">
                      No voices match those filters
                    </h3>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-5">
                      Try clearing your search or open Voice Match to find a fit.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleOpenVoiceFinder('describe')}
                      className="px-4 py-2 bg-zinc-900 dark:bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-zinc-800 dark:hover:bg-indigo-500 transition-colors"
                    >
                      Open Voice Match
                    </button>
                  </div>
                </div>
              )}

              {filteredVoices.length > 0 && viewMode === 'carousel' && (
                <div className="absolute bottom-6 left-0 right-0 text-center pointer-events-none">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums bg-white/90 dark:bg-zinc-900/90 inline-block px-3 py-1 rounded-md border border-zinc-200 dark:border-zinc-800">
                    {activeIndex + 1} / {filteredVoices.length}
                  </p>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* AI Voice Finder / Match Modal */}
      {showVoiceFinder && (
        <VoiceFinder
          voices={VOICE_DATA}
          initialMode={voiceFinderMode}
          onRecommendation={(rec) => {
            if (rec) {
              setAiResult(rec);
              setPlayingVoice(null);
              setActiveTab('studio');
            }
            setShowVoiceFinder(false);
          }}
          onClose={() => setShowVoiceFinder(false)}
        />
      )}
    </div>
    </FirebaseErrorBoundary>
  );
};

export default App;