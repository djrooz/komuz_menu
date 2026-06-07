'use strict';

// ── State ────────────────────────────────────────────────────────────
let currentLang = localStorage.getItem('komuz-lang') || 'ru';
let menuData    = null;
let cardObserver = null;

// ── DOM refs (assigned after DOMContentLoaded) ───────────────────────
let loader, header, nav, searchInput, menuMain, noResults;

// ── Boot ─────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loader      = document.getElementById('loader');
  header      = document.getElementById('site-header');
  nav         = document.getElementById('category-nav');
  searchInput = document.getElementById('search-input');
  menuMain    = document.getElementById('menu-main');
  noResults   = document.getElementById('no-results');

  setupScrolledClass();

  fetch('menu.json')
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(data => {
      menuData = data;
      const categories = mergeCategories(data.categories);
      buildNav(categories);
      buildMenu(categories);
      setLang(currentLang, false);
      setupSearch();
      setupScrollSpy();
      setupLangSwitcher();
      setupCardObserver();
      hideLoader();
    })
    .catch(err => {
      showError(err);
    });
});

// ── Helpers ──────────────────────────────────────────────────────────
function getLang(obj, lang) {
  const v = obj['name_' + lang];
  return (v && v.trim()) ? v.trim() : obj.name_ru;
}

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Category merging ─────────────────────────────────────────────────
const MERGE_GROUPS = [
  {
    match: (n) => ['закуски', 'салаты', 'salads'].includes(n.toLowerCase()),
    result: { name_ky: 'Татымдар жана салаттар', name_ru: 'Закуски и салаты', name_en: 'Appetizers & Salads' },
  },
  {
    match: (n) => ['прочее', 'бризоль', 'куурдак', 'лагман', 'кемоч', 'манты', 'мясные блюда', 'куриное мясо', 'рыба', 'пасты'].includes(n.toLowerCase()),
    result: { name_ky: 'Экинчи тамак', name_ru: 'Второе блюдо', name_en: 'Main Course' },
  },
  {
    match: (n) => ['вторые блюда', 'бешбармак'].includes(n.toLowerCase()),
    result: { name_ky: 'Бешбармак', name_ru: 'Бешбармак', name_en: 'Beshbarmak' },
  },
  {
    match: (n) => ['комбы', 'блюда на компанию'].includes(n.toLowerCase()),
    result: { name_ky: 'Компанияга тамактар', name_ru: 'Блюда на компанию', name_en: 'Sharing Dishes' },
  },
  {
    match: (n) => ['японские роллы', 'сеты из роллов'].includes(n.toLowerCase()),
    result: { name_ky: 'Жапон роллдору', name_ru: 'Японские роллы', name_en: 'Japanese Rolls' },
  },
  {
    match: (n) => ['шашлыки на тандыре', 'шашлык', 'шашлычные сеты'].includes(n.toLowerCase()),
    result: { name_ky: 'Шашлыктар', name_ru: 'Шашлыки', name_en: 'Grills & Kebabs' },
  },
  {
    match: (n) => ['соусы', 'гарниры'].includes(n.toLowerCase()),
    result: { name_ky: 'Соустар жана гарнирлер', name_ru: 'Гарниры и соусы', name_en: 'Sides & Sauces' },
  },
  {
    match: (n) => ['первые блюда', 'супы', 'шорпо, ужки'].includes(n.toLowerCase()),
    result: { name_ky: 'Шорпо', name_ru: 'Супы', name_en: 'Soups' },
    // These items are moved out of "Прочее" into this merged category
    extractItems: new Set([
      'Ак серке (бульон с сузмо)',
      'Кыйма кесме (суп с тефтели и лапшой)',
      'Мампар',
      'Суп с фрикадельками',
      'Алтын Уя (шорпо с оромо)',
      'Гульчатай суп',
    ]),
  },
];

