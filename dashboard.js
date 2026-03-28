// ── Config ────────────────────────────────────────────────────────────────────
const COMPANIES = [
  {
    id: 'vitec',
    name: 'Vitec Software',
    ticker: 'VITS-B.ST',
    displayTicker: 'VITS B · NASDAQ OMX',
    currency: 'SEK',
    rss: [
      'https://news.cision.com/vitec-software-group/rss',
      'https://news.google.com/rss/search?q=Vitec+Software+Group&hl=sv&gl=SE&ceid=SE:sv',
    ],
  },
  {
    id: 'softwarecircle',
    name: 'Software Circle',
    ticker: 'SFT.L',
    displayTicker: 'SFT · LSE AIM',
    currency: 'GBp',
    rss: [
      'https://www.softwarecircle.com/feed/',
      'https://news.google.com/rss/search?q=Software+Circle+PLC+SFT&hl=en&gl=GB&ceid=GB:en',
    ],
  },
  {
    id: 'constellation',
    name: 'Constellation Software',
    ticker: 'CSU.TO',
    displayTicker: 'CSU · TSX',
    currency: 'CAD',
    rss: [
      'https://news.google.com/rss/search?q=Constellation+Software+CSU&hl=en&gl=CA&ceid=CA:en',
    ],
  },
  {
    id: 'chapters',
    name: 'Chapters Group',
    ticker: 'CHG.DE',
    displayTicker: 'CHG · XETRA',
    currency: 'EUR',
    rss: [
      'https://www.chaptersgroup.com/feed/',
      'https://news.google.com/rss/search?q=Chapters+Group+CHG&hl=en&gl=DE&ceid=DE:de',
    ],
  },
];

// ── Yahoo Finance proxy ────────────────────────────────────────────────────────
const YF_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const YF_QUOTE = 'https://query1.finance.yahoo.com/v7/finance/quote?symbols=';

async function fetchQuote(ticker) {
  const url = `${YF_QUOTE}${ticker}&fields=regularMarketPrice,regularMarketChange,regularMarketChangePercent,regularMarketPreviousClose,trailingPE,marketCap,currency`;
  const res = await fetch(url);
  const data = await res.json();
  return data?.quoteResponse?.result?.[0] ?? null;
}

async function fetchHistory(ticker, period) {
  const ranges = { '3m': '3mo', '1y': '1y' };
  const url = `${YF_BASE}${ticker}?range=${ranges[period]}&interval=1d`;
  const res = await fetch(url);
  const data = await res.json();
  const quotes = data?.chart?.result?.[0]?.indicators?.quote?.[0];
  const timestamps = data?.chart?.result?.[0]?.timestamp ?? [];
  if (!quotes) return [];
  return timestamps.map((t, i) => ({ t: t * 1000, c: quotes.close?.[i] })).filter(d => d.c != null);
}

