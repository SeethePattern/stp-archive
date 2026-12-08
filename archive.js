// ======== Data fallbacks (edit these) =========

const VIDEOS_FALLBACK = []; // No bundled archive data if the CSV cannot be loaded.
let VIDEOS = [];                 // archive list (what you filter/sort)
let ALL_BY_ID = new Map();       // archive lookup by id
let SPONSORS = [];


const SPONSORS_FALLBACK = [
  // { brand:"Manta Sleep", logo:"/img/manta.png", link:"/manta", expires:"2025-12-31", disclosure:"Paid promotion" },
];

// Support & Contact links
const SUPPORT_LINKS = {
  patreon: "https://patreon.com/SeeThePattern",
  kofi: "https://ko-fi.com/seethepattern",
  merch: "https://see-the-pattern.myspreadshop.co.uk/"
};
const CONTACT = {
  email: "contact@seethepattern.org"
};
// ===================================




async function loadJSON(url){
  const res = await fetch(url, { cache: 'no-store' });
  if(!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}


// --- CSV helper ---
async function loadText(url){
  const res = await fetch(url, { cache: 'no-store' });
  if(!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

function parseCSV(text){
  // Strip UTF-8 BOM if present
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);

  const rows=[]; let i=0, cur='', inQ=false, row=[];
  function pushCell(){ row.push(cur); cur=''; }
  function pushRow(){ rows.push(row); row=[]; }

  while(i<text.length){
    const c=text[i++];
    if(inQ){
      if(c === '"'){
        if(text[i] === '"'){ cur += '"'; i++; } else { inQ = false; }
      } else { cur += c; }
    }else{
      if(c === '"'){ inQ = true; }
      else if(c === ','){ pushCell(); }
      else if(c === '\n'){ pushCell(); pushRow(); }
      else if(c === '\r'){ /* ignore */ }
      else { cur += c; }
    }
  }
  if(cur !== '' || row.length){ pushCell(); pushRow(); }

  const header = (rows.shift()||[]).map(h=>String(h||'').trim());
  return rows
    .filter(r => r.some(x => String(x).trim().length))
    .map(r => {
      const o={}; header.forEach((h,idx)=>{ o[h] = (r[idx]??'').trim(); });
      return o;
    });
}

function normalizeRefUrl(raw){
  if(!raw) return '';
  const s = String(raw).trim();

  // DOI patterns
  const doiBare = /^10\.\d{4,9}\/\S+$/i;          // 10.xxxx/...
  const doiPref = /^doi:\s*(.+)$/i;               // doi: 10.xxxx/...
  // arXiv patterns
  const arxivBare = /^\d{4}\.\d{4,5}(v\d+)?$/i;   // 2023.01234 or 2023.01234v2
  const arxivPref = /^arxiv:\s*(.+)$/i;           // arXiv: 2023.01234

  if(doiBare.test(s)) return `https://doi.org/${s}`;
  const mD = s.match(doiPref);
  if(mD) return `https://doi.org/${mD[1].trim()}`;

  if(arxivBare.test(s)) return `https://arxiv.org/abs/${s}`;
  const mA = s.match(arxivPref);
  if(mA) return `https://arxiv.org/abs/${mA[1].trim()}`;

  // Accept only http(s) URLs
  try{
    const u = new URL(s);
    if(u.protocol === 'http:' || u.protocol === 'https:') return u.href;
  }catch{ /* not a URL */ }

  return '';
}

function splitRefs(cell){
  return (cell || '')
    .split(/\s*;\s*/).filter(Boolean)
    .map(s => {
      const p = s.split('|').map(x=>x.trim());
      if (p.length === 1) {
        // text-only reference: no link
        return { t: p[0] };
      }
      const [t, rawU, n] = p;
      const url = normalizeRefUrl(rawU);
      const out = { t: t || rawU };
      if (url) out.u = url;   // only set u when valid
      if (n) out.n = n;
      return out;
    });
}

// returns the first non-empty field from a list of possible header names
function getField(row, ...alts){
  for (const k of alts){
    if (k in row && row[k] && String(row[k]).trim() !== '') return row[k];
  }
  return '';
}

function ytIdFromUrl(u){
  if(!u) return '';
  try{
    const url=new URL(u);
    if(url.hostname.includes('youtu.be')) return url.pathname.slice(1);
    return url.searchParams.get('v') || '';
  }catch{ return ''; }
}

function videoSource(url){
  if(!url) return 'other';

  try {
    const host = new URL(url).hostname.toLowerCase();

    if (
      host === 'youtu.be' ||
      host === 'youtube.com' ||
      host.endsWith('.youtube.com')
    ) {
      return 'youtube';
    }

    if (
      host === 'patreon.com' ||
      host.endsWith('.patreon.com')
    ) {
      return 'patreon';
    }

    return 'other';
  } catch {
    return 'other';
  }
}

function watchLabel(url){
  switch(videoSource(url)){
    case 'youtube':
      return 'Watch on YouTube';

    case 'patreon':
      return 'Watch on Patreon';

    default:
      return 'Watch video';
  }
}

function upgradeYouTubeThumb(imgEl, videoUrl){
  const id = ytIdFromUrl(videoUrl);
  if(!id || !imgEl) return;
  const test = new Image();
  test.onload = () => { imgEl.src = `https://img.youtube.com/vi/${id}/maxresdefault.jpg`; };
  // if it 404s, we keep the hqdefault already on the page
  test.src = `https://img.youtube.com/vi/${id}/maxresdefault.jpg`;
}

function mapVideoRow(row){
  const id = (row.id||'').trim().replace(/_/g,'-');  // remove .toLowerCase()

  const url = (row.url||'').trim();

    // Thumbnail priority:
    // 1. Explicit CSV thumbnail
    // 2. Automatic YouTube thumbnail
    // 3. Generic local fallback
    const yt = ytIdFromUrl(url);
    let thumb = (row.thumb || '').trim();

    if (!thumb && yt) {
      thumb = `https://img.youtube.com/vi/${yt}/hqdefault.jpg`;
    }

    if (!thumb) {
      thumb = 'img/default-thumbnail.jpg';
    }

  return {
    id,
    title: row.title || '',
    url,
    source: videoSource(url),
    date:  (row.date || '').trim(),
    topics: (row.topics || '').split(';').map(s=>s.trim()).filter(Boolean),
    thumb,
    notes: row.notes || '',
    refs: {
      papers:   splitRefs(getField(row, 'ref_papers','ref_paper','papers','paper','refpaper')),
      books:    splitRefs(getField(row, 'ref_books','ref_book','books','book','refbook')),
      talks:    splitRefs(getField(row, 'ref_talks','ref_talk','talks','talk','reftalk')),
      datasets: splitRefs(getField(row, 'ref_datasets','ref_dataset','datasets','dataset','refdataset')),
      other:    splitRefs(getField(row, 'ref_other','ref_misc','other','misc','refother','refmisc')),
    },
    // IMPORTANT: related is a top-level field, not inside refs
    related: (row.related || '').split(';').map(s=>s.trim()).filter(Boolean)
  };
}


async function loadData(){
  // ---- Load video archive ----
  try {
    const csvPath = window.ARCHIVE?.csv || 'data/videos_stp.csv';
    const csv = await loadText(csvPath);
    VIDEOS = parseCSV(csv).map(mapVideoRow);
    console.log('Loaded', csvPath, ':', VIDEOS.length, 'entries');
  } catch (e) {
    console.warn('Could not load video CSV:', e);
    console.warn('Using fallback VIDEOS');
    VIDEOS = VIDEOS_FALLBACK;
  }

  // ---- Build archive lookup ----
  ALL_BY_ID = new Map();
  for(const v of VIDEOS){
    if(v && v.id) ALL_BY_ID.set(String(v.id), v);
  }

  // ---- Sponsors ----
  try {
    const csv = await loadText('data/sponsors.csv');
    SPONSORS = parseCSV(csv);
    console.log('Loaded sponsors.csv:', SPONSORS.length, 'entries');
  } catch (e) {
    console.warn('Could not load sponsors.csv:', e);
    console.warn('Using fallback SPONSORS');
    SPONSORS = SPONSORS_FALLBACK;
  }

  renderSponsors('#sponsorbar-top');
}



// Utilities
const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));

