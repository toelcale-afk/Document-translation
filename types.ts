/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

export interface VoiceAnalysis {
  gender: string;
  pitch: string;
  characteristics: string[];
  visualDescription: string;
}

export interface Voice {
  name: string;
  pitch: string;
  characteristics: string[];
  audioSampleUrl: string;
  fileUri: string;
  analysis: VoiceAnalysis;
  // Added for UI rendering
  imageUrl: string; 
}

export interface FilterState {
  gender: string | 'All';
  pitch: string | 'All';
  search: string;
}

export interface VoiceEqSettings {
  bass: number;       // 120 Hz lowshelf (-12 to +12 dB)
  warmth: number;     // 350 Hz peaking (-12 to +12 dB)
  presence: number;   // 1.5 kHz peaking (-12 to +12 dB)
  clarity: number;    // 4 kHz peaking (-12 to +12 dB)
  air: number;        // 8 kHz highshelf (-12 to +12 dB)
  pitchShift: number; // -6 to +6 semitones
  speed: number;      // 0.75 to 1.35x
}

export interface AiRecommendation {
  voiceNames: string[];
  systemInstruction: string;
  sampleText: string;
  voiceAnalysis?: string;
  styleDirection?: string;
  suggestedEq?: VoiceEqSettings;
}

export type DocumentLanguage =
  | 'auto'
  | 'en'
  | 'es'
  | 'hmn-white'
  | 'hmn-green'
  | 'sw'
  | 'ar'
  | 'my'
  | 'prs'
  | 'fr'
  | 'de'
  | 'hi'
  | 'kar'
  | 'ko'
  | 'lo'
  | 'zh'
  | 'ne'
  | 'ps'
  | 'pl'
  | 'ru'
  | 'so'
  | 'uk'
  | 'vi'
  | 'oj'
  | 'win'
  | 'mez'
  | 'one'
  | 'pot';

export interface PersonalVoiceProfile {
  id: string;
  name: string;
  baseVoice: string;
  styleDirection: string;
  eq: VoiceEqSettings;
  notes?: string;
  createdAt: string;
}

export interface TranslationCoachNote {
  issueType: string;
  status?: 'auto-fixed' | 'needs-check';
  originalOrDraft: string;
  suggestedFix: string;
  reason: string;
}

export interface TranslationCoachResult {
  detectedSourceLanguage: string;
  improvedTranslation: string;
  overallSummary: string;
  changeNotes: TranslationCoachNote[];
  ttsReadabilityTip: string;
}