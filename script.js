/* ============================================================
   NatfxJPMorgan — script.js
   GNews API integration + UI logic
   ============================================================ */

'use strict';

// ── CONFIG ──────────────────────────────────────────────────
const API_KEY     = 'ad9acc130aff907296deef5003b6e002';
const GNEWS_BASE  = 'https://gnews.io/api/v4/search';
const REFRESH_MS  = 300_000; // 5 min
const NEWS_PER_PAGE = 9;

// Category → query mapping
const CATEGORIES = {
  forex:   'forex trading currency exchange rate',
  gold:    'gold price XAU commodity market',
  crypto:  'bitcoin ethereum cryptocurrency market',
  stocks:  'stock market Wall Street NYSE NASDAQ',
  economy: 'global economy Fed interest rate inflation'
};

// ── STATE ────────────────────────────────────────────────────
let allArticles   = [];
let filteredArticles = [];
let currentPage   = 1;
let currentCat    = 'all';
let searchQuery   = '';
let refreshTimer  = null;

// ── INIT ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  AOS.init({ duration: 700, once: true, offset: 60 });
  initNavbar();
  initStatCounters();
  initContactForm();
  loadTicker();
  loadAllNews();
  startAutoRefresh();
  bindSearchAndFilter();
});

// ── NAVBAR SCROLL ────────────────────────────────────────────
function initNavbar() {
  const nav = document.getElementById('mainNav');
  window.addEventListener('scroll', () => {
    nav.classList.toggle('scrolled', window.scrollY > 80);
  });
}

// ── AUTO REFRESH ─────────────────────────────────────────────
function startAutoRefresh() {
  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => {
    loadTicker();
    loadAllNews();
  }, REFRESH_MS);
}

// ── REFRESH BUTTON ───────────────────────────────────────────
function refreshAllNews() {
  const btn = document.getElementById('refreshNewsBtn');
  btn.classList.add('disabled');
  btn.innerHTML = '<i class="fas fa-circle-notch fa-spin me-1"></i>Refreshing…';
  loadTicker();
  loadAllNews().finally(() => {
    btn.classList.remove('disabled');
    btn.innerHTML = '<i class="fas fa-sync-alt me-1"></i>Refresh';
  });
}

// ── FETCH HELPER ─────────────────────────────────────────────
async function fetchNews(query, maxItems = 10, lang = 'en') {
  const url = `${GNEWS_BASE}?q=${encodeURIComponent(query)}&lang=${lang}&max=${maxItems}&apikey=${API_KEY}`;
  const res  = await fetch(url);
  if (!res.ok) throw new Error(`GNews API error: ${res.status}`);
  const data = await res.json();
  return data.articles || [];
}

// ── TICKER ───────────────────────────────────────────────────
async function loadTicker() {
  const track = document.getElementById('tickerTrack');

  try {
    // Fetch a small sample from each category
    const queries = ['forex exchange rate', 'gold price', 'bitcoin ethereum', 'stock market'];
    const results = await Promise.allSettled(queries.map(q => fetchNews(q, 4)));

    const items = [];
    const catLabels = ['FOREX', 'GOLD', 'CRYPTO', 'STOCKS'];

    results.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        r.value.forEach(a => {
          items.push({ cat: catLabels[i], title: a.title });
        });
      }
    });

    if (items.length === 0) throw new Error('No ticker data');

    // Duplicate for seamless loop
    const doubled = [...items, ...items];
    track.innerHTML = doubled
      .map(it => `<span class="ticker-item"><span class="ticker-cat">${it.cat}</span>${truncate(it.title, 90)}</span>`)
      .join('');

    // Adjust animation speed to content length
    const speed = Math.max(40, doubled.length * 5);
    track.style.animationDuration = `${speed}s`;

    setLastUpdate('tickerLastUpdate');
  } catch (err) {
    console.warn('Ticker fetch error:', err);
    track.innerHTML = '<span class="ticker-item"><span class="ticker-cat">INFO</span>News ticker temporarily unavailable. Retrying…</span>';
  }
}

