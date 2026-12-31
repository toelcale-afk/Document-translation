/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DocumentLanguage } from '../types';

export interface LanguageOption {
  value: Exclude<DocumentLanguage, 'auto'>;
  label: string;
  group: 'primary' | 'community' | 'indigenous';
  ttsPromptName: string;
  experimentalTts?: boolean;
}

export const DOCUMENT_LANGUAGES: LanguageOption[] = [
  // Primary Wisconsin & Requested Languages
  {
    value: 'en',
    label: 'English',
    group: 'primary',
    ttsPromptName: 'English',
  },
  {
    value: 'es',
    label: 'Spanish (Español)',
    group: 'primary',
    ttsPromptName: 'Latin American Spanish',
  },
  {
    value: 'hmn-white',
    label: 'Hmong — White (Hmoob Dawb)',
    group: 'primary',
    ttsPromptName: 'White Hmong (Hmoob Dawb)',
    experimentalTts: true,
  },
  {
    value: 'hmn-green',
    label: 'Hmong — Green (Hmoob Ntsuab)',
    group: 'primary',
    ttsPromptName: 'Green Hmong (Hmoob Ntsuab)',
    experimentalTts: true,
  },
  {
    value: 'sw',
    label: 'Swahili (Kiswahili)',
    group: 'primary',
    ttsPromptName: 'Swahili',
  },

  // Wisconsin Community, Heritage & Refugee Languages
  {
    value: 'ar',
    label: 'Arabic (العربية)',
    group: 'community',
    ttsPromptName: 'Arabic',
  },
  {
    value: 'my',
    label: 'Burmese (မြန်မာ)',
    group: 'community',
    ttsPromptName: 'Burmese',
    experimentalTts: true,
  },
  {
    value: 'prs',
    label: 'Dari (دری)',
    group: 'community',
    ttsPromptName: 'Dari Persian',
    experimentalTts: true,
  },
  {
    value: 'fr',
    label: 'French (Français)',
    group: 'community',
    ttsPromptName: 'French',
  },
  {
    value: 'de',
    label: 'German (Deutsch)',
    group: 'community',
    ttsPromptName: 'German',
  },
  {
    value: 'hi',
    label: 'Hindi (हिन्दी)',
    group: 'community',
    ttsPromptName: 'Hindi',
  },
  {
    value: 'kar',
    label: "Karen (S'gaw Karen)",
    group: 'community',
    ttsPromptName: "S'gaw Karen",
    experimentalTts: true,
  },
  {
    value: 'ko',
    label: 'Korean (한국어)',
    group: 'community',
    ttsPromptName: 'Korean',
  },
  {
    value: 'lo',
    label: 'Lao (ລາວ)',
    group: 'community',
    ttsPromptName: 'Lao',
    experimentalTts: true,
  },
  {
    value: 'zh',
    label: 'Mandarin Chinese (中文)',
    group: 'community',
    ttsPromptName: 'Mandarin Chinese',
  },
  {
    value: 'ne',
    label: 'Nepali (नेपाली)',
    group: 'community',
    ttsPromptName: 'Nepali',
    experimentalTts: true,
  },
  {
    value: 'ps',
    label: 'Pashto (پښتو)',
    group: 'community',
    ttsPromptName: 'Pashto',
    experimentalTts: true,
  },
  {
    value: 'pl',
    label: 'Polish (Polski)',
    group: 'community',
    ttsPromptName: 'Polish',
  },
  {
    value: 'ru',
    label: 'Russian (Русский)',
    group: 'community',
    ttsPromptName: 'Russian',
  },
  {
    value: 'so',
    label: 'Somali (Soomaali)',
    group: 'community',
    ttsPromptName: 'Somali',
    experimentalTts: true,
  },
  {
    value: 'uk',
    label: 'Ukrainian (Українська)',
    group: 'community',
    ttsPromptName: 'Ukrainian',
  },
  {
    value: 'vi',
    label: 'Vietnamese (Tiếng Việt)',
    group: 'community',
    ttsPromptName: 'Vietnamese',
  },

  // Wisconsin Indigenous Nations Languages
  {
    value: 'oj',
    label: 'Ojibwe (Anishinaabemowin)',
    group: 'indigenous',
    ttsPromptName: 'Ojibwe',
    experimentalTts: true,
  },
  {
    value: 'win',
    label: 'Ho-Chunk (Hoocąk)',
    group: 'indigenous',
    ttsPromptName: 'Ho-Chunk',
    experimentalTts: true,
  },
  {
    value: 'mez',
    label: 'Menominee (Omāēqnomenēweq)',
    group: 'indigenous',
    ttsPromptName: 'Menominee',
    experimentalTts: true,
  },
  {
    value: 'one',
    label: "Oneida (Onyota'a:ka)",
    group: 'indigenous',
    ttsPromptName: 'Oneida',
    experimentalTts: true,
  },
  {
    value: 'pot',
    label: 'Potawatomi (Bodéwadmimwen)',
    group: 'indigenous',
    ttsPromptName: 'Potawatomi',
    experimentalTts: true,
  },
];

export const LANGUAGE_BY_CODE = new Map<Exclude<DocumentLanguage, 'auto'>, LanguageOption>(
  DOCUMENT_LANGUAGES.map((lang) => [lang.value, lang])
);