function mergeCategories(categories) {
  // Build set of all items extracted from non-merge categories
  const extracted = new Map(); // name_ru → item (for items pulled from other categories)
  for (const group of MERGE_GROUPS) {
    if (!group.extractItems) continue;
    for (const cat of categories) {
      if (group.match(cat.name_ru)) continue; // belongs to the merge group itself
      for (const item of cat.items) {
        if (group.extractItems.has(item.name_ru)) extracted.set(item.name_ru, { item, group });
      }
    }
  }

  const out = [];
  const seenGroups = new Set();

  for (const cat of categories) {
    const group = MERGE_GROUPS.find(g => g.match(cat.name_ru));

    if (!group) {
      // Regular category — emit with extracted items removed
      const anyExtract = MERGE_GROUPS.some(g => g.extractItems);
      const items = anyExtract
        ? cat.items.filter(item => !extracted.has(item.name_ru))
        : cat.items;
      out.push({ ...cat, items });
      continue;
    }

    if (seenGroups.has(group)) continue;
    seenGroups.add(group);

    const baseItems = categories
      .filter(c => group.match(c.name_ru))
      .flatMap(c => c.items)
      .filter(item => !extracted.has(item.name_ru));
    const extra = group.extractItems
      ? [...group.extractItems].map(name => extracted.get(name)?.item).filter(Boolean)
      : [];

    out.push({ ...group.result, items: [...baseItems, ...extra] });
  }

  return out;
}

// ── Loader ───────────────────────────────────────────────────────────
function hideLoader() {
  loader.classList.add('fade-out');
  setTimeout(() => { loader.style.display = 'none'; }, 420);
}

function showError(err) {
  loader.innerHTML = `
    <div style="text-align:center;padding:20px;color:var(--text-secondary)">
      <div style="font-size:2rem;color:var(--accent);margin-bottom:12px">◆</div>
      <p style="font-size:0.9rem">Не удалось загрузить меню</p>
      <p style="font-size:0.7rem;color:var(--text-muted);margin-top:8px">${esc(err.message || err)}</p>
    </div>`;
}

