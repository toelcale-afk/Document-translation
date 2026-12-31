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

/**
 * A pretend website, in a pretend browser window, that shows what visitors see once a handout is
 * linked from a Handouts tab. The center and address are made up so it can't pass for a real site.
 */
export function buildWebsitePreviewHtml(title: string, pageName: string, handoutHtml: string): string {
  const listUrl = 'https://www.example.org/handouts';
  const pageUrl = `${listUrl}/${pageName}.html`;
  const safeTitle = escapeHtml(title);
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
  header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px 24px; padding: 16px 24px; border-bottom: 1px solid #e5e7eb; }
  .name { font-size: 18px; font-weight: 700; color: #115e59; }
  nav { display: flex; flex-wrap: wrap; gap: 18px; font-size: 15px; color: #6b7280; }
  nav .here { color: #115e59; font-weight: 700; border-bottom: 3px solid #0f766e; padding-bottom: 3px; }
  .content { max-width: 760px; margin: 0 auto; padding: 30px 24px 48px; }
  h1 { margin: 0 0 6px; font-size: 28px; }
  .content p { margin: 0 0 22px; color: #4b5563; line-height: 1.55; }
  .item { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px; padding: 18px; border: 1px solid #d1d5db; border-radius: 12px; }
  .item h2 { margin: 0; font-size: 18px; }
  .open { padding: 11px 18px; border: 0; border-radius: 9px; background: #0f766e; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  button:focus-visible { outline: 3px solid #f59e0b; outline-offset: 2px; }
  iframe { flex: 1; width: 100%; border: 0; }
  [hidden] { display: none !important; }
</style>
</head>
<body>
  <p class="note">Example only. This is not a real website, and the center's name and address are made up.</p>
  <div class="bar">
    <button id="back" type="button" aria-label="Back to the Handouts tab" disabled>&larr;</button>
    <div id="url" class="url">${listUrl}</div>
  </div>
  <div id="site" class="site">
    <header>
      <div class="name">Example Community Center</div>
      <nav aria-label="Example website menu">
        <span>Home</span><span>Services</span><span class="here" aria-current="page">Handouts</span><span>Contact</span>
      </nav>
    </header>
    <div class="content">
      <h1>Handouts</h1>
      <p>Open a handout, then choose your language.<br /><span lang="es">Abra un folleto y elija su idioma.</span></p>
      <div class="item">
        <h2>${safeTitle}</h2>
        <button id="open" class="open" type="button">Open / Abrir</button>
      </div>
    </div>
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
