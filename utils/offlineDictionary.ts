/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DocumentLanguage, TranslationCoachNote, TranslationCoachResult } from '../types';

export interface GlossaryEntry {
  id: string;
  category: 'Handbook & HR' | 'Schedule & Pay' | 'Safety & Privacy' | 'Center & Handout';
  en: string;
  es: string;
  'hmn-white': string;
  'hmn-green': string;
  sw: string;
  ar?: string;
  vi?: string;
  so?: string;
}

export interface CustomGlossaryEntry {
  source: string;
  target: string;
  language?: string;
}

export const COMMUNITY_GLOSSARY: GlossaryEntry[] = [
  {
    id: 'welcome',
    category: 'Center & Handout',
    en: 'Welcome',
    es: 'Bienvenidos',
    'hmn-white': 'Zoo siab txais tos',
    'hmn-green': 'Zoo sab txais tos',
    sw: 'Karibu',
    ar: 'أهلاً وسهلاً',
    vi: 'Chào mừng',
    so: 'Soo dhawoow',
  },
  {
    id: 'thank-you',
    category: 'Center & Handout',
    en: 'Thank you',
    es: 'Gracias',
    'hmn-white': 'Ua tsaug',
    'hmn-green': 'Ua tsaug',
    sw: 'Asante',
    ar: 'شكراً',
    vi: 'Cảm ơn',
    so: 'Mahadsanid',
  },
  {
    id: 'hello',
    category: 'Center & Handout',
    en: 'Hello',
    es: 'Hola',
    'hmn-white': 'Nyob zoo',
    'hmn-green': 'Nyob zoo',
    sw: 'Habari',
    ar: 'مرحباً',
    vi: 'Xin chào',
    so: 'Salaan',
  },
  {
    id: 'community-center',
    category: 'Center & Handout',
    en: 'Community center',
    es: 'Centro comunitario',
    'hmn-white': 'Chaw pab zej zog',
    'hmn-green': 'Chaw paab zej zog',
    sw: 'Kituo cha jamii',
    ar: 'المركز المجتمعي',
    vi: 'Trung tâm cộng đồng',
    so: 'Xarunta bulshada',
  },
  {
    id: 'free-service',
    category: 'Center & Handout',
    en: 'Free service',
    es: 'Servicio gratuito',
    'hmn-white': 'Kev pab dawb tsis xam nqi',
    'hmn-green': 'Kev paab dawb tsis xam nqe',
    sw: 'Huduma ya bure',
    ar: 'خدمة مجانية',
    vi: 'Dịch vụ miễn phí',
    so: 'Adeeg bilaash ah',
  },
  {
    id: 'interpreter',
    category: 'Center & Handout',
    en: 'Interpreter',
    es: 'Intérprete',
    'hmn-white': 'Tus txhais lus',
    'hmn-green': 'Tug txhais lug',
    sw: 'Mkalimani',
    ar: 'مترجم فوري',
    vi: 'Thông dịch viên',
    so: 'Turjubaan',
  },
  {
    id: 'appointment',
    category: 'Center & Handout',
    en: 'Appointment',
    es: 'Cita',
    'hmn-white': 'Lub sij hawm teem',
    'hmn-green': 'Lub sij hawm teem',
    sw: 'Miadi',
    ar: 'موعد',
    vi: 'Cuộc hẹn',
    so: 'Ballan',
  },
  {
    id: 'hours',
    category: 'Center & Handout',
    en: 'Hours of operation',
    es: 'Horario de atención',
    'hmn-white': 'Sij hawm qhib',
    'hmn-green': 'Sij hawm qheb',
    sw: 'Saa za kazi',
    ar: 'ساعات العمل',
    vi: 'Giờ làm việc',
    so: 'Saacadaha shaqada',
  },
  {
    id: 'sign-here',
    category: 'Center & Handout',
    en: 'Please sign here',
    es: 'Por favor firme aquí',
    'hmn-white': 'Thov kos npe ntawm no',
    'hmn-green': 'Thov kos npe ntawm nuav',
    sw: 'Tafadhali tia saini hapa',
    ar: 'يرجى التوقيع هنا',
    vi: 'Vui lòng ký tên tại đây',
    so: 'Fadlan halkan saxiix',
  },
  {
    id: 'questions',
    category: 'Center & Handout',
    en: 'Questions? Ask staff',
    es: '¿Preguntas? Pregunte al personal',
    'hmn-white': 'Muaj lus nug? Nug peb cov neeg ua hauj lwm',
    'hmn-green': 'Muaj lug nug? Nug peb cov tuab neeg ua num',
    sw: 'Maswali? Uliza wafanyakazi',
    ar: 'أسئلة؟ اسأل الموظفين',
    vi: 'Có câu hỏi? Hãy hỏi nhân viên',
    so: 'Su’aalo? Weydii shaqaalaha',
  },
  {
    id: 'accessibility',
    category: 'Center & Handout',
    en: 'Accessibility accommodation',
    es: 'Adaptación de accesibilidad',
    'hmn-white': 'Kev pab kom siv tau yooj yim',
    'hmn-green': 'Kev paab kuas siv tau yooj yim',
    sw: 'Msaada wa ufikiaji',
    ar: 'تسهيلات الوصول',
    vi: 'Hỗ trợ tiếp cận',
    so: 'Caawinta helitaanka',
  },
  {
    id: 'handbook',
    category: 'Handbook & HR',
    en: 'Employee handbook',
    es: 'Manual del empleado',
    'hmn-white': 'Phau ntawv qhia rau neeg ua hauj lwm',
    'hmn-green': 'Phau ntawv qhia rua tuab neeg ua num',
    sw: 'Kitabu cha mwongozo wa mfanyakazi',
    ar: 'دليل الموظف',
    vi: 'Sổ tay nhân viên',
    so: 'Buug-gacmeedka shaqaalaha',
  },
  {
    id: 'hr',
    category: 'Handbook & HR',
    en: 'Human Resources',
    es: 'Recursos Humanos',
    'hmn-white': 'Chaw saib xyuas cov neeg ua hauj lwm',
    'hmn-green': 'Chaw saib xyuas cov tuab neeg ua num',
    sw: 'Rasilimali Watu',
    ar: 'الموارد البشرية',
    vi: 'Nhân sự',
    so: 'Waaxda Shaqaalaha',
  },
  {
    id: 'supervisor',
    category: 'Handbook & HR',
    en: 'Supervisor',
    es: 'Supervisor',
    'hmn-white': 'Tus thawj saib xyuas',
    'hmn-green': 'Tug thawj saib xyuas',
    sw: 'Msimamizi',
    ar: 'المشرف',
    vi: 'Người giám sát',
    so: 'Kormeeraha',
  },
  {
    id: 'training',
    category: 'Handbook & HR',
    en: 'Training and orientation',
    es: 'Capacitación y orientación',
    'hmn-white': 'Kev cob qhia thiab kev qhia ua hauj lwm',
    'hmn-green': 'Kev cob qhia hab kev qhia ua num',
    sw: 'Mafunzo na maelekezo',
    ar: 'التدريب والتوجيه',
    vi: 'Đào tạo và định hướng',
    so: 'Tababar iyo hagid',
  },
  {
    id: 'equal-opportunity',
    category: 'Handbook & HR',
    en: 'Equal opportunity',
    es: 'Igualdad de oportunidades',
    'hmn-white': 'Txoj cai sib npaug rau txhua tus',
    'hmn-green': 'Txuj cai sib npaug rua txhua tug',
    sw: 'Fursa sawa',
    ar: 'تكافؤ الفرص',
    vi: 'Cơ hội bình đẳng',
    so: 'Fursad loo siman yahay',
  },
  {
    id: 'harassment',
    category: 'Handbook & HR',
    en: 'Harassment or discrimination',
    es: 'Acoso o discriminación',
    'hmn-white': 'Kev tsim txom los yog kev ntxub ntxaug',
    'hmn-green': 'Kev tsim txom los yog kev ntxub ntxaug',
    sw: 'Unyanyasaji au ubaguzi',
    ar: 'التحرش أو التمييز',
    vi: 'Quấy rối hoặc phân biệt đối xử',
    so: 'Dhibaateyn ama takoor',
  },
  {
    id: 'dress-code',
    category: 'Handbook & HR',
    en: 'Dress code',
    es: 'Código de vestimenta',
    'hmn-white': 'Txoj cai hnav ris tsho',
    'hmn-green': 'Txuj cai nnav ris tsho',
    sw: 'Kanuni za mavazi',
    ar: 'قواعد اللباس',
    vi: 'Quy định trang phục',
    so: 'Xeerka labiska',
  },
  {
    id: 'probation',
    category: 'Handbook & HR',
    en: 'Probation period',
    es: 'Período de prueba',
    'hmn-white': 'Lub sij hawm sim ua hauj lwm',
    'hmn-green': 'Lub sij hawm sim ua num',
    sw: 'Muda wa majaribio',
    ar: 'فترة التجربة',
    vi: 'Thời gian thử việc',
    so: 'Muddo tijaabo ah',
  },
  {
    id: 'resignation',
    category: 'Handbook & HR',
    en: 'Resignation notice',
    es: 'Aviso de renuncia',
    'hmn-white': 'Kev ceeb toom tawm hauj lwm',
    'hmn-green': 'Kev ceeb toom tawm num',
    sw: 'Taarifa ya kujiuzulu',
    ar: 'إشعار الاستقالة',
    vi: 'Thông báo nghỉ việc',
    so: 'Ogeysiiska is-casilaadda',
  },
  {
    id: 'schedule',
    category: 'Schedule & Pay',
    en: 'Work schedule',
    es: 'Horario de trabajo',
    'hmn-white': 'Sij hawm ua hauj lwm',
    'hmn-green': 'Sij hawm ua num',
    sw: 'Ratiba ya kazi',
    ar: 'جدول العمل',
    vi: 'Lịch làm việc',
    so: 'Jadwalka shaqada',
  },
  {
    id: 'attendance',
    category: 'Schedule & Pay',
    en: 'Attendance',
    es: 'Asistencia',
    'hmn-white': 'Kev tuaj ua hauj lwm',
    'hmn-green': 'Kev tuaj ua num',
    sw: 'Mahudhurio',
    ar: 'الحضور',
    vi: 'Chấm công / Đi làm',
    so: 'Imaanshaha shaqada',
  },
  {
    id: 'call-absent',
    category: 'Schedule & Pay',
    en: 'Call if you will be absent',
    es: 'Llame si va a faltar',
    'hmn-white': 'Thov hu xov tooj yog tias tuaj tsis tau',
    'hmn-green': 'Thov hu xov tooj yog tas tuaj tsis tau',
    sw: 'Piga simu kama hutafika',
    ar: 'اتصل إذا كنت ستتغيب',
    vi: 'Hãy gọi nếu bạn vắng mặt',
    so: 'Soo wac haddii aad maqnaanayso',
  },
  {
    id: 'break',
    category: 'Schedule & Pay',
    en: 'Break and meal period',
    es: 'Descanso y hora de comida',
    'hmn-white': 'Sij hawm so thiab noj su',
    'hmn-green': 'Sij hawm su hab noj su',
    sw: 'Muda wa mapumziko na chakula',
    ar: 'فترة الراحة والطعام',
    vi: 'Giờ nghỉ và ăn trưa',
    so: 'Waqtiga nasashada iyo cuntada',
  },
  {
    id: 'paycheck',
    category: 'Schedule & Pay',
    en: 'Paycheck',
    es: 'Cheque de pago',
    'hmn-white': 'Nyiaj hli / Daim tshev nyiaj',
    'hmn-green': 'Nyaj hli / Daim tshev nyaj',
    sw: 'Malipo ya mshahara',
    ar: 'راتب / شيك الراتب',
    vi: 'Phiếu lương',
    so: 'Mushaharka',
  },
  {
    id: 'direct-deposit',
    category: 'Schedule & Pay',
    en: 'Direct deposit',
    es: 'Depósito directo',
    'hmn-white': 'Kev xa nyiaj ncaj qha rau txhab nyiaj',
    'hmn-green': 'Kev xa nyaj ncaj qha rua txhab nyaj',
    sw: 'Malipo ya moja kwa moja benki',
    ar: 'الإيداع المباشر',
    vi: 'Chuyển khoản lương trực tiếp',
    so: 'Ku shubista bangiga tooska ah',
  },
  {
    id: 'overtime',
    category: 'Schedule & Pay',
    en: 'Overtime',
    es: 'Horas extras',
    'hmn-white': 'Ua hauj lwm tshaj sij hawm',
    'hmn-green': 'Ua num tshaj sij hawm',
    sw: 'Saa za ziada',
    ar: 'العمل الإضافي',
    vi: 'Làm thêm giờ',
    so: 'Saacadaha dheeraadka ah',
  },
  {
    id: 'sick-leave',
    category: 'Schedule & Pay',
    en: 'Sick leave',
    es: 'Licencia por enfermedad',
    'hmn-white': 'Hnub so vim mob',
    'hmn-green': 'Hnub su vim muaj mob',
    sw: 'Likizo ya ugonjwa',
    ar: 'إجازة مرضية',
    vi: 'Nghỉ ốm',
    so: 'Fasax jirro',
  },
  {
    id: 'pto',
    category: 'Schedule & Pay',
    en: 'Paid time off',
    es: 'Tiempo libre pagado',
    'hmn-white': 'Hnub so uas tau nyiaj',
    'hmn-green': 'Hnub su kws tau nyaj',
    sw: 'Likizo yenye malipo',
    ar: 'إجازة مدفوعة الأجر',
    vi: 'Nghỉ phép có lương',
    so: 'Fasax mushahar leh',
  },
  {
    id: 'holiday',
    category: 'Schedule & Pay',
    en: 'Holiday',
    es: 'Día festivo',
    'hmn-white': 'Hnub so tseem ceeb',
    'hmn-green': 'Hnub su tseem ceeb',
    sw: 'Sikukuu',
    ar: 'عطلة رسمية',
    vi: 'Ngày lễ',
    so: 'Maalin fasax ah',
  },
  {
    id: 'benefits',
    category: 'Schedule & Pay',
    en: 'Benefits',
    es: 'Beneficios',
    'hmn-white': 'Cov txiaj ntsig',
    'hmn-green': 'Cov txaj ntsig',
    sw: 'Marupurupu',
    ar: 'المزايا الوظيفية',
    vi: 'Phúc lợi',
    so: 'Faa’iidooyinka',
  },
  {
    id: 'safety',
    category: 'Safety & Privacy',
    en: 'Workplace safety',
    es: 'Seguridad en el trabajo',
    'hmn-white': 'Kev nyab xeeb hauv chaw ua hauj lwm',
    'hmn-green': 'Kev nyab xeeb huv chaw ua num',
    sw: 'Usalama kazini',
    ar: 'السلامة في مكان العمل',
    vi: 'An toàn lao động',
    so: 'Badbaadada goobta shaqada',
  },
  {
    id: 'emergency',
    category: 'Safety & Privacy',
    en: 'Emergency',
    es: 'Emergencia',
    'hmn-white': 'Xwm txheej ceev',
    'hmn-green': 'Xwm txheej ceev',
    sw: 'Dharura',
    ar: 'طوارئ',
    vi: 'Khẩn cấp',
    so: 'Xaalad degdeg ah',
  },
  {
    id: 'report-injury',
    category: 'Safety & Privacy',
    en: 'Report an injury',
    es: 'Reporte una lesión',
    'hmn-white': 'Qhia sai yog tias raug mob',
    'hmn-green': 'Qhia sai yog tas raug mob',
    sw: 'Ripoti jeraha',
    ar: 'الإبلاغ عن إصابة',
    vi: 'Báo cáo chấn thương',
    so: 'Ka warbixi dhaawac',
  },
  {
    id: 'confidentiality',
    category: 'Safety & Privacy',
    en: 'Confidentiality and privacy',
    es: 'Confidencialidad y privacidad',
    'hmn-white': 'Kev khaws cia tsis pub lwm tus paub',
    'hmn-green': 'Kev khaws ca tsis pub lwm tug paub',
    sw: 'Usiri na faragha',
    ar: 'السرية والخصوصية',
    vi: 'Bảo mật và quyền riêng tư',
    so: 'Sirta iyo asturnaanta',
  },
  {
    id: 'written-consent',
    category: 'Safety & Privacy',
    en: 'Written consent',
    es: 'Consentimiento por escrito',
    'hmn-white': 'Kev tso cai ua ntawv',
    'hmn-green': 'Kev tso cai ua ntawv',
    sw: 'Idhini ya maandishi',
    ar: 'موافقة خطية',
    vi: 'Sự đồng ý bằng văn bản',
    so: 'Oggolaansho qoraal ah',
  },
  {
    id: 'mandatory-requirement',
    category: 'Handbook & HR',
    en: 'Mandatory requirement',
    es: 'Requisito obligatorio',
    'hmn-white': 'Tej yam yuav tsum tau ua raws li txoj cai',
    'hmn-green': 'Tej yaam yuav tsum tau ua raws le txuj cai',
    sw: 'Sharti la lazima',
    ar: 'متطلب إلزامي',
    vi: 'Yêu cầu bắt buộc',
    so: 'Shuruud waajib ah',
  },
  {
    id: 'appeal-grievance',
    category: 'Handbook & HR',
    en: 'Right to file a complaint or appeal',
    es: 'Derecho a presentar una queja o apelación',
    'hmn-white': 'Txoj cai thov tshuaj xyuas dua los yog hais kev tsis txaus siab',
    'hmn-green': 'Txuj cai thov tshuaj xyuas dlua los yog has kev tsis txaus sab',
    sw: 'Haki ya kuwasilisha malalamiko au rufaa',
    ar: 'الحق في تقديم شكوى أو استئناف',
    vi: 'Quyền khiếu nại hoặc kháng cáo',
    so: 'Xaqa aad u leedahay inaad dacwo ama racfaan qaadato',
  },
  {
    id: 'no-retaliation',
    category: 'Safety & Privacy',
    en: 'Protection against retaliation',
    es: 'Protección contra represalias',
    'hmn-white': 'Kev tiv thaiv tsis pub leej twg ua pauj rau koj',
    'hmn-green': 'Kev tiv thaiv tsis pub leej twg ua pauj rua koj',
    sw: 'Ulinzi dhidi ya kulipiziwa kisasi',
    ar: 'الحماية من الانتقام أو المعاملة السيئة بسبب الإبلاغ',
    vi: 'Bảo vệ khỏi sự trả đũa',
    so: 'Ka ilaalinta aargoosiga',
  },
];