const chipsEl = $('#chips');
const topicsToggle = $('#topicsToggle');
const gridEl = $('#grid');
const emptyEl = $('#empty');
const qEl = $('#q');
const sortEl = $('#sort');
const countEl = $('#count');
const archiveEl = $('#archive');
const detailEl = $('#detail');
const compactBtn = document.getElementById('compactBtn');
let compactMode = true;  // start compact by default

function uniq(arr){ return [...new Set(arr)] }
function getAllTopics(){ return uniq(VIDEOS.flatMap(v => v.topics||[])).sort((a,b)=>a.localeCompare(b)) }
function todayStr(){ return new Date().toISOString().slice(0,10) }
function activeSponsors(){
  const now = todayStr();
  return (SPONSORS||[]).filter(s => !s.expires || s.expires >= now);
}
function renderSponsors(targetId){
  const el = $(targetId);

  if(!el) return;

  const live = activeSponsors();
  el.innerHTML = '';
  if(!live.length) return;
  const label = document.createElement('span');
  label.className = 'meta';
  label.textContent = 'Supported by';
  el.appendChild(label);
  for(const s of live){
    const a = document.createElement('a'); a.href = s.link; a.target = '_blank'; a.rel = 'noopener'; a.title = (s.disclosure? s.disclosure+': ':'') + s.brand; a.dataset.track = 'sponsor_clicked'; a.dataset.sponsor = s.brand; a.dataset.location = targetId.replace('#sponsorbar-', '');
    const img = document.createElement('img'); img.alt = s.brand; img.src = s.logo; a.appendChild(img);
    el.appendChild(a);
  }
}