// ── ALL NEWS ─────────────────────────────────────────────────
async function loadAllNews() {
  showNewsSpinner(true);

  try {
    const catKeys = Object.keys(CATEGORIES);
    const results = await Promise.allSettled(
      catKeys.map(cat => fetchNews(CATEGORIES[cat], 8).then(arts => arts.map(a => ({ ...a, _cat: cat }))))
    );

    const merged = [];
    const seenUrls = new Set();

    results.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        r.value.forEach(a => {
          if (!seenUrls.has(a.url)) {
            seenUrls.add(a.url);
            merged.push(a);
          }
        });
      }
    });

    if (merged.length === 0) throw new Error('No articles returned');

    // Sort newest first
    merged.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
    allArticles = merged;
    applyFiltersAndRender();
    setLastUpdate('newsLastUpdate');
  } catch (err) {
    console.error('News fetch error:', err);
    showNewsError();
  } finally {
    showNewsSpinner(false);
  }
}

// ── FILTER + SEARCH + PAGINATE ───────────────────────────────
function applyFiltersAndRender() {
  let list = [...allArticles];

  if (currentCat !== 'all') {
    list = list.filter(a => a._cat === currentCat);
  }

  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase();
    list = list.filter(a =>
      (a.title || '').toLowerCase().includes(q) ||
      (a.description || '').toLowerCase().includes(q) ||
      (a.source?.name || '').toLowerCase().includes(q)
    );
  }

  filteredArticles = list;
  currentPage = 1;
  renderNewsGrid();
  renderPagination();
}

function renderNewsGrid() {
  const grid = document.getElementById('newsGrid');
  const spinner = document.getElementById('newsSpinner');
  if (spinner) spinner.remove();

  const start = (currentPage - 1) * NEWS_PER_PAGE;
  const page  = filteredArticles.slice(start, start + NEWS_PER_PAGE);

  if (filteredArticles.length === 0) {
    grid.innerHTML = `
      <div class="col-12">
        <div class="news-unavailable">
          <i class="fas fa-newspaper"></i>
          <h5>No Results Found</h5>
          <p>Try a different search or category filter.</p>
        </div>
      </div>`;
    return;
  }

  grid.innerHTML = page.map(buildNewsCard).join('');
}

function buildNewsCard(article) {
  const catLabel = (article._cat || 'news').toUpperCase();
  const imgHtml = article.image
    ? `<img src="${escHtml(article.image)}" class="news-card-img" alt="${escHtml(article.title)}" loading="lazy" onerror="this.parentElement.innerHTML='<div class=\\'news-card-img-placeholder\\'><i class=\\'fas fa-chart-line\\'></i></div>'">`
    : `<div class="news-card-img-placeholder"><i class="fas fa-chart-line"></i></div>`;

  const desc   = article.description ? truncate(article.description, 120) : 'Read the full article for details.';
  const time   = formatTime(article.publishedAt);
  const source = article.source?.name || 'News Source';

  return `
    <div class="col-xl-4 col-md-6">
      <div class="news-card">
        ${imgHtml}
        <div class="news-card-body">
          <div class="news-card-cat">${catLabel}</div>
          <div class="news-card-title">${escHtml(article.title)}</div>
          <div class="news-card-desc">${escHtml(desc)}</div>
          <div class="news-card-meta">
            <span class="news-card-source"><i class="fas fa-rss-square me-1"></i>${escHtml(source)}</span>
            <span><i class="far fa-clock me-1"></i>${time}</span>
          </div>
          <a href="${escHtml(article.url)}" target="_blank" rel="noopener noreferrer" class="btn-read-more">
            Read Full Article <i class="fas fa-external-link-alt ms-1" style="font-size:.6rem"></i>
          </a>
        </div>
      </div>
    </div>`;
}

function renderPagination() {
  const container = document.getElementById('newsPagination');
  const total = Math.ceil(filteredArticles.length / NEWS_PER_PAGE);

  if (total <= 1) { container.innerHTML = ''; return; }

  const pages = [];
  const start = Math.max(1, currentPage - 2);
  const end   = Math.min(total, start + 4);

  pages.push(`<li class="page-item ${currentPage===1?'disabled':''}">
    <a class="page-link" href="#news" onclick="gotoPage(${currentPage-1})">‹</a></li>`);

  for (let i = start; i <= end; i++) {
    pages.push(`<li class="page-item ${i===currentPage?'active':''}">
      <a class="page-link" href="#news" onclick="gotoPage(${i})">${i}</a></li>`);
  }

  pages.push(`<li class="page-item ${currentPage===total?'disabled':''}">
    <a class="page-link" href="#news" onclick="gotoPage(${currentPage+1})">›</a></li>`);

  container.innerHTML = `<ul class="pagination">${pages.join('')}</ul>`;
}