// BCP-47 codes supported by Chrome's Built-in On-Device Translator API
const CHROME_TRANSLATOR_LANG_MAP: Partial<Record<DocumentLanguage, string>> = {
  en: 'en',
  es: 'es',
  fr: 'fr',
  de: 'de',
  ar: 'ar',
  hi: 'hi',
  ko: 'ko',
  zh: 'zh',
  pl: 'pl',
  ru: 'ru',
  uk: 'uk',
  vi: 'vi',
  sw: 'sw',
};

interface BrowserTranslatorApi {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    signal?: AbortSignal;
    monitor?: (monitor: EventTarget) => void;
  }): Promise<{
    translate(text: string): Promise<string>;
    destroy?: () => void;
  }>;
}

export function getBrowserTranslatorApi(): BrowserTranslatorApi | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    Translator?: BrowserTranslatorApi;
    translation?: { createTranslator?: unknown };
  };
  if (w.Translator && typeof w.Translator.availability === 'function' && typeof w.Translator.create === 'function') {
    return w.Translator;
  }
  return null;
}

export function supportsBrowserOnDeviceLanguage(lang: DocumentLanguage): boolean {
  return Boolean(CHROME_TRANSLATOR_LANG_MAP[lang]);
}

export function getGlossaryTranslationForLang(
  entry: GlossaryEntry,
  lang: DocumentLanguage
): string {
  if (lang === 'es') return entry.es;
  if (lang === 'hmn-white') return entry['hmn-white'];
  if (lang === 'hmn-green') return entry['hmn-green'];
  if (lang === 'sw') return entry.sw;
  if (lang === 'ar' && entry.ar) return entry.ar;
  if (lang === 'vi' && entry.vi) return entry.vi;
  if (lang === 'so' && entry.so) return entry.so;
  return entry.es;
}