let state = {
  q: new URLSearchParams(location.search).get('q') || '',
  topics: new Set(),
  sort: 'newest',
  source: 'all'
};

function buildChips(){
  chipsEl.innerHTML = '';
  const all = getAllTopics();
  for(const t of all){
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = t;
    b.onclick = () => { state.topics.has(t) ? state.topics.delete(t) : state.topics.add(t); renderArchive(); };
    chipsEl.appendChild(b);
  }
}

function applyFilters(){
  let out = [...VIDEOS];
  if(state.q){
    const q = state.q.toLowerCase();
    out = out.filter(v => (v.title+" "+(v.notes||'')).toLowerCase().includes(q));
  }
  
  if(state.source !== 'all'){
      out = out.filter(v => v.source === state.source);
    }
  
  if(state.topics.size){
    out = out.filter(v => v.topics && v.topics.some(t => state.topics.has(t)));
  }
  switch(state.sort){
    case 'newest': out.sort((a,b)=> (b.date||'').localeCompare(a.date||'')); break;
    case 'oldest': out.sort((a,b)=> (a.date||'').localeCompare(b.date||'')); break;
    case 'az': out.sort((a,b)=> (a.title||'').localeCompare(b.title||'')); break;
    case 'za': out.sort((a,b)=> (b.title||'').localeCompare(a.title||'')); break;
  }
  return out;
}

const ARCHIVE_TITLE =
  'See the Pattern Video Archive | Cosmology & Physics';

const ARCHIVE_DESCRIPTION =
  'Explore cosmology, plasma physics and electrodynamics through the See the Pattern video archive, Cosmology Framework and independent scientific consultancy.';

const ARCHIVE_CANONICAL =
  'https://www.seethepattern.org/stp.html';


function compactDescription(text, max = 180) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();

  if (clean.length <= max) return clean;

  return clean
    .slice(0, max)
    .replace(/\s+\S*$/, '') + '…';
}