// ── Sticky header shadow ─────────────────────────────────────────────
function setupScrolledClass() {
  const onScroll = () => {
    header.classList.toggle('scrolled', window.scrollY > 10);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
}

// ── Navigation ───────────────────────────────────────────────────────
function buildNav(categories) {
  categories.forEach((cat, i) => {
    const btn = document.createElement('button');
    btn.className = 'nav-pill';
    btn.dataset.target = `category-${i}`;
    btn.dataset.ru = cat.name_ru;
    btn.dataset.ky = getLang(cat, 'ky');
    btn.dataset.en = getLang(cat, 'en');
    btn.textContent = getLang(cat, currentLang);
    btn.addEventListener('click', () => {
      const sec = document.getElementById(`category-${i}`);
      if (sec) {
        const top = sec.getBoundingClientRect().top + window.scrollY - header.offsetHeight - 8;
        window.scrollTo({ top, behavior: 'smooth' });
      }
    });
    nav.appendChild(btn);
  });
}

function scrollNavPillToActive(idx) {
  const pill = nav.querySelector(`[data-target="category-${idx}"]`);
  if (!pill) return;
  const navRect  = nav.getBoundingClientRect();
  const pillRect = pill.getBoundingClientRect();
  const offset   = pillRect.left - navRect.left - navRect.width / 2 + pillRect.width / 2;
  nav.scrollBy({ left: offset, behavior: 'smooth' });
}

// ── Menu rendering ───────────────────────────────────────────────────
function buildMenu(categories) {
  const frag = document.createDocumentFragment();
  categories.forEach((cat, i) => {
    const sec = buildSection(cat, i);
    frag.appendChild(sec);
  });
  menuMain.appendChild(frag);
}

function buildSection(cat, idx) {
  const section = document.createElement('section');
  section.className = 'category-section';
  section.id = `category-${idx}`;

  const ru  = cat.name_ru;
  const ky  = getLang(cat, 'ky');
  const en  = getLang(cat, 'en');

  // Alt names are static — always show the non-Russian language names as grey subtitles
  const alts = [ky, en].filter((t, i, a) => t !== ru && a.indexOf(t) === i);
  const altSpans = alts.map(t => `<span class="category-alt">${esc(t)}</span>`).join('');

  section.innerHTML = `
    <div class="category-header">
      <h2 class="category-title" data-ru="${esc(ru)}" data-ky="${esc(ky)}" data-en="${esc(en)}">${esc(ru)}</h2>
      <div class="category-alts">${altSpans}</div>
      <div class="category-divider"><span class="category-divider-inner">◆ ◇ ◆</span></div>
    </div>
    <div class="category-grid"></div>`;

  const grid = section.querySelector('.category-grid');
  cat.items.forEach(item => {
    grid.appendChild(buildCard(item));
  });

  return section;
}

function buildCard(item) {
  const article = document.createElement('article');
  article.className = 'menu-card';

  const ru = item.name_ru;
  const ky = item.name_ky && item.name_ky.trim() ? item.name_ky.trim() : ru;
  const en = item.name_en && item.name_en.trim() ? item.name_en.trim() : ru;

  article.dataset.nameRu = ru;
  article.dataset.nameKy = ky;
  article.dataset.nameEn = en;

  // Image area
  const imageHTML = (item.photo_url)
    ? `<img src="${esc(item.photo_url)}" loading="lazy" alt="${esc(ru)}">`
    : buildPlaceholder();

  // Price area
  let priceHTML = '';
  if (item.price !== null && item.price !== undefined) {
    if (item.price_large) {
      priceHTML = `<div class="card-price-duo">
        <div>30 см — <strong>${item.price} с</strong></div>
        <div>40 см — <strong>${item.price_large} с</strong></div>
      </div>`;
    } else {
      priceHTML = `<span class="card-price">${item.price}&nbsp;${esc(item.currency || 'с')}</span>`;
    }
  }

  // Weight
  const weightHTML = item.weight
    ? `<span class="card-weight">${esc(item.weight)}</span>`
    : '<span></span>';

  // Description
  const descHTML = item.description
    ? `<p class="card-desc">${esc(item.description)}</p>`
    : '';

  article.innerHTML = `
    <div class="card-image">${imageHTML}</div>
    <div class="card-body">
      <h3 class="card-name" data-ru="${esc(ru)}" data-ky="${esc(ky)}" data-en="${esc(en)}">${esc(ru)}</h3>
      ${descHTML}
      <div class="card-footer">
        ${weightHTML}
        ${priceHTML}
      </div>
    </div>`;

  return article;
}

// ── SVG placeholder ──────────────────────────────────────────────────
function buildPlaceholder() {
  return `<svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
    <rect width="160" height="90" fill="#ede4cf"/>
    <!-- plate rings -->
    <circle cx="80" cy="45" r="30" fill="none" stroke="#c9631a" stroke-opacity="0.2" stroke-width="1.2"/>
    <circle cx="80" cy="45" r="22" fill="none" stroke="#c9631a" stroke-opacity="0.14" stroke-width="0.8"/>
    <circle cx="80" cy="45" r="11" fill="#c9631a" fill-opacity="0.1"/>
    <circle cx="80" cy="45" r="5"  fill="#c9631a" fill-opacity="0.15"/>
    <!-- top diamond band -->
    <g fill="#a06832" fill-opacity="0.18">
      <polygon points="80,6 84,10 80,14 76,10"/>
      <polygon points="66,10 69,13 66,16 63,13"/>
      <polygon points="94,10 97,13 94,16 91,13"/>
      <polygon points="52,14 55,17 52,20 49,17"/>
      <polygon points="108,14 111,17 108,20 105,17"/>
      <polygon points="38,19 41,22 38,25 35,22"/>
      <polygon points="122,19 125,22 122,25 119,22"/>
    </g>
    <!-- bottom diamond band -->
    <g fill="#a06832" fill-opacity="0.18">
      <polygon points="80,76 84,80 80,84 76,80"/>
      <polygon points="66,72 69,75 66,78 63,75"/>
      <polygon points="94,72 97,75 94,78 91,75"/>
      <polygon points="52,68 55,71 52,74 49,71"/>
      <polygon points="108,68 111,71 108,74 105,71"/>
    </g>
    <!-- side ornaments -->
    <g fill="#c9631a" fill-opacity="0.12">
      <polygon points="12,45 17,40 22,45 17,50"/>
      <polygon points="138,45 143,40 148,45 143,50"/>
      <polygon points="14,35 18,31 22,35 18,39"/>
      <polygon points="138,35 142,31 146,35 142,39"/>
      <polygon points="14,55 18,51 22,55 18,59"/>
      <polygon points="138,55 142,51 146,55 142,59"/>
    </g>
    <!-- corner dots -->
    <g fill="#a06832" fill-opacity="0.15">
      <circle cx="8"   cy="8"  r="2"/>
      <circle cx="152" cy="8"  r="2"/>
      <circle cx="8"   cy="82" r="2"/>
      <circle cx="152" cy="82" r="2"/>
    </g>
  </svg>`;
}

// ── Language ─────────────────────────────────────────────────────────
function setupLangSwitcher() {
  document.querySelectorAll('.lang-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setLang(btn.dataset.lang, true);
    });
  });
}