/** Dictionary wording that applies to this text, the center's own entries first. */
export function dictionaryTermsIn(
  text: string,
  lang: DocumentLanguage,
  customEntries: CustomGlossaryEntry[] = []
): CustomGlossaryEntry[] {
  const lower = text.toLowerCase();
  return [
    ...customEntries.filter((c) => !c.language || c.language === lang),
    ...COMMUNITY_GLOSSARY.map((g) => ({
      source: g.en,
      target: (g as unknown as Record<string, string | undefined>)[lang] || '',
    })),
  ]
    .filter((t) => t.target && lower.includes(t.source.toLowerCase()))
    .slice(0, 40);
}

export function searchOfflineGlossary(
  query: string,
  customEntries: CustomGlossaryEntry[] = []
): GlossaryEntry[] {
  const q = query.trim().toLowerCase();
  const baseMatches = !q
    ? COMMUNITY_GLOSSARY
    : COMMUNITY_GLOSSARY.filter((entry) => {
        return (
          entry.en.toLowerCase().includes(q) ||
          entry.es.toLowerCase().includes(q) ||
          entry['hmn-white'].toLowerCase().includes(q) ||
          entry['hmn-green'].toLowerCase().includes(q) ||
          entry.sw.toLowerCase().includes(q) ||
          (entry.ar && entry.ar.toLowerCase().includes(q)) ||
          (entry.vi && entry.vi.toLowerCase().includes(q)) ||
          (entry.so && entry.so.toLowerCase().includes(q)) ||
          entry.category.toLowerCase().includes(q)
        );
      });

  const customMatches: GlossaryEntry[] = customEntries
    .filter(
      (c) =>
        !q ||
        c.source.toLowerCase().includes(q) ||
        c.target.toLowerCase().includes(q)
    )
    .slice(0, 25)
    .map((c, idx) => ({
      id: `custom-${idx}`,
      category: 'Center & Handout',
      en: c.source,
      es: c.target,
      'hmn-white': c.target,
      'hmn-green': c.target,
      sw: c.target,
    }));

  return [...customMatches, ...baseMatches];
}

export function parseCustomGlossaryFile(rawText: string): CustomGlossaryEntry[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // Support JSON array ([{ source, target }] or { "hello": "hola" })
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item) => item && typeof item.source === 'string' && typeof item.target === 'string')
          .map((item) => ({
            source: item.source.trim().slice(0, 160),
            target: item.target.trim().slice(0, 240),
          }))
          .filter((e) => e.source && e.target)
          .slice(0, 500);
      }
      if (parsed && typeof parsed === 'object') {
        return Object.entries(parsed)
          .filter(([, v]) => typeof v === 'string')
          .map(([k, v]) => ({
            source: k.trim().slice(0, 160),
            target: String(v).trim().slice(0, 240),
          }))
          .filter((e) => e.source && e.target)
          .slice(0, 500);
      }
    } catch {
      return [];
    }
  }

  // Support CSV / TSV ("english,translation" or "english\ttranslation")
  const lines = trimmed.split(/\r?\n/).slice(0, 600);
  const out: CustomGlossaryEntry[] = [];
  for (const line of lines) {
    const clean = line.trim();
    if (!clean || clean.startsWith('#')) continue;
    const sep = clean.includes('\t') ? '\t' : ',';
    const idx = clean.indexOf(sep);
    if (idx <= 0) continue;
    const source = clean.slice(0, idx).replace(/^"|"$/g, '').trim().slice(0, 160);
    const target = clean.slice(idx + 1).replace(/^"|"$/g, '').trim().slice(0, 240);
    if (!source || !target) continue;
    if (source.toLowerCase() === 'source' || source.toLowerCase() === 'english') continue;
    out.push({ source, target });
  }
  return out.slice(0, 500);
}