function gotoPage(p) {
  const total = Math.ceil(filteredArticles.length / NEWS_PER_PAGE);
  if (p < 1 || p > total) return;
  currentPage = p;
  renderNewsGrid();
  renderPagination();
  document.getElementById('news').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── SEARCH & FILTER BINDINGS ─────────────────────────────────
function bindSearchAndFilter() {
  // Search input
  const searchInput = document.getElementById('newsSearch');
  let searchDebounce;
  searchInput?.addEventListener('input', e => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      searchQuery = e.target.value;
      applyFiltersAndRender();
    }, 350);
  });

  // Category filter buttons
  document.querySelectorAll('.btn-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.btn-filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentCat = btn.dataset.cat;
      applyFiltersAndRender();
    });
  });
}

// ── STAT COUNTERS ────────────────────────────────────────────
function initStatCounters() {
  const counters = document.querySelectorAll('.stat-number');
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        animateCounter(entry.target);
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.5 });

  counters.forEach(el => observer.observe(el));
}

function animateCounter(el) {
  const target   = +el.dataset.target;
  const isPrefix = el.classList.contains('stat-prefix');  // $
  const isPercent = el.classList.contains('stat-percent'); // %
  const duration = 1800;
  const start    = performance.now();

  function step(now) {
    const progress = Math.min((now - start) / duration, 1);
    const ease     = 1 - Math.pow(1 - progress, 3);
    const val      = Math.floor(ease * target);
    const suffix   = isPercent ? '%' : (isPrefix ? 'M+' : (target >= 1000 ? '+' : '+'));
    el.textContent = (isPrefix ? '$' : '') + val.toLocaleString() + suffix;
    if (progress < 1) requestAnimationFrame(step);
  }

  requestAnimationFrame(step);
}

// ── CONTACT FORM ─────────────────────────────────────────────
function initContactForm() {}

function submitContact() {
  const name    = document.getElementById('cfName')?.value.trim();
  const email   = document.getElementById('cfEmail')?.value.trim();
  const subject = document.getElementById('cfSubject')?.value.trim();
  const message = document.getElementById('cfMessage')?.value.trim();

  if (!name || !email || !message) {
    alert('Please fill in your name, email, and message.');
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    alert('Please enter a valid email address.');
    return;
  }

  document.getElementById('contactForm').classList.add('d-none');
  document.getElementById('contactSuccess').classList.remove('d-none');
}

// ── HELPERS ──────────────────────────────────────────────────
function truncate(str, max) {
  if (!str) return '';
  return str.length > max ? str.slice(0, max).trimEnd() + '…' : str;
}

function escHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTime(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const now = new Date();
    const diffMs = now - d;
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1)   return 'Just now';
    if (diffMins < 60)  return `${diffMins}m ago`;
    const diffHrs = Math.floor(diffMins / 60);
    if (diffHrs < 24)   return `${diffHrs}h ago`;
    const diffDays = Math.floor(diffHrs / 24);
    if (diffDays < 7)   return `${diffDays}d ago`;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch { return ''; }
}

function setLastUpdate(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return;
  const now = new Date();
  el.textContent = `Updated: ${now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;
}

function showNewsSpinner(show) {
  const grid    = document.getElementById('newsGrid');
  const spinner = document.getElementById('newsSpinner');

  if (show) {
    if (!spinner) {
      const div = document.createElement('div');
      div.id = 'newsSpinner';
      div.className = 'col-12 text-center py-5';
      div.innerHTML = '<div class="spinner-border text-gold" role="status"></div><p class="mt-3 text-muted">Fetching live market intelligence…</p>';
      grid.innerHTML = '';
      grid.appendChild(div);
    }
  } else {
    spinner?.remove();
  }
}

function showNewsError() {
  const grid = document.getElementById('newsGrid');
  grid.innerHTML = `
    <div class="col-12">
      <div class="news-unavailable">
        <i class="fas fa-satellite-dish"></i>
        <h5 class="text-light">News Currently Unavailable</h5>
        <p>We're having trouble reaching the news feed. Please try again shortly.</p>
        <button class="btn btn-outline-gold mt-2" onclick="refreshAllNews()">
          <i class="fas fa-sync-alt me-2"></i>Try Again
        </button>
      </div>
    </div>`;
}

// Expose to HTML onclick
window.gotoPage = gotoPage;
window.refreshAllNews = refreshAllNews;
window.submitContact = submitContact;