function setPageMeta(title, description, canonical) {
  document.title = title;

  const meta = document.querySelector('meta[name="description"]');
  if (meta) {
    meta.setAttribute('content', description);
  }

  let link = document.querySelector('link[rel="canonical"]');

  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }

  link.href = canonical;
}


	function renderArchive(){
      qEl.value = state.q;
      sortEl.value = state.sort;
      
        setPageMeta(
          ARCHIVE_TITLE,
          ARCHIVE_DESCRIPTION,
          ARCHIVE_CANONICAL
        );
      
    $$('[data-source-filter]').forEach(link => {
      link.classList.toggle(
        'active',
        link.dataset.sourceFilter === state.source
      );

      link.setAttribute(
        'aria-current',
        link.dataset.sourceFilter === state.source ? 'page' : 'false'
      );
    });      
      



      gridEl.setAttribute('aria-busy', 'false');
      chipsEl.removeAttribute('aria-hidden');
      chipsEl.classList.remove('loading-chips');

      $$('.chip').forEach(ch =>
        ch.classList.toggle('active', state.topics.has(ch.textContent))
      );
	  $$('.chip').forEach(ch => ch.classList.toggle('active', state.topics.has(ch.textContent)));

        if(topicsToggle){
          const selectedCount = state.topics.size;

          topicsToggle.textContent = selectedCount
            ? `Topics (${selectedCount})`
            : 'Topics';
        }

	  const rows = applyFilters();
	  gridEl.innerHTML = '';
	  for(const v of rows){
		const selfDetail = `${window.ARCHIVE.self}?v=${encodeURIComponent(v.id)}`;

		const card = document.createElement('article');
		card.className = 'card';
		card.innerHTML = `
		  <a class="thumb" href="${selfDetail}">
			<img
			  alt="${v.title}"
			  src="${v.thumb}"
			  loading="lazy"
			  decoding="async"
			  width="640"
			  height="360"
              onerror="this.onerror=null;this.src='img/default-thumbnail.jpg';"
			>
			<span class="badge">${v.date ? new Date(v.date).toLocaleDateString('en-GB') : ''}</span>
		  </a>
		  <div class="body">
			<div class="titleLine"><a href="${selfDetail}">${v.title}</a></div>
			<div class="meta card-desc" data-nosnippet>${v.notes || ''}</div>
			<div class="topics">${(v.topics||[]).map(t=>`<span class="topic">${t}</span>`).join('')}</div>
			<div class="actions">
			  <a class="btn" href="${selfDetail}">Sources</a>
                <a
                  class="btn"
                  href="${v.url}"
                  target="_blank"
                  rel="noopener"
                  data-track="video_clicked"
                  data-platform="${v.source}"
                  data-video-id="${v.id}"
                  data-location="archive-card"
                >${watchLabel(v.url)}</a>
			</div>
		  </div>`;
		gridEl.appendChild(card);
	  }

	  countEl.textContent = `${rows.length} video${rows.length===1?'':'s'} shown`;
	  emptyEl.style.display = rows.length ? 'none' : 'block';

	  const params = new URLSearchParams();
	  if(state.q) params.set('q', state.q);
	  if(state.sort !== 'newest') params.set('sort', state.sort);
      if(state.source !== 'all'){
          params.set('source', state.source);
        }
	  if(state.topics.size) params.set('topics', [...state.topics].join(','));
	  history.replaceState(null, '', location.pathname + (params.toString() ? `?${params}` : '') + (location.hash === '#archive' ? '#archive' : ''));

	  renderSponsors('#sponsorbar-archive');
	}


qEl.addEventListener('input', e => { state.q = e.target.value; renderArchive(); });
sortEl.addEventListener('change', e => { state.sort = e.target.value; renderArchive(); });

if(topicsToggle){
  topicsToggle.addEventListener('click', () => {
    const isOpen = chipsEl.classList.toggle('topics-open');

    topicsToggle.setAttribute(
      'aria-expanded',
      String(isOpen)
    );
  });
}

