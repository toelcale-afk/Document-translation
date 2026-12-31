/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Menu wording and order from wearecp.org, plus the Handouts tab. Nothing in it is a working link. */
const MENU: Array<{ label: string; items?: string[] }> = [
  {
    label: 'About',
    items: ['We Are CP', 'Impact Stories', 'Board of Directors', 'Leadership Team', 'DEI Statement', 'Accessibility Statement'],
  },
  {
    label: 'Services',
    items: ['Adult Day Services', 'Aquatic Center', 'CP Early Education & Care', 'Therapy Services'],
  },
  { label: 'News & Events', items: ['Blog', 'Podcast', 'Events'] },
  { label: 'Handouts' },
  { label: 'Careers' },
  { label: 'Ways To Help', items: ['Volunteer', 'Donate', 'All Included'] },
  { label: 'Contact' },
];

/**
 * A mock-up of the center's website, in a pretend browser window, that shows what visitors see once a
 * handout is linked from a Handouts tab. It follows the layout of wearecp.org, so the example label
 * stays on screen, the address is not the real one, and it has no forms, donations or sign-ins.
 */
export function buildWebsitePreviewHtml(title: string, pageName: string, handoutHtml: string): string {
  const listUrl = 'https://www.example.org/handouts';
  const pageUrl = `${listUrl}/${pageName}.html`;
  const safeTitle = escapeHtml(title);
  const menu = MENU.map(({ label, items }) =>
    items
      ? `<details name="menu"><summary>${escapeHtml(label)}</summary><ul>${items
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join('')}</ul></details>`
      : `<span${label === 'Handouts' ? ' class="here" aria-current="page"' : ''}>${escapeHtml(label)}</span>`
  ).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Example website: ${safeTitle}</title>
<style>
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body { display: flex; flex-direction: column; font-family: system-ui, sans-serif; color: #1f2937; background: #fff; }
  .note { margin: 0; padding: 7px 14px; background: #fef3c7; color: #78350f; font-size: 13px; text-align: center; }
  .bar { display: flex; align-items: center; gap: 10px; padding: 9px 12px; background: #e5e7eb; border-bottom: 1px solid #d1d5db; }
  .bar button { width: 34px; height: 34px; border: 0; border-radius: 8px; background: #fff; font-size: 17px; cursor: pointer; }
  .bar button:disabled { opacity: .4; cursor: default; }
  .url { flex: 1; min-width: 0; padding: 8px 14px; border-radius: 999px; background: #fff; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .site { flex: 1; overflow: auto; }
  /* Change these three to match the center's colors. */
  :root { --brand: #1d4f7c; --accent: #b45309; --tint: #eef4f9; }
  .top { display: flex; justify-content: flex-end; padding: 8px 24px; background: var(--brand); }
  .donate { padding: 7px 16px; border-radius: 4px; background: var(--accent); color: #fff; font-size: 14px; font-weight: 700; }
  header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px 28px; padding: 16px 24px; border-bottom: 1px solid #e5e7eb; }
  .name { font-size: 32px; font-weight: 800; color: var(--brand); }
  nav { display: flex; flex-wrap: wrap; gap: 8px 20px; font-size: 15px; font-weight: 600; }
  nav details { position: relative; }
  nav summary { cursor: pointer; }
  nav ul { position: absolute; z-index: 2; left: 0; min-width: 210px; margin: 8px 0 0; padding: 8px 0; list-style: none; background: #fff; border: 1px solid #d1d5db; box-shadow: 0 8px 20px rgba(0,0,0,.12); font-weight: 400; }
  nav li { padding: 7px 16px; }
  nav .here { color: var(--brand); border-bottom: 3px solid var(--accent); padding-bottom: 3px; }
  .hero { padding: 26px 24px 34px; background: var(--tint); }
  .inner { max-width: 980px; margin: 0 auto; }
  .crumbs { margin: 0 0 14px; font-size: 13px; color: #4b5563; }
  h1 { margin: 0 0 8px; font-size: 36px; color: var(--brand); }
  .hero p:last-child { margin: 0; font-size: 18px; line-height: 1.5; }
  .content { padding: 34px 24px 48px; }
  .content h2 { margin: 0 0 16px; font-size: 24px; color: var(--brand); }
  .item { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px; padding: 18px; border: 1px solid #d1d5db; border-left: 5px solid var(--accent); }
  .item h3 { margin: 0; font-size: 18px; }
  .open { padding: 11px 20px; border: 0; border-radius: 4px; background: var(--brand); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  footer { padding: 24px; background: var(--brand); color: #fff; font-size: 14px; }
  footer .inner { display: flex; flex-wrap: wrap; gap: 10px 26px; }
  button:focus-visible { outline: 3px solid #f59e0b; outline-offset: 2px; }
  iframe { flex: 1; width: 100%; border: 0; }
  [hidden] { display: none !important; }
</style>
</head>
<body>
  <p class="note">Example only. This is a mock-up, not the center&#39;s real website. Its menu and Donate button do nothing.</p>
  <div class="bar">
    <button id="back" type="button" aria-label="Back to the Handouts tab" disabled>&larr;</button>
    <div id="url" class="url">${listUrl}</div>
  </div>
  <div id="site" class="site">
    <div class="top"><span class="donate">Donate Today!</span></div>
    <header>
      <div class="name">CP</div>
      <nav aria-label="Example menu">${menu}</nav>
    </header>
    <div class="hero">
      <div class="inner">
        <p class="crumbs">Home &rsaquo; Handouts</p>
        <h1>Handouts</h1>
        <p>Open a handout, then choose your language.<br /><span lang="es">Abra un folleto y elija su idioma.</span></p>
      </div>
    </div>
    <div class="content">
      <div class="inner">
        <h2>Read or listen</h2>
        <div class="item">
          <h3>${safeTitle}</h3>
          <button id="open" class="open" type="button">Open / Abrir</button>
        </div>
      </div>
    </div>
    <footer><div class="inner"><span>Example footer</span><span>Privacy Policy</span><span>Accessibility Statement</span></div></footer>
  </div>
  <iframe id="handout" title="${safeTitle}" sandbox="allow-scripts allow-popups" hidden></iframe>
  <template id="page">${escapeHtml(handoutHtml)}</template>
  <script>
    (function () {
      var site = document.getElementById('site');
      var frame = document.getElementById('handout');
      var back = document.getElementById('back');
      var url = document.getElementById('url');
      function show(opened) {
        if (opened) frame.srcdoc = document.getElementById('page').content.textContent;
        site.hidden = opened;
        frame.hidden = !opened;
        back.disabled = !opened;
        url.textContent = opened ? ${JSON.stringify(pageUrl)} : ${JSON.stringify(listUrl)};
      }
      document.getElementById('open').addEventListener('click', function () { show(true); });
      back.addEventListener('click', function () { show(false); });
    })();
  </script>
</body>
</html>`;
}