/**
 * Safely fixes clear formatting issues (collapsed spaces, duplicate common words,
 * missing space after punctuation) and automatically substitutes known CP Center
 * dictionary phrases when untranslated English remains inside the output.
 */
export function applySafeAutoFixes(
  text: string,
  targetLanguage: Exclude<DocumentLanguage, 'auto'>,
  customEntries: CustomGlossaryEntry[] = []
): { fixedText: string; autoFixedNotes: TranslationCoachNote[] } {
  let fixed = text;
  const autoFixedNotes: TranslationCoachNote[] = [];

  // 1. Clean trailing whitespace on lines and excessive inline spaces
  const collapsedSpaces = fixed
    .replace(/[ \t]+$/gm, '')
    .replace(/([^\n ])[ \t]{2,}([^\n ])/g, '$1 $2');
  if (collapsedSpaces !== fixed) {
    autoFixedNotes.push({
      issueType: 'Auto-Fixed Spacing',
      status: 'auto-fixed',
      originalOrDraft: 'Extra spaces or trailing whitespace',
      suggestedFix: 'Normalized single spacing',
      reason: 'Automatically cleaned up uneven spaces and line endings for smoother voice reading.',
    });
    fixed = collapsedSpaces;
  }

  // 2. Fix stray spaces before commas/periods/question/exclamation marks
  const punctSpaceFixed = fixed.replace(/([A-Za-z0-9\u00C0-\u024F])[ \t]+([,.;!?])(?=\s|$)/g, '$1$2');
  if (punctSpaceFixed !== fixed) {
    autoFixedNotes.push({
      issueType: 'Auto-Fixed Punctuation',
      status: 'auto-fixed',
      originalOrDraft: 'Space before punctuation',
      suggestedFix: 'Attached punctuation cleanly',
      reason: 'Removed stray spaces before punctuation marks so speech pacing stays natural.',
    });
    fixed = punctSpaceFixed;
  }

  // 3. Fix missing space after sentence-ending punctuation followed by capitalized sentence
  const missingSpaceFixed = fixed.replace(/([a-zß-öø-ÿ0-9)][.!?])([A-ZÁÉÍÓÚÑÀ-ÖØ-Þ])/g, '$1 $2');
  if (missingSpaceFixed !== fixed) {
    autoFixedNotes.push({
      issueType: 'Auto-Fixed Sentence Break',
      status: 'auto-fixed',
      originalOrDraft: 'Joined sentences without space',
      suggestedFix: 'Added space after sentence ending',
      reason: 'Added missing space after punctuation so sentences are not run together.',
    });
    fixed = missingSpaceFixed;
  }

  // 4. Remove accidental repeated articles/prepositions
  const dupWordRe =
    /\b(the|and|for|with|that|this|from|your|must|el|la|los|las|un|una|para|con|por|na|ya|kwa)\s+\1\b/gi;
  const dupExamples: string[] = [];
  const dupFixed = fixed.replace(dupWordRe, (full, word) => {
    if (dupExamples.length < 2) dupExamples.push(full);
    return word;
  });
  if (dupFixed !== fixed) {
    autoFixedNotes.push({
      issueType: 'Auto-Fixed Repeated Word',
      status: 'auto-fixed',
      originalOrDraft: dupExamples.join(', '),
      suggestedFix: dupExamples.map((d) => d.split(/\s+/)[0]).join(', '),
      reason: 'Automatically removed accidental double word.',
    });
    fixed = dupFixed;
  }

  // 5. Auto-replace matching CP Center & Custom Dictionary English phrases when target is non-English
  if (targetLanguage !== 'en') {
    const replacements = [
      ...customEntries.map((c) => ({ en: c.source, target: c.target, label: 'Custom Dictionary' })),
      ...COMMUNITY_GLOSSARY.map((g) => ({
        en: g.en,
        target: getGlossaryTranslationForLang(g, targetLanguage),
        label: g.category,
      })),
    ]
      .filter((pair) => pair.en.trim().length >= 3 && pair.target.trim().length > 0)
      .sort((a, b) => b.en.length - a.en.length);

    let dictReplaceCount = 0;
    for (const pair of replacements) {
      if (pair.en.toLowerCase() === pair.target.toLowerCase()) continue;
      const escaped = pair.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`\\b${escaped}\\b`, 'gi');
      if (re.test(fixed)) {
        fixed = fixed.replace(re, pair.target);
        dictReplaceCount++;
        if (autoFixedNotes.length < 10) {
          autoFixedNotes.push({
            issueType: `Auto-Fixed (${pair.label})`,
            status: 'auto-fixed',
            originalOrDraft: pair.en,
            suggestedFix: pair.target,
            reason: `Automatically replaced "${pair.en}" using your embedded offline dictionary.`,
          });
        }
      }
    }
    if (dictReplaceCount > 8) {
      autoFixedNotes.push({
        issueType: 'Auto-Fixed Dictionary Terms',
        status: 'auto-fixed',
        originalOrDraft: `${dictReplaceCount} English handbook phrases`,
        suggestedFix: 'Translated using offline glossary',
        reason: `Automatically applied ${dictReplaceCount} matching dictionary terms across the text.`,
      });
    }
  }

  // 6. Cross-Language Grammar & Natural Phrasing Auto-Fixes
  //    (Fixes word-for-word English phrasing into how the target language actually says it)
  type GrammarFixRule = {
    langs: Array<Exclude<DocumentLanguage, 'auto'>>;
    pattern: RegExp;
    replacement: string;
    issueType: string;
    reason: string;
  };

  const grammarAutoFixes: GrammarFixRule[] = [
    // Spanish word-for-word calques
    {
      langs: ['es'],
      pattern: /\baplicar\s+para\b/gi,
      replacement: 'solicitar',
      issueType: 'Grammar & Natural Phrasing (Spanish)',
      reason:
        'In Spanish, applying for benefits or a job is phrased "solicitar" rather than word-for-word "aplicar para".',
    },
    {
      langs: ['es'],
      pattern: /\ben\s+orden\s+(?:de|para)\b/gi,
      replacement: 'para',
      issueType: 'Grammar & Natural Phrasing (Spanish)',
      reason:
        'Spanish uses a direct "para" instead of the literal English phrasing "en orden de / en orden para".',
    },
    {
      langs: ['es'],
      pattern: /\bllamar\s+(?:para\s+)?atr[aá]s\b/gi,
      replacement: 'devolver la llamada',
      issueType: 'Grammar & Natural Phrasing (Spanish)',
      reason:
        'English "call back" is naturally phrased "devolver la llamada" in Spanish, not literally "llamar para atrás".',
    },
    {
      langs: ['es'],
      pattern: /\bhacer\s+seguro\s+de\s+que\b/gi,
      replacement: 'asegurarse de que',
      issueType: 'Grammar & Natural Phrasing (Spanish)',
      reason:
        'English "make sure that" uses the reflexive verb "asegurarse de que" in natural Spanish.',
    },
    {
      langs: ['es'],
      pattern: /\btener\s+un\s+buen\s+tiempo\b/gi,
      replacement: 'pasar un buen rato',
      issueType: 'Grammar & Natural Phrasing (Spanish)',
      reason:
        'Spanish expresses "have a good time" as "pasar un buen rato", not "tener un buen tiempo".',
    },
    {
      langs: ['es'],
      pattern: /\bno\s+problema\b/gi,
      replacement: 'no hay problema',
      issueType: 'Grammar & Natural Phrasing (Spanish)',
      reason: 'Spanish requires the verb "hay" in "no hay problema".',
    },
    // White Hmong RPA dialect & phrasing alignment
    {
      langs: ['hmn-white'],
      pattern: /\bzoo\s+sab\b/gi,
      replacement: 'zoo siab',
      issueType: 'Dialect Grammar & Spelling (White Hmong)',
      reason: 'Aligned to standard White Hmong RPA ("zoo siab" instead of Green Hmong "zoo sab").',
    },
    {
      langs: ['hmn-white'],
      pattern: /\blub\s+sab\b/gi,
      replacement: 'lub siab',
      issueType: 'Dialect Grammar & Spelling (White Hmong)',
      reason: 'Aligned to White Hmong RPA ("lub siab" instead of Green Hmong "lub sab").',
    },
    {
      langs: ['hmn-white'],
      pattern: /\bpaab\b/gi,
      replacement: 'pab',
      issueType: 'Dialect Grammar & Spelling (White Hmong)',
      reason: 'Aligned to White Hmong RPA ("pab" instead of Green Hmong "paab").',
    },
    {
      langs: ['hmn-white'],
      pattern: /\btxug\b/gi,
      replacement: 'txog',
      issueType: 'Dialect Grammar & Spelling (White Hmong)',
      reason: 'Aligned to White Hmong RPA ("txog" instead of Green Hmong "txug").',
    },
    {
      langs: ['hmn-white'],
      pattern: /\bdlaab\s+tsi\b/gi,
      replacement: 'dab tsi',
      issueType: 'Dialect Grammar & Spelling (White Hmong)',
      reason: 'Aligned to White Hmong RPA ("dab tsi" instead of Green Hmong "dlaab tsi").',
    },
    // Green Hmong RPA dialect & phrasing alignment
    {
      langs: ['hmn-green'],
      pattern: /\bzoo\s+siab\b/gi,
      replacement: 'zoo sab',
      issueType: 'Dialect Grammar & Spelling (Green Hmong)',
      reason: 'Aligned to Green Hmong RPA ("zoo sab" instead of White Hmong "zoo siab").',
    },
    {
      langs: ['hmn-green'],
      pattern: /\blub\s+siab\b/gi,
      replacement: 'lub sab',
      issueType: 'Dialect Grammar & Spelling (Green Hmong)',
      reason: 'Aligned to Green Hmong RPA ("lub sab" instead of White Hmong "lub siab").',
    },
    {
      langs: ['hmn-green'],
      pattern: /\btxog\b/gi,
      replacement: 'txug',
      issueType: 'Dialect Grammar & Spelling (Green Hmong)',
      reason: 'Aligned to Green Hmong RPA ("txug" instead of White Hmong "txog").',
    },
    // Swahili noun-class agreement fixes
    {
      langs: ['sw'],
      pattern: /\bwatu\s+mzuri\b/gi,
      replacement: 'watu wazuri',
      issueType: 'Grammar & Noun Class Agreement (Swahili)',
      reason:
        'Swahili matches adjective prefixes to plural people nouns ("watu wazuri", not singular "mzuri").',
    },
    {
      langs: ['sw'],
      pattern: /\bwatoto\s+mzuri\b/gi,
      replacement: 'watoto wazuri',
      issueType: 'Grammar & Noun Class Agreement (Swahili)',
      reason:
        'Swahili plural people nouns require the "wa-" agreement prefix ("watoto wazuri").',
    },
    {
      langs: ['sw'],
      pattern: /\bkitabu\s+mzuri\b/gi,
      replacement: 'kitabu kizuri',
      issueType: 'Grammar & Noun Class Agreement (Swahili)',
      reason:
        'Swahili "ki-" class nouns take "kizuri" instead of "mzuri" ("kitabu kizuri").',
    },
    // French calque fixes
    {
      langs: ['fr'],
      pattern: /\ben\s+ordre\s+de\b/gi,
      replacement: 'afin de',
      issueType: 'Grammar & Natural Phrasing (French)',
      reason: 'In French, English "in order to" is phrased "afin de" or "pour", not "en ordre de".',
    },
  ];

  for (const rule of grammarAutoFixes) {
    if (!rule.langs.includes(targetLanguage)) continue;
    const match = fixed.match(rule.pattern);
    if (match) {
      const sampleBefore = match[0];
      fixed = fixed.replace(rule.pattern, rule.replacement);
      autoFixedNotes.push({
        issueType: rule.issueType,
        status: 'auto-fixed',
        originalOrDraft: sampleBefore,
        suggestedFix: rule.replacement,
        reason: rule.reason,
      });
    }
  }

  return { fixedText: fixed, autoFixedNotes };
}