if (compactBtn){
  const applyCompact = () => {
    document.documentElement.style.setProperty('--desc-lines', compactMode ? '4' : '8');
    compactBtn.textContent = compactMode ? 'Compact cards' : 'Roomy cards';
  };
  compactBtn.addEventListener('click', () => { compactMode = !compactMode; applyCompact(); });
  applyCompact();
}


// ======= Detail (per‑video references) =======
function getVideoById(id){ return ALL_BY_ID.get(String(id)) || null; }


function jaccard(a, b){
  const A = new Set(a||[]), B = new Set(b||[]);
  if(!A.size && !B.size) return 0;
  let inter = 0; for(const x of A) if(B.has(x)) inter++;
  return inter / (A.size + B.size - inter || 1);
}

function getRelatedVideos(v, max=4){
  // 1) Manual list first
  const manual = (v.related||[])
    .map(id => getVideoById(id))

    .filter(Boolean);
  if(manual.length) return manual.slice(0, max);

  // 2) Fallback: by topic overlap + mild date boost
  const score = (cand) => {
    if(cand.id === v.id) return -1;
    const sTopics = jaccard(v.topics, cand.topics); // 0..1
    const d = Math.abs(new Date(cand.date||'2000-01-01') - new Date(v.date||'2000-01-01')) / (1000*60*60*24);
    const recencyBoost = Math.max(0, 1 - Math.min(d, 365)/365); // within 1 year boosts a bit
    return sTopics*0.85 + recencyBoost*0.15;
  };
  return [...VIDEOS]
    .sort((a,b)=> score(b) - score(a))
    .filter(x => x.id !== v.id)
    .slice(0, max);
}

function renderRelated(v){
  const host = $('#related');
  host.innerHTML = '';
  const related = (v.related || []).map(getVideoById).filter(Boolean);
  if(!related.length) return;
  const section = document.createElement('section');
  const h = document.createElement('h3'); h.textContent = 'Related videos';
  section.appendChild(h);

  const grid = document.createElement('div');
  grid.className = 'related-grid';
  for(const r of related){
    const card = document.createElement('a');
    card.className = 'related-card';
    card.href = `${window.ARCHIVE.self}?v=${encodeURIComponent(r.id)}`;
    card.dataset.track = 'related_video_clicked';
    card.dataset.fromVideoId = v.id;
    card.dataset.toVideoId = r.id;
card.innerHTML = `
  <div class="thumb">
    <img
      src="${r.thumb}"
      alt="${r.title}"
      loading="lazy"
      decoding="async"
      width="640"
      height="360"
    >
  </div>
  <div class="body">
    <div class="titleLine">${r.title}</div>
    <div class="meta">${r.date || ''}</div>
  </div>`;
    grid.appendChild(card);
  }
  section.appendChild(grid);
  host.appendChild(section);
}

function renderRefs(v){
  const host = $('#refs');
  host.innerHTML = '';
  const groups = [
    ['papers','Papers'],
    ['books','Books'],
    ['talks','Talks & Lectures'],
    ['datasets','Datasets'],
    ['other','Other']
  ];
  const refs = v.refs || {};
  let any = false;

  for(const [key,label] of groups){
    const items = refs[key] || [];
    if(items.length){
      any = true;

      const sec = document.createElement('section');
      sec.className = 'refgroup';

      const h = document.createElement('h3');
      h.textContent = label;
      sec.appendChild(h);

      const ul = document.createElement('ul');

      // --- this is the corrected inner section ---
      for(const it of items){
        const li = document.createElement('li');

        if(it.u){  // valid link present
          const a = document.createElement('a');
          a.href = it.u;
          a.target = '_blank';
          a.rel = 'noopener';
          a.textContent = it.t || it.u;
            a.dataset.track = 'reference_clicked';
            a.dataset.videoId = v.id;
            a.dataset.referenceType = key;

            try {
              a.dataset.referenceDomain = new URL(it.u).hostname.replace(/^www\./, '');
            } catch {
              a.dataset.referenceDomain = '';
            }
          li.appendChild(a);
        } else {  // just plain text
          const span = document.createElement('span');
          span.textContent = it.t || '';
          li.appendChild(span);
        }

        if(it.n){  // optional note
          const note = document.createElement('span');
          note.className = 'meta';
          note.style.marginLeft = '8px';
          note.textContent = `– ${it.n}`;
          li.appendChild(note);
        }

        ul.appendChild(li);
      }
      // --- end of fix ---

      sec.appendChild(ul);
      host.appendChild(sec);
    }
  }

  if(!any){
    const p = document.createElement('p');
    p.className = 'meta';
    p.textContent = 'No references added yet.';
    host.appendChild(p);
  }
}

