/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { FilterState } from '../types';
import {
  Search,
  Sparkles,
  ChevronDown,
  LayoutGrid,
  GalleryHorizontalEnd,
  Sun,
  Moon,
  BookOpenCheck,
} from 'lucide-react';

interface FilterBarProps {
  activeTab: 'qr' | 'studio' | 'library' | 'guide';
  onTabChange: (tab: 'qr' | 'studio' | 'library' | 'guide') => void;
  filters: FilterState;
  onFilterChange: (newFilters: FilterState) => void;
  uniqueGenders: string[];
  uniquePitches: string[];
  onOpenAiCasting: () => void;
  personalVoiceCount: number;
  viewMode: 'carousel' | 'grid';
  onViewModeChange: (mode: 'carousel' | 'grid') => void;
  isDarkMode: boolean;
  toggleTheme: () => void;
}

const FilterBar: React.FC<FilterBarProps> = ({
  activeTab,
  onTabChange,
  filters,
  onFilterChange,
  uniqueGenders,
  uniquePitches,
  onOpenAiCasting,
  personalVoiceCount,
  viewMode,
  onViewModeChange,
  isDarkMode,
  toggleTheme,
}) => {
  const handleGenderChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    onFilterChange({ ...filters, gender: e.target.value });
  };

  const handlePitchChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    onFilterChange({ ...filters, pitch: e.target.value });
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onFilterChange({ ...filters, search: e.target.value });
  };

  const navItems: Array<{
    id: 'qr' | 'studio' | 'library' | 'guide';
    label: string;
    suffix?: string;
  }> = [
    { id: 'qr', label: 'Handout Pipeline' },
    {
      id: 'studio',
      label: 'Voice Profiles',
      suffix: personalVoiceCount > 0 ? `· ${personalVoiceCount}` : undefined,
    },
    { id: 'library', label: 'Voice Catalog' },
    { id: 'guide', label: 'Staff Guide' },
  ];

  return (
    <header className="relative z-40 w-full bg-white dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 shrink-0 transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand Title */}
        <button
          type="button"
          onClick={() => onTabChange('qr')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg"
        >
          <span className="w-8 h-8 rounded-lg bg-zinc-900 dark:bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <BookOpenCheck size={16} />
          </span>
          <span className="text-base sm:text-lg font-semibold tracking-tight text-zinc-900 dark:text-white">
            CP Center Studio
          </span>
        </button>

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav
          aria-label="Workspace sections"
          className="flex items-center gap-5 sm:gap-7 overflow-x-auto scrollbar-hide h-full"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`relative h-full inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:text-zinc-900 dark:focus-visible:text-white ${
                  isActive
                    ? 'text-zinc-900 dark:text-white'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <span>{item.label}</span>
                {item.suffix && (
                  <span className="text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
                    {item.suffix}
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-zinc-900 dark:bg-indigo-500"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary Action & Theme Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenAiCasting}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <Sparkles size={14} className="shrink-0" />
            <span className="hidden sm:inline">AI Voice Match</span>
            <span className="sm:hidden">Match</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors shrink-0"
            title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {isDarkMode ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </div>

      {/* Contextual Filter Toolbar (only shown in Voice Catalog) */}
      {activeTab === 'library' && (
        <div className="border-t border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
              <div className="relative w-full sm:w-64">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
                  <Search size={14} />
                </div>
                <input
                  type="text"
                  placeholder="Search voices by name or tone..."
                  value={filters.search}
                  onChange={handleSearchChange}
                  className="block w-full pl-8 pr-3 py-1.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              <div className="relative">
                <select
                  value={filters.gender}
                  onChange={handleGenderChange}
                  aria-label="Filter by gender"
                  className="appearance-none bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 py-1.5 pl-3 pr-8 rounded-lg text-xs font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                >
                  <option value="All">All Genders</option>
                  {uniqueGenders.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-zinc-400">
                  <ChevronDown size={12} />
                </div>
              </div>

              <div className="relative">
                <select
                  value={filters.pitch}
                  onChange={handlePitchChange}
                  aria-label="Filter by pitch"
                  className="appearance-none bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 py-1.5 pl-3 pr-8 rounded-lg text-xs font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                >
                  <option value="All">All Pitches</option>
                  {uniquePitches.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-zinc-400">
                  <ChevronDown size={12} />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-zinc-200/60 dark:bg-zinc-800 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => onViewModeChange('grid')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <LayoutGrid size={13} />
                <span>Grid</span>
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('carousel')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'carousel'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <GalleryHorizontalEnd size={13} />
                <span>3D Stage</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

export default FilterBar;