function getExcerptAroundIndex(text: string, index: number, spanLength: number): string {
  const start = Math.max(0, index - 24);
  const end = Math.min(text.length, index + spanLength + 24);
  let slice = text.slice(start, end).replace(/\s+/g, ' ').trim();
  // Trim partial outer words so the exact substring still matches translatedText when possible
  const rawSlice = text.slice(index, index + spanLength);
  if (slice.includes('\n')) return rawSlice;
  // Verify exact substring exists verbatim in text; otherwise fall back to rawSlice
  return text.includes(slice) ? slice : rawSlice;
}

/**
 * Scans the translated output against the original English document to highlight spots
 * that look off and ask the user to run a quick check (`status: 'needs-check'`).
 * Every `originalOrDraft` quotes an exact verbatim excerpt from `translatedText` when possible
 * so the UI can highlight it inline.
 */
export function analyzeTranslationAnomalies(
  sourceText: string,
  translatedText: string,
  targetLanguage: Exclude<DocumentLanguage, 'auto'>
): TranslationCoachNote[] {
  const notes: TranslationCoachNote[] = [];
  const seenExcerpts = new Set<string>();

  const pushFlag = (note: TranslationCoachNote) => {
    const key = `${note.issueType}::${note.originalOrDraft}`.toLowerCase();
    if (seenExcerpts.has(key) || notes.length >= 10) return;
    seenExcerpts.add(key);
    notes.push({ ...note, status: 'needs-check' });
  };

  const srcParagraphs = sourceText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const tgtParagraphs = translatedText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  // 1. Critical numbers, times, dates, percentages, and phone digits
  const numMatches: string[] = sourceText.match(/\b\d+(?:[:./-]\d+)*%?\b/g) ?? [];
  const sourceNums: string[] = Array.from(
    new Set(numMatches.filter((n) => n.length >= 2 || Number(n) >= 2))
  );
  const missingNums = sourceNums.filter((n) => !translatedText.includes(n));
  if (missingNums.length > 0 && tgtParagraphs.length > 0) {
    // Try to locate the corresponding paragraph that held the first missing number
    const targetNum = missingNums[0];
    const srcIdx = srcParagraphs.findIndex((p) => p.includes(targetNum));
    const alignedTgt =
      (srcIdx >= 0 && tgtParagraphs[srcIdx]) || tgtParagraphs[0] || translatedText;
    const excerpt = alignedTgt.slice(0, 95).trim();
    if (excerpt) {
      pushFlag({
        issueType: 'Numbers / Times Look Off',
        originalOrDraft: excerpt,
        suggestedFix: `Confirm numbers/times appear accurately: ${missingNums.slice(0, 5).join(', ')}`,
        reason: `Looks off — please run a check. Numbers or times from the original (${missingNums
          .slice(0, 5)
          .join(', ')}) appear missing or altered here.`,
      });
    }
  }

  // 2. Policy negation check ("do not", "must not", "never", "prohibited")
  if (targetLanguage !== 'en') {
    const negationCueByLang: Partial<Record<Exclude<DocumentLanguage, 'auto'>, RegExp>> = {
      es: /\b(no|nunca|prohibido|prohibida|jam[aá]s|sin)\b/i,
      'hmn-white': /\b(tsis|txhob|tsis txhob)\b/i,
      'hmn-green': /\b(tsis|txhob|tsis txhob)\b/i,
      sw: /\b(si|hapana|marufuku|kamwe|usi\w+)\b/i,
      fr: /\b(ne|pas|jamais|interdit|aucun)\b/i,
      vi: /\b(kh[oô]ng|đừng|cấm|chưa)\b/i,
      so: /\b(ha|ma|mamnuuc|aan)\b/i,
      de: /\b(nicht|kein|keine|niemals|verboten)\b/i,
    };
    const tgtNegRe = negationCueByLang[targetLanguage];
    if (tgtNegRe) {
      for (let i = 0; i < Math.min(srcParagraphs.length, tgtParagraphs.length); i++) {
        const hasSrcNeg =
          /\b(do not|don't|must not|never|prohibited|not allowed|cannot|can't)\b/i.test(
            srcParagraphs[i]
          );
        if (hasSrcNeg && !tgtNegRe.test(tgtParagraphs[i])) {
          const excerpt = tgtParagraphs[i].slice(0, 90).trim();
          if (excerpt) {
            pushFlag({
              issueType: 'Policy Restriction Looks Off',
              originalOrDraft: excerpt,
              suggestedFix: 'Verify negative wording ("do not" / "never") was preserved',
              reason:
                'Looks off — please run a check. The original section states a rule or restriction, and a negation cue was not detected here.',
            });
          }
        }
      }
    }
  }

  // 3. Paragraph length ratio mismatch (skipped if identical untranslated text)
  if (translatedText.trim() !== sourceText.trim()) {
    for (let i = 0; i < Math.min(srcParagraphs.length, tgtParagraphs.length); i++) {
      const sLen = srcParagraphs[i].length;
      const tLen = tgtParagraphs[i].length;
      if (sLen < 45) continue;
      const ratio = tLen / sLen;
      if (ratio < 0.42 || ratio > 2.35) {
        const excerpt = tgtParagraphs[i].slice(0, 90).trim();
        if (excerpt) {
          pushFlag({
            issueType: 'Length Looks Off',
            originalOrDraft: excerpt,
            suggestedFix: 'Compare against original paragraph for missing or repeated lines',
            reason:
              ratio < 0.42
                ? 'Looks off — please run a check. This section looks much shorter than the original paragraph and may be missing details.'
                : 'Looks off — please run a check. This section looks unusually long compared to the original paragraph.',
          });
        }
      }
    }
  }

  // 4. Untranslated English HR/policy words still sitting inside non-English text
  if (targetLanguage !== 'en') {
    const englishHrRe =
      /\b(employee|handbook|required|schedule|benefits|absent|emergency|policy|supervisor|harassment|confidential|guidelines|department|please contact|mandatory|welcome to the)\b/gi;
    let match: RegExpExecArray | null;
    while ((match = englishHrRe.exec(translatedText)) !== null) {
      if (notes.length >= 10) break;
      const excerpt = getExcerptAroundIndex(translatedText, match.index, match[0].length);
      if (excerpt) {
        pushFlag({
          issueType: 'Untranslated English Spot',
          originalOrDraft: excerpt,
          suggestedFix: 'Translate this English phrase into the target language',
          reason: `Looks off — please run a check. "${match[0]}" is still in English and may need full-sentence translation.`,
        });
      }
    }
  }

  // 5. Hmong RPA non-Hmong consonant clusters check
  if (targetLanguage === 'hmn-white' || targetLanguage === 'hmn-green') {
    const nonHmongRe = /\b[a-zA-Z]*(?:tion|sion|ing|ght|sh|th(?!x))[a-zA-Z]*\b/gi;
    let match: RegExpExecArray | null;
    while ((match = nonHmongRe.exec(translatedText)) !== null) {
      if (notes.length >= 10) break;
      const word = match[0];
      if (/^(https?|docs|google|script|center)$/i.test(word)) continue;
      const excerpt = getExcerptAroundIndex(translatedText, match.index, word.length);
      pushFlag({
        issueType: 'Hmong RPA Spelling Looks Off',
        originalOrDraft: excerpt,
        suggestedFix: 'Verify Hmong RPA spelling / tone markers',
        reason: `Looks off — please run a check. "${word}" uses English letter patterns not typical in standard Hmong RPA.`,
      });
    }
  }

  // 6. Cross-Language Grammar, False Friends & Register Checks
  if (targetLanguage === 'es') {
    const esGrammarTraps: Array<{
      pattern: RegExp;
      sourceHint?: RegExp;
      suggestion: string;
      reason: string;
    }> = [
      {
        pattern: /\batender\b(?:\s+(?:a|una|el|la|reuni[oó]n|cita|clase))?/gi,
        sourceHint: /\battend(?:ing|ed|s)?\b/i,
        suggestion: 'asistir a (instead of "atender")',
        reason:
          'Looks off — please run a check. In Spanish, "atender" means to serve or help someone, while English "attend" an appointment or meeting is phrased "asistir a".',
      },
      {
        pattern: /\bsoportar\b/gi,
        sourceHint: /\bsupport\b/i,
        suggestion: 'apoyar / mantener (instead of "soportar")',
        reason:
          'Looks off — please run a check. In Spanish, "soportar" means to endure or tolerate something unpleasant; English "support" is usually "apoyar".',
      },
      {
        pattern: /\bintroducir\b/gi,
        sourceHint: /\bintroduc(?:e|ing|tion)\b/i,
        suggestion: 'presentar (instead of "introducir")',
        reason:
          'Looks off — please run a check. In Spanish, "introducir" means to insert something; introducing a person or idea is "presentar".',
      },
      {
        pattern: /\brealizar\b/gi,
        sourceHint: /\brealiz(?:e|ed|ing)\b/i,
        suggestion: 'darse cuenta de (instead of "realizar")',
        reason:
          'Looks off — please run a check. In Spanish, "realizar" means to perform or carry out; English "realize (notice)" is phrased "darse cuenta de".',
      },
    ];

    for (const trap of esGrammarTraps) {
      if (trap.sourceHint && !trap.sourceHint.test(sourceText)) continue;
      const m = trap.pattern.exec(translatedText);
      if (m) {
        const excerpt = getExcerptAroundIndex(translatedText, m.index, m[0].length);
        pushFlag({
          issueType: 'Spanish False Friend / Grammar',
          originalOrDraft: excerpt,
          suggestedFix: trap.suggestion,
          reason: trap.reason,
        });
      }
    }

    // Check mixed formal ("usted") vs informal ("tú") register in community handouts
    const hasFormalUsted = /\b(usted|su|sus|tiene|puede|llame|visite|env[ií]e)\b/i.test(
      translatedText
    );
    const informalMatch = /\b(t[uú]|tienes|puedes|debes|necesitas|llama a|visita nuestro)\b/i.exec(
      translatedText
    );
    if (hasFormalUsted && informalMatch) {
      const excerpt = getExcerptAroundIndex(
        translatedText,
        informalMatch.index,
        informalMatch[0].length
      );
      pushFlag({
        issueType: 'Grammar Register Mix (Tú vs Usted)',
        originalOrDraft: excerpt,
        suggestedFix: 'Use consistent polite "usted" phrasing for handouts',
        reason:
          'Looks off — please run a check. Spanish handouts sound clearer when polite "usted" forms aren’t mixed with informal "tú" forms.',
      });
    }
  }

  if (targetLanguage === 'hmn-white' || targetLanguage === 'hmn-green') {
    // Check missing Hmong classifier between number and noun (Hmong grammar: Number + Classifier + Noun)
    const missingClassifierMatch = /\b\d+\s+(neeg|menyuam|mivnyuam|hnub|tsev|ntawv)\b/i.exec(
      translatedText
    );
    if (missingClassifierMatch) {
      const noun = missingClassifierMatch[1];
      const cls = /neeg|menyuam|mivnyuam/i.test(noun) ? 'tug/tus' : 'daim/lub';
      const excerpt = getExcerptAroundIndex(
        translatedText,
        missingClassifierMatch.index,
        missingClassifierMatch[0].length
      );
      pushFlag({
        issueType: 'Hmong Classifier Grammar',
        originalOrDraft: excerpt,
        suggestedFix: `Add classifier between number and "${noun}" (e.g. ${cls} ${noun})`,
        reason:
          'Looks off — please run a check. Unlike English, Hmong grammar places a classifier (such as "tus/tug" for people) between a number and noun.',
      });
    }

    // Check "tsis yog" ("is not") used where English says "do not / must not" ("tsis txhob")
    for (let i = 0; i < Math.min(srcParagraphs.length, tgtParagraphs.length); i++) {
      if (
        /\b(do not|must not|never|prohibited)\b/i.test(srcParagraphs[i]) &&
        /\btsis yog\b/i.test(tgtParagraphs[i]) &&
        !/\btsis txhob\b/i.test(tgtParagraphs[i])
      ) {
        const excerpt = tgtParagraphs[i].slice(0, 90).trim();
        pushFlag({
          issueType: 'Hmong Rule Grammar (Tsis txhob vs Tsis yog)',
          originalOrDraft: excerpt,
          suggestedFix: 'Use "tsis txhob" for "do not / must not" rules',
          reason:
            'Looks off — please run a check. In Hmong, "tsis yog" means "is not", whereas "do not / must not" instructions use "tsis txhob".',
        });
      }
    }
  }

  if (targetLanguage === 'vi') {
    const hasPositiveSource = /\b(welcome|invited|eligible|receive|awarded|supported|benefit)\b/i.test(
      sourceText
    );
    const passiveBiMatch = /\bbị\s+\S+/i.exec(translatedText);
    if (hasPositiveSource && passiveBiMatch) {
      const excerpt = getExcerptAroundIndex(
        translatedText,
        passiveBiMatch.index,
        passiveBiMatch[0].length
      );
      pushFlag({
        issueType: 'Vietnamese Grammar (Bị vs Được)',
        originalOrDraft: excerpt,
        suggestedFix: 'Use "được" instead of "bị" for positive/helpful events',
        reason:
          'Looks off — please run a check. English passive voice translates to "bị" only for negative events; benefits, welcomes, and assistance use "được".',
      });
    }
  }

  // 7. English Idioms & Phrasal Verbs Check (Phrases that aren't said word-for-word in other languages)
  if (targetLanguage !== 'en') {
    const englishIdioms: Array<{
      pattern: RegExp;
      phrase: string;
      naturalMeaning: string;
    }> = [
      {
        pattern: /\breach out(?:\s+to)?\b/i,
        phrase: 'reach out',
        naturalMeaning: 'contact / message / call directly',
      },
      {
        pattern: /\btouch base\b/i,
        phrase: 'touch base',
        naturalMeaning: 'check in / follow up briefly',
      },
      {
        pattern: /\bdrop[- ]in\b|\bdrop by\b/i,
        phrase: 'drop in / drop by',
        naturalMeaning: 'visit without an appointment (walk-in)',
      },
      {
        pattern: /\bfill out\b/i,
        phrase: 'fill out',
        naturalMeaning: 'complete a form / write in details',
      },
      {
        pattern: /\bcall off\b/i,
        phrase: 'call off',
        naturalMeaning: 'cancel an event or shift',
      },
      {
        pattern: /\bkeep in mind\b/i,
        phrase: 'keep in mind',
        naturalMeaning: 'remember / pay attention to',
      },
      {
        pattern: /\bon the same page\b/i,
        phrase: 'on the same page',
        naturalMeaning: 'in agreement / sharing the same understanding',
      },
      {
        pattern: /\btake care of\b/i,
        phrase: 'take care of',
        naturalMeaning: 'handle / assist / look after',
      },
    ];

    let idiomFlags = 0;
    for (const idiom of englishIdioms) {
      if (idiomFlags >= 2) break;
      const srcIdx = srcParagraphs.findIndex((p) => idiom.pattern.test(p));
      if (srcIdx >= 0 && tgtParagraphs[srcIdx]) {
        const excerpt = tgtParagraphs[srcIdx].slice(0, 90).trim();
        if (excerpt) {
          pushFlag({
            issueType: 'Cross-Language Phrasing Check',
            originalOrDraft: excerpt,
            suggestedFix: `Verify meaning conveys "${idiom.naturalMeaning}" naturally`,
            reason: `Looks off — please run a check. The English document uses "${idiom.phrase}", which is phrased differently in other languages—check that it means "${idiom.naturalMeaning}" rather than a word-for-word translation.`,
          });
          idiomFlags++;
        }
      }
    }
  }

  // 8. Legal Clarity, Obligation Strength & Cultural Concept Checks
  if (targetLanguage !== 'en') {
    // 8a. Check strong legal obligation words ("must", "shall", "mandatory", "required by law")
    const strongObligationByLang: Partial<Record<Exclude<DocumentLanguage, 'auto'>, RegExp>> = {
      es: /\b(debe|deben|deber[aá]|obligatorio|obligatoria|es necesario|requiere|prohibido|se exige)\b/i,
      'hmn-white': /\b(yuav tsum|tsis txhob|yuav tau ua raws)\b/i,
      'hmn-green': /\b(yuav tsum|tsis txhob|yuav tau ua raws)\b/i,
      sw: /\b(lazima|sharti|ni wajibu|marufuku|inahitajika)\b/i,
      fr: /\b(doit|doivent|obligatoire|il est interdit|tenu de)\b/i,
      vi: /\b(phải|bắt buộc|cấm|có trách nhiệm)\b/i,
      so: /\b(waa in|waajib|mamnuuc|lagama maarmaan)\b/i,
    };
    const tgtMustRe = strongObligationByLang[targetLanguage];
    if (tgtMustRe) {
      for (let i = 0; i < Math.min(srcParagraphs.length, tgtParagraphs.length); i++) {
        const hasLegalMust =
          /\b(must|shall|required by law|mandatory|legally required|is prohibited)\b/i.test(
            srcParagraphs[i]
          );
        if (hasLegalMust && !tgtMustRe.test(tgtParagraphs[i])) {
          const excerpt = tgtParagraphs[i].slice(0, 90).trim();
          if (excerpt) {
            pushFlag({
              issueType: 'Legal Obligation Strength Check',
              originalOrDraft: excerpt,
              suggestedFix: 'Verify mandatory wording ("must" / "required") was not softened',
              reason:
                'Looks off — please run a check. The original rule uses binding language ("must" / "shall" / "mandatory") — make sure the translation does not sound merely optional.',
            });
          }
        }
      }
    }

    // 8b. Legal & Cultural Concepts that do not translate literally across languages
    const legalCulturalConcepts: Array<{
      pattern: RegExp;
      concept: string;
      guidance: string;
    }> = [
      {
        pattern: /\bat[- ]will\b/i,
        concept: 'at-will employment',
        guidance:
          'Many languages have no direct phrase for "at-will"; explain clearly that either the employee or center may end employment at any time for any lawful reason.',
      },
      {
        pattern: /\bwaive(?:r|s|d)?\b|\brelease of liability\b/i,
        concept: 'waiver / release of liability',
        guidance:
          'Ensure readers clearly understand whether they are giving up legal rights or claims before signing—literal words often confuse what "waive" means.',
      },
      {
        pattern: /\bwritten consent\b|\binformed consent\b/i,
        concept: 'written / informed consent',
        guidance:
          'Confirm it clearly states voluntary agreement after understanding all risks and choices, respecting cultural decision-making norms.',
      },
      {
        pattern: /\bgrievance\b|\bappeal\b|\bretaliation\b/i,
        concept: 'grievance / appeal / non-retaliation',
        guidance:
          'Some cultures hesitate to challenge authority; verify this clearly reassures readers of their protected right to speak up safely without punishment.',
      },
      {
        pattern: /\bconfidential(?:ity)?\b|\bhipaa\b|\bprotected health\b/i,
        concept: 'confidentiality / HIPAA privacy',
        guidance:
          'Verify it clearly explains who may and may not see private records, rather than just using an unfamiliar legal acronym.',
      },
      {
        pattern: /\bmandatory reporter\b/i,
        concept: 'mandatory reporter',
        guidance:
          'Explain plainly that staff are required by state law to report suspected abuse or neglect—do not rely on a literal two-word translation.',
      },
    ];

    let legalFlags = 0;
    for (const item of legalCulturalConcepts) {
      if (legalFlags >= 2) break;
      const srcIdx = srcParagraphs.findIndex((p) => item.pattern.test(p));
      if (srcIdx >= 0 && tgtParagraphs[srcIdx]) {
        const excerpt = tgtParagraphs[srcIdx].slice(0, 90).trim();
        if (excerpt) {
          pushFlag({
            issueType: 'Legal & Cultural Equivalence Check',
            originalOrDraft: excerpt,
            suggestedFix: `Unpack "${item.concept}" plainly so rights & duties are unmistakable`,
            reason: `Looks off — please run a check (${item.concept}). ${item.guidance}`,
          });
          legalFlags++;
        }
      }
    }
  }

  return notes;
}

