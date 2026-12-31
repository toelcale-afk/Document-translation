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

/** The center's logo, cropped from a screenshot of its site. */
const LOGO =
  'data:image/png;base64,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';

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
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;600&family=Montserrat:wght@700;900&display=swap" />
<style>
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body { display: flex; flex-direction: column; font-family: system-ui, sans-serif; color: #222; background: #fff; }
  .note { margin: 0; padding: 7px 14px; background: #fef3c7; color: #78350f; font-size: 13px; text-align: center; }
  .bar { display: flex; align-items: center; gap: 10px; padding: 9px 12px; background: #e5e7eb; border-bottom: 1px solid #d1d5db; }
  .bar button { width: 34px; height: 34px; border: 0; border-radius: 8px; background: #fff; font-size: 17px; cursor: pointer; }
  .bar button:disabled { opacity: .4; cursor: default; }
  .url { flex: 1; min-width: 0; padding: 8px 14px; border-radius: 999px; background: #fff; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .site { flex: 1; overflow: auto; }
  /* Colors sampled from screenshots of the center's site. */
  :root { --green: #4ca75a; --lime: #9ac94f; --orange: #ca672e; --yellow: #eaab3a; --blue: #215483; }
  .site { font-family: "Hanken Grotesk", system-ui, sans-serif; }
  .site h1, .site h2, .site h3, .site nav, .donate, .open { font-family: Montserrat, system-ui, sans-serif; }
  .inner { max-width: 1040px; margin: 0 auto; }
  .strip { margin: 0; padding: 8px 24px; background: var(--yellow); text-align: center; font-size: 14px; }
  header { position: relative; border-bottom: 1px solid #d4d4d4; }
  header .inner { display: flex; justify-content: space-between; align-items: center; gap: 24px; padding: 10px 24px; }
  header img { display: block; height: 56px; }
  .menu { display: flex; align-items: center; gap: 22px; }
  nav { display: flex; gap: 20px; font-size: 14px; font-weight: 700; }
  nav details { position: relative; }
  nav summary { cursor: pointer; list-style: none; }
  nav summary::-webkit-details-marker { display: none; }
  nav ul { position: absolute; z-index: 2; left: 0; min-width: 220px; margin: 10px 0 0; padding: 8px 0; list-style: none; background: #fff; border: 1px solid #d4d4d4; border-radius: 8px; box-shadow: 0 8px 20px rgba(0,0,0,.12); }
  nav li { padding: 7px 16px; }
  nav .here { border-bottom: 4px solid var(--lime); }
  .donate { padding: 10px 16px; border-radius: 8px; background: var(--green); color: #fff; font-size: 13px; font-weight: 900; text-align: center; text-transform: uppercase; white-space: nowrap; }
  .search { display: none; }
  .burger { display: none; width: 44px; height: 44px; border: 0; background: none; font-size: 28px; line-height: 1; cursor: pointer; }
  .hero { color: #fff; background:
    radial-gradient(circle at 74% 96%, var(--orange) 0 44px, transparent 45px),
    radial-gradient(circle at 82% 70%, var(--blue) 0 38px, transparent 39px),
    radial-gradient(circle at 90% 98%, var(--green) 0 50px, transparent 51px),
    radial-gradient(circle at 97% 62%, var(--yellow) 0 40px, transparent 41px),
    #35302a; }
  .hero .inner { padding: 44px 24px 52px; }
  .crumbs { margin: 0; font-size: 16px; }
  .wave { display: block; margin: 4px 0 18px; }
  .hero h1 { margin: 0 0 6px; font-size: 46px; font-weight: 900; line-height: 1.05; }
  .hero .lead { margin: 0; font-size: 20px; line-height: 1.45; }
  .content { padding: 48px 0 60px; background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1000 300' preserveAspectRatio='none'%3E%3Cpath d='M0 90C250-60 400 200 640 110S900 0 1000 10V170C850 190 760 300 560 270S250 60 0 230Z' fill='%23f5f5f5'/%3E%3C/svg%3E") center / 100% 100% no-repeat; }
  .content .inner { padding: 0 24px; }
  .content h2 { margin: 0 0 18px; font-size: 32px; font-weight: 900; color: var(--green); }
  .item { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px; padding: 20px; background: #fff; border: 1px solid #d4d4d4; border-radius: 10px; }
  .item h3 { margin: 0; font-size: 18px; color: var(--blue); }
  .open { padding: 13px 20px; border: 0; border-radius: 8px; background: var(--orange); color: #fff; font-size: 14px; font-weight: 900; text-transform: uppercase; cursor: pointer; }
  footer { background: linear-gradient(90deg, #56ae57, #86bf56); font-size: 14px; font-weight: 600; }
  footer .inner { display: flex; flex-wrap: wrap; gap: 10px 26px; padding: 22px 24px; }
  @media (max-width: 860px) {
    .burger { display: block; }
    .menu { display: none; position: absolute; z-index: 3; left: 0; right: 0; top: 100%; flex-direction: column; align-items: stretch; padding: 18px 24px 30px; background: #fff; border-bottom: 1px solid #d4d4d4; }
    .menu.is-open { display: flex; }
    .donate { order: -1; }
    .search { display: flex; justify-content: space-between; align-items: center; padding: 9px 14px; border: 1px solid #d4d4d4; border-radius: 8px; font-size: 14px; }
    nav { flex-direction: column; align-items: center; gap: 16px; font-size: 16px; text-align: center; }
    nav ul { position: static; margin: 6px 0 0; border: 0; box-shadow: none; font-size: 14px; }
    .hero h1 { font-size: 38px; }
  }
  button:focus-visible { outline: 3px solid #f59e0b; outline-offset: 2px; }
  iframe { flex: 1; width: 100%; border: 0; }
  [hidden] { display: none !important; }
</style>
</head>
<body>
  <p class="note">Example only. This is a mock-up, not the center&#39;s real website. Its menu, search and Donate button do nothing.</p>
  <div class="bar">
    <button id="back" type="button" aria-label="Back to the Handouts tab" disabled>&larr;</button>
    <div id="url" class="url">${listUrl}</div>
  </div>
  <div id="site" class="site">
    <p class="strip">The center&#39;s announcements appear here.</p>
    <header>
      <div class="inner">
        <img src="${LOGO}" alt="CP logo" />
        <button id="burger" class="burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="menu">&#9776;</button>
        <div id="menu" class="menu">
          <div class="search">What can we help you find?<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="#9ac94f" stroke-width="3" aria-hidden="true"><circle cx="13" cy="9" r="6.5" /><path d="M8 14l-6 6" /></svg></div>
          <nav aria-label="Example menu">${menu}</nav>
          <span class="donate">Donate Today!</span>
        </div>
      </div>
    </header>
    <div class="hero">
      <div class="inner">
        <p class="crumbs">Home &rsaquo; Handouts</p>
        <svg class="wave" width="96" height="12" viewBox="0 0 96 12" fill="none" stroke="#9ac94f" stroke-width="5" aria-hidden="true"><path d="M0 4q8-4 16 2t16 0 16 0 16 0 16 0 16 0" /></svg>
        <h1>Handouts</h1>
        <p class="lead">Open a handout, then choose your language.<br /><span lang="es">Abra un folleto y elija su idioma.</span></p>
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
      var burger = document.getElementById('burger');
      burger.addEventListener('click', function () {
        var isOpen = document.getElementById('menu').classList.toggle('is-open');
        burger.setAttribute('aria-expanded', String(isOpen));
        burger.innerHTML = isOpen ? '&times;' : '&#9776;';
      });
      document.getElementById('open').addEventListener('click', function () { show(true); });
      back.addEventListener('click', function () { show(false); });
    })();
  </script>
</body>
</html>`;
}