function showDetail(id){
  const v = getVideoById(id);

  if(!v){
    history.pushState(null,'',location.pathname);
    route();
    return;
  }

    setPageMeta(
      `${v.title} | See the Pattern`,
      compactDescription(v.notes),
      `${ARCHIVE_CANONICAL}?v=${encodeURIComponent(v.id)}`
    );
  trackEvent('references_opened', {
    videoId: v.id,
    platform: v.source
  });
  
  $('#dTitle').textContent = v.title || id;
  $('#dDate').textContent = v.date ? new Date(v.date).toLocaleDateString('en-GB') : '';
  $('#dTopics').textContent = (v.topics||[]).join(' · ');
    const detailThumb = $('#dThumb');

    detailThumb.onerror = function(){
      this.onerror = null;
      this.src = 'img/default-thumbnail.jpg';
    };

    detailThumb.src = v.thumb || 'img/default-thumbnail.jpg';
    upgradeYouTubeThumb(detailThumb, v.url);

    detailThumb.alt = v.title || '';
  $('#dThumb').alt = v.title || '';
  $('#dBadge').textContent = v.date ? new Date(v.date).toLocaleDateString('en-GB') : '';
  $('#dWatch').href = v.url || '#';
  $('#dWatch').textContent = watchLabel(v.url);
  $('#dWatch').dataset.track = 'video_clicked';
    $('#dWatch').dataset.platform = v.source;
    $('#dWatch').dataset.videoId = v.id;
    $('#dWatch').dataset.location = 'reference-page';
  $('#dNotes').textContent = v.notes || '';
  renderRefs(v);
  renderRelated(v);
  renderSponsors('#sponsorbar-detail');

  showSection('#detail');
}

// ======= Navigation & routing =======
const SITE_SECTIONS = ['archive', 'detail', 'consultancy', 'support', 'contact'];
const STATIC_SECTIONS = ['consultancy', 'support', 'contact'];
let activeSection = 'archive';
let dataReady = false;

function showSection(id, locationLabel = 'direct-or-history'){
  const previousSection = activeSection;
  activeSection = id.slice(1);
  SITE_SECTIONS.forEach(section => {
    $('#' + section).style.display = section === activeSection ? 'block' : 'none';
  });

  window.StPSite.setActive(activeSection);
  if (activeSection === 'support') initPaypalDonation();
  if (activeSection !== previousSection && STATIC_SECTIONS.includes(activeSection)) {
    trackEvent(activeSection + '_opened', { location: locationLabel });
  }
}

// Load the third-party SDK only when Support StP is opened, once per page.
let paypalDonationStarted = false;
function initPaypalDonation(){
  if (paypalDonationStarted || !document.getElementById('donate-button')) return;
  paypalDonationStarted = true;
  const render = () => {
    try {
      const result = window.PayPal.Donation.Button({
        env: 'production',
        hosted_button_id: 'L7QR7JUQBS6C6',
        image: {
          src: 'https://www.paypalobjects.com/en_GB/i/btn/btn_donate_LG.gif',
          alt: 'Donate with PayPal button',
          title: 'PayPal - The safer, easier way to pay online!'
        }
      }).render('#donate-button');
      Promise.resolve(result).catch(error => console.warn('PayPal button unavailable:', error));
    } catch (error) {
      // The direct hosted donation link remains usable if the SDK fails.
      console.warn('PayPal button unavailable:', error);
    }
  };
  if (window.PayPal && window.PayPal.Donation) { render(); return; }
  const script = document.createElement('script');
  script.src = 'https://www.paypalobjects.com/donate/sdk/donate-sdk.js';
  script.charset = 'UTF-8';
  script.async = true;
  script.onload = render;
  script.onerror = () => console.warn('PayPal SDK unavailable; use the direct donation link.');
  document.head.appendChild(script);
}