/**
 * Runs 100% client-side with ZERO API calls:
 * 1. Tries Chrome's built-in on-device Translator API when supported by the browser & language.
 * 2. Automatically fixes safe punctuation/spacing/duplicate-word issues and known dictionary terms.
 * 3. Flags anomalies (numbers, policy negations, length, untranslated English, Hmong RPA hints)
 *    as `needs-check` so staff can review highlighted spots or click Run Check.
 */
export async function runOfflineLocalTranslator(options: {
  sourceText: string;
  existingTranslation: string;
  targetLanguage: Exclude<DocumentLanguage, 'auto'>;
  customEntries?: CustomGlossaryEntry[];
  onProgress?: (label: string) => void;
  signal?: AbortSignal;
}): Promise<TranslationCoachResult & { engineUsed: 'chrome-on-device' | 'embedded-glossary' }> {
  const {
    sourceText,
    existingTranslation,
    targetLanguage,
    customEntries = [],
    onProgress,
    signal,
  } = options;

  const lowerSource = sourceText.toLowerCase();

  // 1. Collect matching terms from embedded + custom dictionaries
  const glossaryMatches: Array<{ en: string; target: string; category: string }> = [];

  for (const item of customEntries) {
    if (lowerSource.includes(item.source.toLowerCase())) {
      glossaryMatches.push({
        en: item.source,
        target: item.target,
        category: 'Custom Dictionary',
      });
    }
  }

  for (const entry of COMMUNITY_GLOSSARY) {
    const keyword = entry.en.toLowerCase();
    const words = keyword.split(/\s+/).filter((w) => w.length >= 5);
    const matched =
      lowerSource.includes(keyword) || words.some((w) => lowerSource.includes(w));
    if (matched) {
      glossaryMatches.push({
        en: entry.en,
        target: getGlossaryTranslationForLang(entry, targetLanguage),
        category: entry.category,
      });
    }
  }

  // 2. Try Chrome Built-in On-Device Translator (zero server/API calls)
  const browserApi = getBrowserTranslatorApi();
  const bcpTarget = CHROME_TRANSLATOR_LANG_MAP[targetLanguage];

  if (browserApi && bcpTarget && !existingTranslation.trim()) {
    try {
      const availability = await browserApi.availability({
        sourceLanguage: 'en',
        targetLanguage: bcpTarget,
      });

      if (availability !== 'unavailable') {
        onProgress?.(
          availability === 'downloadable'
            ? 'Downloading local browser language pack (one-time, free)…'
            : 'Translating locally on your device (no API calls)…'
        );

        const translator = await browserApi.create({
          sourceLanguage: 'en',
          targetLanguage: bcpTarget,
          signal,
          monitor(m) {
            m.addEventListener('downloadprogress', (e: Event) => {
              const pe = e as ProgressEvent & { loaded?: number };
              if (typeof pe.loaded === 'number') {
                onProgress?.(`Downloading local language pack: ${Math.round(pe.loaded * 100)}%`);
              }
            });
          },
        });

        try {
          const paragraphs = sourceText.split(/\n{2,}/);
          const outParagraphs: string[] = [];
          for (let i = 0; i < paragraphs.length; i++) {
            if (signal?.aborted) break;
            const p = paragraphs[i].trim();
            if (!p) continue;
            if (paragraphs.length > 1) {
              onProgress?.(`Translating on-device (${i + 1}/${paragraphs.length})…`);
            }
            const translated = await translator.translate(p);
            outParagraphs.push(translated.trim());
          }
          const combined = outParagraphs.join('\n\n');
          if (combined) {
            const { fixedText, autoFixedNotes } = applySafeAutoFixes(
              combined,
              targetLanguage,
              customEntries
            );
            const anomalyNotes = analyzeTranslationAnomalies(
              sourceText,
              fixedText,
              targetLanguage
            );
            const verifiedNotes: TranslationCoachNote[] = glossaryMatches
              .filter((m) => fixedText.toLowerCase().includes(m.target.toLowerCase()))
              .slice(0, 6)
              .map((m) => ({
                issueType: `Verified (${m.category})`,
                status: 'auto-fixed',
                originalOrDraft: m.en,
                suggestedFix: m.target,
                reason: 'Matched preferred CP Center term from the embedded offline dictionary.',
              }));

            const combinedNotes = [...anomalyNotes, ...autoFixedNotes, ...verifiedNotes];

            return {
              engineUsed: 'chrome-on-device',
              detectedSourceLanguage: 'English (Local Browser AI)',
              improvedTranslation: fixedText,
              overallSummary: `Translated locally with zero API calls. Applied ${autoFixedNotes.length} automatic fix(es) and found ${anomalyNotes.length} spot(s) to double-check.`,
              changeNotes: combinedNotes,
              ttsReadabilityTip:
                anomalyNotes.length > 0
                  ? 'Review any highlighted spots below or click Run Check before exporting audio.'
                  : 'Looks clean—preview with a Google voice before clicking Accept & Download WAV.',
            };
          }
        } finally {
          translator.destroy?.();
        }
      }
    } catch {
      // Fall through cleanly to embedded glossary mode
    }
  }

  // 3. Fallback / Existing Draft Audit:
  // Apply safe auto-fixes + embedded dictionary substitutions, then detect spots that look off.
  const baseText = existingTranslation.trim() || sourceText;
  const { fixedText, autoFixedNotes } = applySafeAutoFixes(
    baseText,
    targetLanguage,
    customEntries
  );
  const anomalyNotes = analyzeTranslationAnomalies(sourceText, fixedText, targetLanguage);

  const verifiedGlossaryNotes: TranslationCoachNote[] = glossaryMatches
    .filter((m) => fixedText.toLowerCase().includes(m.target.toLowerCase()))
    .slice(0, 6)
    .map((m) => ({
      issueType: `Verified (${m.category})`,
      status: 'auto-fixed',
      originalOrDraft: m.en,
      suggestedFix: m.target,
      reason: 'Confirmed matching CP Center dictionary wording in the text.',
    }));

  const noBrowserReason = existingTranslation.trim()
    ? 'Audited your existing translation draft locally with zero API calls.'
    : targetLanguage === 'hmn-white' || targetLanguage === 'hmn-green'
    ? 'Browser on-device translators do not include Hmong yet, so the embedded Hmong RPA dictionary auto-fixed matching terms.'
    : 'Your current browser does not expose Chrome’s built-in Translator API, so the embedded offline dictionary auto-fixed matching terms.';

  const combinedNotes = [...anomalyNotes, ...autoFixedNotes, ...verifiedGlossaryNotes];

  return {
    engineUsed: 'embedded-glossary',
    detectedSourceLanguage: existingTranslation.trim()
      ? 'Draft Review (Offline)'
      : 'English (Embedded Offline Dictionary)',
    improvedTranslation: fixedText,
    overallSummary: `${noBrowserReason} Automatically fixed ${autoFixedNotes.length} item(s) and highlighted ${anomalyNotes.length} spot(s) that look off.`,
    changeNotes: combinedNotes,
    ttsReadabilityTip:
      anomalyNotes.length > 0
        ? 'Click Run Check on any highlighted spot below to have Gemini AI verify and rewrite just that excerpt.'
        : 'For full-sentence translation in Hmong or non-Chrome browsers, switch to Gemini AI Coach anytime.',
  };
}