function setLang(lang, animate) {
  currentLang = lang;
  localStorage.setItem('komuz-lang', lang);

  if (animate) {
    document.body.classList.add('lang-switching');
    setTimeout(() => applyLang(lang), 150);
    setTimeout(() => document.body.classList.remove('lang-switching'), 300);
  } else {
    applyLang(lang);
  }
}

function applyLang(lang) {
  // Update all data-ru/ky/en elements
  document.querySelectorAll('[data-ru]').forEach(el => {
    const val = el.dataset[lang];
    if (val !== undefined) el.textContent = val;
  });

  // Nav pills
  document.querySelectorAll('.nav-pill').forEach(pill => {
    pill.textContent = pill.dataset[lang] || pill.dataset.ru;
  });

  // Search placeholder
  const ph = { ky: 'Издөө...', ru: 'Поиск по меню...', en: 'Search menu...' };
  searchInput.placeholder = ph[lang] || ph.ru;

  // Active lang button
  document.querySelectorAll('.lang-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.lang === lang);
  });
}

// ── Search ───────────────────────────────────────────────────────────
function setupSearch() {
  searchInput.addEventListener('input', onSearch);
}

function onSearch(e) {
  const q = e.target.value.toLowerCase().trim();
  let found = 0;

  document.querySelectorAll('.menu-card').forEach(card => {
    const hay = [card.dataset.nameRu, card.dataset.nameKy, card.dataset.nameEn]
      .join(' ').toLowerCase();
    const show = !q || hay.includes(q);
    card.style.display = show ? '' : 'none';
    if (show) found++;
  });

  // Hide/show entire sections
  document.querySelectorAll('.category-section').forEach(sec => {
    const anyVisible = [...sec.querySelectorAll('.menu-card')]
      .some(c => c.style.display !== 'none');
    sec.style.display = anyVisible ? '' : 'none';
  });

  noResults.hidden = !(q && !found);
}

// ── Scroll spy ───────────────────────────────────────────────────────
function setupScrollSpy() {
  const sections = document.querySelectorAll('.category-section');
  if (!sections.length) return;

  const spy = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const idx = entry.target.id.replace('category-', '');
        document.querySelectorAll('.nav-pill').forEach(p => {
          p.classList.toggle('active', p.dataset.target === entry.target.id);
        });
        scrollNavPillToActive(idx);
      }
    });
  }, {
    rootMargin: `-${Math.round(header.offsetHeight + 20)}px 0px -65% 0px`,
    threshold: 0,
  });

  sections.forEach(s => spy.observe(s));
}

// ── Card fade-in observer ────────────────────────────────────────────
function setupCardObserver() {
  cardObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        cardObserver.unobserve(entry.target);
      }
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });

  document.querySelectorAll('.menu-card').forEach(c => cardObserver.observe(c));
}