function wireStaticLinks(){
  const patreon = $('#lPatreon');
  const kofi = $('#lKofi');
  const merch = $('#lMerch');

  patreon.href = SUPPORT_LINKS.patreon;
  kofi.href = SUPPORT_LINKS.kofi;
  merch.href = SUPPORT_LINKS.merch;

  patreon.dataset.track = 'support_method_clicked';
  patreon.dataset.method = 'patreon';

  kofi.dataset.track = 'support_method_clicked';
  kofi.dataset.method = 'kofi';

  merch.dataset.track = 'support_method_clicked';
  merch.dataset.method = 'merch';

  const e = CONTACT.email;

  if(e){
    const a = $('#bizEmail');
    a.href = 'mailto:' + e;
    a.textContent = e;
    a.dataset.track = 'contact_email_clicked';
  }
}

function goArchive(){
  history.pushState(null, '', location.pathname + '#archive');

  state = {
    q: '',
    topics: new Set(),
    sort: 'newest',
    source: 'all'
  };

  renderArchive();
  showSection('#archive');
}

function route(locationLabel = 'direct-or-history'){
  const p = new URLSearchParams(location.search);
  const hash = (location.hash || '').replace('#','');

  // Keep older links to the Stage 2/3 framework section working.
  if(hash === 'framework'){
    location.replace('framework.html');
    return;
  }

  // Site sections take precedence over archive query parameters.
  if(STATIC_SECTIONS.includes(hash)){
    history.replaceState(null, '', location.pathname + '#' + hash);
    if(hash === 'support' || hash === 'contact'){
      renderSponsors('#sponsorbar-' + hash);
      wireStaticLinks();
    }
    // Do not leave a video's title and canonical URL on a site section.
    setPageMeta(ARCHIVE_TITLE, ARCHIVE_DESCRIPTION, ARCHIVE_CANONICAL);
    showSection('#' + hash, locationLabel);
    return;
  }

  // Detail route (only if no overriding hash)
  const vid = p.get('v');
  if(vid){ showDetail(vid); return; }

  // Default: archive view (respect query params)
    const topics = (p.get('topics') || '').split(',').filter(Boolean);
    state.topics = new Set(topics);

    const sort = p.get('sort');
    state.sort = sort || 'newest';

    const source = p.get('source');
    state.source = ['youtube', 'patreon'].includes(source)
      ? source
      : 'all';

    state.q = p.get('q') || '';

    renderArchive();
    showSection('#archive');
}

// Browser Back/Forward also restores archive filters and selected sections.
window.addEventListener('popstate', () => { if(dataReady) route(); });

// ======= ID Validator & self-tests =======
function validateVideoIDs(list){
  const seen = new Set();
	const pattern = /^[0-9]{8}(-[A-Za-z0-9]+)*$/;

  for(const v of list){
    if(!v.id){ console.warn('❌ Missing id in', v.title); continue; }
    if(seen.has(v.id)) console.warn('⚠️ Duplicate id:', v.id);
    seen.add(v.id);
    if(!pattern.test(v.id)) console.warn('⚠️ Invalid id format:', v.id, 'Expected YYYYMMDD-suffix');
    if(v.id.length>48) console.warn('⚠️ ID very long:', v.id);
  }
  if(!list.length) console.warn('⚠️ No videos found');
  else console.log('✅ ID validation complete:', list.length, 'entries');
}


let sponsorPulseTimer = null;