// EV/EBITDA via Yahoo Finance summary (best-effort)
async function fetchEVEBITDA(ticker) {
  try {
    const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${ticker}?modules=defaultKeyStatistics`;
    const res = await fetch(url);
    const data = await res.json();
    const stats = data?.quoteSummary?.result?.[0]?.defaultKeyStatistics;
    const ev = stats?.enterpriseValue?.raw;
    const ebitda = stats?.enterpriseToEbitda?.raw;
    if (ebitda && ebitda > 0) return ebitda.toFixed(1) + 'x';
    return '—';
  } catch { return '—'; }
}

// ── RSS via allorigins proxy ──────────────────────────────────────────────────
async function fetchRSS(url) {
  try {
    const proxy = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
    const res = await fetch(proxy);
    const { contents } = await res.json();
    const parser = new DOMParser();
    const doc = parser.parseFromString(contents, 'text/xml');
    const items = [...doc.querySelectorAll('item')].slice(0, 8);
    return items.map(item => ({
      title: item.querySelector('title')?.textContent?.trim() ?? '',
      link: item.querySelector('link')?.textContent?.trim() ?? '#',
      date: item.querySelector('pubDate')?.textContent?.trim() ?? '',
      source: new URL(url).hostname.replace('www.', ''),
    }));
  } catch { return []; }
}

// ── Sparkline canvas ──────────────────────────────────────────────────────────
function drawSparkline(canvas, data, positiveColor) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width = canvas.offsetWidth * devicePixelRatio;
  const H = canvas.height = canvas.offsetHeight * devicePixelRatio;
  ctx.clearRect(0, 0, W, H);
  if (!data.length) return;
  const vals = data.map(d => d.c);
  const min = Math.min(...vals), max = Math.max(...vals);
  const range = max - min || 1;
  const pts = vals.map((v, i) => ({ x: (i / (vals.length - 1)) * W, y: H - ((v - min) / range) * H * 0.85 - H * 0.075 }));
  const isPos = vals[vals.length - 1] >= vals[0];
  const color = isPos ? '#44cc88' : '#ff4444';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  pts.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5 * devicePixelRatio;
  ctx.stroke();
}

// ── Formatters ────────────────────────────────────────────────────────────────
function fmtPrice(v, currency) {
  if (v == null) return '—';
  if (currency === 'GBp') return (v / 100).toFixed(2) + ' GBP';
  return v.toLocaleString('sv-SE', { maximumFractionDigits: 2 });
}
function fmtPct(v) {
  if (v == null) return '';
  const sign = v >= 0 ? '+' : '';
  return `${sign}${v.toFixed(2)}%`;
}
function fmtDate(str) {
  if (!str) return '';
  const d = new Date(str);
  return isNaN(d) ? str : d.toLocaleDateString('sv-SE', { month: 'short', day: 'numeric' });
}
function fmtMktCap(v, currency) {
  if (!v) return '—';
  if (v >= 1e12) return (v / 1e12).toFixed(1) + 'T';
  if (v >= 1e9) return (v / 1e9).toFixed(1) + 'B';
  if (v >= 1e6) return (v / 1e6).toFixed(0) + 'M';
  return v.toString();
}

// ── Render company card ────────────────────────────────────────────────────────
function renderCard(company) {
  const card = document.createElement('div');
  card.className = 'company-card';
  card.id = `card-${company.id}`;
  card.innerHTML = `
    <div class="company-ticker">${company.displayTicker}</div>
    <div class="company-name">${company.name}</div>
    <div class="company-price skeleton" style="height:32px;width:120px;"></div>
    <div style="height:14px;"></div>
    <div class="period-btns">
      <button class="period-btn active" data-period="3m" data-id="${company.id}">3M</button>
      <button class="period-btn" data-period="1y" data-id="${company.id}">1Y</button>
    </div>
    <div class="sparkline-wrap"><canvas id="spark-${company.id}"></canvas></div>
    <div class="company-meta" id="meta-${company.id}">
      <div class="meta-item"><label>EV / EBITDA</label><div class="val loading" id="ev-${company.id}">...</div></div>
      <div class="meta-item"><label>Mkt Cap</label><div class="val loading" id="mc-${company.id}">...</div></div>
    </div>
  `;
  return card;
}

function updateCardPrice(company, quote) {
  const card = document.getElementById(`card-${company.id}`);
  if (!card) return;
  const price = quote?.regularMarketPrice;
  const chg = quote?.regularMarketChangePercent;
  const priceEl = card.querySelector('.company-price');
  if (priceEl) {
    priceEl.className = 'company-price';
    priceEl.textContent = fmtPrice(price, company.currency);
  }
  const currEl = card.querySelector('.company-currency');
  if (!currEl) {
    const el = document.createElement('div');
    el.className = 'company-currency';
    el.textContent = company.currency === 'GBp' ? 'GBP' : company.currency;
    priceEl?.after(el);
  }
  const changeEl = card.querySelector('.company-change');
  if (!changeEl && chg != null) {
    const el = document.createElement('div');
    const cls = chg > 0 ? 'change-pos' : chg < 0 ? 'change-neg' : 'change-neu';
    el.className = `company-change ${cls}`;
    el.textContent = fmtPct(chg);
    card.querySelector('.company-currency')?.after(el);
  } else if (changeEl && chg != null) {
    const cls = chg > 0 ? 'change-pos' : chg < 0 ? 'change-neg' : 'change-neu';
    changeEl.className = `company-change ${cls}`;
    changeEl.textContent = fmtPct(chg);
  }
  const mc = quote?.marketCap;
  const mcEl = document.getElementById(`mc-${company.id}`);
  if (mcEl) { mcEl.textContent = fmtMktCap(mc); mcEl.classList.remove('loading'); }
}

// ── Render news column ────────────────────────────────────────────────────────
function renderNewsCol(company, items) {
  const col = document.createElement('div');
  col.className = 'news-col';
  col.innerHTML = `<div class="news-col-header">${company.name}</div>` +
    (items.length === 0
      ? `<div class="skeleton" style="height:12px;margin-bottom:10px;"></div>
         <div class="skeleton" style="height:12px;width:80%;margin-bottom:10px;"></div>
         <div class="skeleton" style="height:12px;width:60%;"></div>`
      : items.map(n => `
        <div class="news-item">
          <div class="news-date">${fmtDate(n.date)}</div>
          <a class="news-title" href="${n.link}" target="_blank" rel="noopener">${n.title}</a>
          <div class="news-source">${n.source}</div>
        </div>`).join(''));
  return col;
}

// ── Period toggle handler ─────────────────────────────────────────────────────
document.addEventListener('click', async e => {
  const btn = e.target.closest('.period-btn');
  if (!btn) return;
  const id = btn.dataset.id;
  const period = btn.dataset.period;
  const card = document.getElementById(`card-${id}`);
  card.querySelectorAll('.period-btn').forEach(b => b.classList.toggle('active', b.dataset.period === period));
  const company = COMPANIES.find(c => c.id === id);
  const hist = await fetchHistory(company.ticker, period);
  const canvas = document.getElementById(`spark-${id}`);
  if (canvas) drawSparkline(canvas, hist);
});

// ── Main init ─────────────────────────────────────────────────────────────────
async function init() {
  const grid = document.getElementById('companies-grid');
  const newsGrid = document.getElementById('news-grid');

  // Render skeleton cards
  COMPANIES.forEach(c => grid.appendChild(renderCard(c)));

  // Fetch quotes, history, EV/EBITDA, news in parallel
  await Promise.all(COMPANIES.map(async (company) => {
    // Quote
    const quote = await fetchQuote(company.ticker);
    updateCardPrice(company, quote);

    // EV/EBITDA
    const ev = await fetchEVEBITDA(company.ticker);
    const evEl = document.getElementById(`ev-${company.id}`);
    if (evEl) { evEl.textContent = ev; evEl.classList.remove('loading'); }

    // Sparkline (3m default)
    const hist = await fetchHistory(company.ticker, '3m');
    const canvas = document.getElementById(`spark-${company.id}`);
    if (canvas) {
      setTimeout(() => drawSparkline(canvas, hist), 50);
    }

    // News (use first RSS that returns results)
    let newsItems = [];
    for (const rssUrl of company.rss) {
      const items = await fetchRSS(rssUrl);
      newsItems = [...newsItems, ...items];
      if (newsItems.length >= 6) break;
    }
    // Dedupe by title
    const seen = new Set();
    newsItems = newsItems.filter(n => { if (seen.has(n.title)) return false; seen.add(n.title); return true; }).slice(0, 8);
    newsGrid.appendChild(renderNewsCol(company, newsItems));
  }));

  // Update timestamp
  document.getElementById('updated-at').textContent =
    'Uppdaterad ' + new Date().toLocaleString('sv-SE', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });

  const total = document.querySelectorAll('.news-item').length;
  document.getElementById('news-count').textContent = `${total} artiklar`;

  // Auto-refresh every 5 min
  setTimeout(init, 5 * 60 * 1000);
}

init();
