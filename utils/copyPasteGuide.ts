/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const COPY_PASTE_GUIDE: Array<{ what: string; copy: string; paste: string }> = [
  {
    what: 'Google API key',
    copy: 'In Google AI Studio, click Get API key, then Create API key, and copy it.',
    paste: 'At the top of the Handout Pipeline, click Add key, paste it, and click Test and save.',
  },
  {
    what: 'Webfitters: the handouts page',
    copy: 'In Step 3, click Download website files. In Step 4, open the Webfitters tab and copy the note.',
    paste: 'Paste the note into an email to Webfitters and attach the zip.',
  },
  {
    what: 'Webfitters: the handouts link',
    copy: 'In Step 4, copy the link shown for this handout.',
    paste: 'Put it on the Handouts page of the website, on a button or the handout title.',
  },
  {
    what: 'Canva: the QR code',
    copy: 'In the QR card on the right, click PNG.',
    paste: 'In Canva, upload it under Uploads and drag it onto the flyer. Scan it with a phone before printing.',
  },
  {
    what: 'Canva: translated text for a flyer',
    copy: 'In Step 4, open the Canva tab and click Copy Spanish text (or another language).',
    paste: 'In Canva, click a text box and paste.',
  },
  {
    what: 'Canva Code: language buttons',
    copy: 'In Step 4, open the Canva tab and click Copy Canva Code prompt. The links are already in it.',
    paste: 'On the Canva home page, choose Code and paste the prompt into the chat. Canva builds the buttons, and each one opens the handout in that language. Do not import the handout page itself into Canva: Canva turns off its language buttons and audio.',
  },
  {
    what: 'A text-only WordPress page',
    copy: 'In Step 3, click Copy HTML.',
    paste: 'In WordPress, add a Custom HTML block and paste. This version has no recordings.',
  },
];

export const APPS_SCRIPT_STEPS: string[] = [
  'Go to script.google.com with the center\'s Google account and click New project.',
  'In Step 3 of this app, open Advanced: Apps Script, choose Code.gs, and click Copy Code.gs.',
  'In the script project, open Code.gs, select everything in it, and paste over it.',
  'Next to Files, click + and choose HTML. Name the file Index with a capital I. Google adds .html itself.',
  'Back in this app, choose Index.html and click Copy Index.html. In the script project, select everything in Index.html and paste over it. Save.',
  'For voices and translations, open Project Settings, find Script Properties, and add a property named GEMINI_API_KEY with your Google key as the value.',
  'Click Deploy, then New deployment, and choose Web app. Set Execute as to Me and Who has access to Anyone. Click Deploy and approve the permissions.',
  'Copy the web app address that ends in /exec. In Step 4, choose Apps Script as the QR destination and paste it there.',
  'To update it later, paste both files again, then click Deploy, Manage deployments, the pencil, and New version. The address and QR code stay the same.',
];

export const APPS_SCRIPT_NOTE =
  'You only need this if you want a copy that runs from Google Drive. It makes its audio while visitors listen, so it uses the Google key each time. The website files play saved recordings and do not.';

/** Canva Code builds from a description, so this describes buttons that open the real handout page. */
export function buildCanvaCodePrompt(
  title: string,
  handoutUrl: string,
  languages: Array<{ code: string; name: string }>
): string {
  const buttons = languages.map(({ code, name }) => {
    const url = new URL(handoutUrl);
    // An Apps Script page asks for the language itself.
    if (url.hostname !== 'script.google.com') url.searchParams.set('lang', code);
    return `- "${name}" opens ${url.href}`;
  });
  return [
    `Create a simple, calm, mobile-friendly block titled "${title}".`,
    'Under the title, show one large button for each language, with high contrast and readable text:',
    ...buttons,
    'Each button must be a normal link that opens in a new tab. Use the web addresses exactly as written.',
    'Do not add any other text, forms, or features.',
  ].join('\n');
}