function startSponsorBreathing() {
  // Accessibility: don't animate if user prefers reduced motion
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const bar = document.querySelector('#sponsorbar-top');
  if (!bar) return;

  // clear any old interval (in case we re-rendered)
  if (sponsorPulseTimer) clearInterval(sponsorPulseTimer);

  const pulse = () => {
    const imgs = Array.from(bar.querySelectorAll('img'));
    if (!imgs.length) return;
    const el = imgs[Math.floor(Math.random() * imgs.length)];
    // restart animation by toggling the class
    el.classList.remove('sponsor-breathe');
    // force reflow so the animation can replay
    void el.offsetWidth;
    el.classList.add('sponsor-breathe');
  };

  // fire occasionally; first after a short delay so page settles
  setTimeout(pulse, 1500);
  sponsorPulseTimer = setInterval(pulse, 15000);
}

// ======= Init =======
loadData()
  .then(()=>{
    validateVideoIDs(VIDEOS);
    buildChips();
    renderSponsors('#sponsorbar-top');   // existing
    startSponsorBreathing();             // ← add this
    dataReady = true;
    route();
  })
  .catch(e=>{
    console.error('Data load failed', e);
    if (!VIDEOS.length) VIDEOS = VIDEOS_FALLBACK;
    if (!SPONSORS.length) SPONSORS = SPONSORS_FALLBACK;
    validateVideoIDs(VIDEOS);
    buildChips();
    renderSponsors('#sponsorbar-top');
    startSponsorBreathing();             // ← add here too
    dataReady = true;
    route();
  });


// Client-side Archive navigation to avoid sandbox navigation blocks
$$('[data-source-filter]').forEach(link => {
  link.addEventListener('click', e => {
    e.preventDefault();

    const source = link.dataset.sourceFilter;

    history.pushState(null, '', location.pathname + '#archive');

    state.source = source;
    if(!dataReady){
      history.replaceState(null, '', location.pathname + (source === 'all' ? '' : '?source=' + source) + '#archive');
      return;
    }
    renderArchive();
    showSection('#archive');
  });
});
const backArchive = document.getElementById('backArchive');
if(backArchive){ backArchive.addEventListener('click', (e)=>{ e.preventDefault(); goArchive(); }); }


// The shared header dispatches navigation to the archive's existing router.
window.StPSite.bindNavigation(section => {
  if(section === activeSection && dataReady) return;

  history.pushState(null, '', location.pathname + '#' + section);
  if(section === 'archive' && dataReady){
    renderArchive();
    showSection('#archive');
  } else if(STATIC_SECTIONS.includes(section) || dataReady){
    route('top-navigation');
  } else {
    showSection('#archive');
  }
});

// Tiny export helper (exports current in-memory VIDEOS)
// Guard against pages where #export does not exist
const exportBtn = $('#export');
if (exportBtn) {
  exportBtn.addEventListener('click', e =>{
    e.preventDefault();
    if (!dataReady) return;
    const blob = new Blob([JSON.stringify(VIDEOS, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), {href:url, download:'videos.json'});
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),500);
  });
}

function trackEvent(eventName, properties = {}) {
  // Keep local development, GitHub previews and other origins out of live statistics.
  if (!['https://seethepattern.org', 'https://www.seethepattern.org'].includes(location.origin)) return;
  const body = JSON.stringify({
    event: eventName,
    properties
  });

  try {
    if (navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([body], {type: 'application/json'}))) return;
  } catch (_) { /* Fall back to fetch. */ }

  fetch('/api/track', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    keepalive: true,
    body
  }).catch(() => {});
}

// Observe SDK button clicks before third-party handlers can stop propagation.
// Cross-origin iframe clicks cannot be observed; do not infer clicks from focus.
const donateButton = document.getElementById('donate-button');
if (donateButton) donateButton.addEventListener('click', event => {
  if (event.target === donateButton) return;
  trackEvent('support_method_clicked', {method: 'paypal'});
}, true);

document.addEventListener('click', event => {
  const link = event.target.closest('[data-track]');

  if (!link || link === donateButton) return;

  const {
    track,
    ...properties
  } = link.dataset;

  trackEvent(track, properties);
});