// SCH Tournament — serveur Node sans dépendance.
// Catalogue : Deezer (artiste 162665) + Apple Music/iTunes (artiste 252981331) + MusicBrainz, croisés et dédoublonnés.
// Lancement : node server.js  ->  http://localhost:3000
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const CATALOG_FILE = path.join(DATA_DIR, 'catalog.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_AGE_MS = 7 * 24 * 3600 * 1000; // actualisation auto hebdomadaire
const DEEZER_ID = 162665;
const APPLE_ID = 252981331;
const UA = 'SCHTournament/1.0 ( local-app )';

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJSON(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (res.status === 429 || res.status === 503) { await sleep(1500 * (i + 1)); continue; }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      if (j && j.error && j.error.code === 4) { await sleep(1200 * (i + 1)); continue; } // quota Deezer
      return j;
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(800 * (i + 1));
    }
  }
  throw new Error('échec ' + url);
}

// ---------- normalisation / dédoublonnage ----------
function norm(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/[\(\[][^\)\]]*(feat|ft\.|with|avec|explicit|clean|edit|version album|album version|remaster|bonus)[^\)\]]*[\)\]]/g, '')
    .replace(/\s+-\s+(feat|ft\.|explicit|radio edit|bonus track).*$/g, '')
    .replace(/\s(feat\.?|ft\.?)\s.*$/g, '')
    .replace(/[^a-z0-9']+/g, ' ').trim();
}
const isSch = name => /(^|[^a-z])sch([^a-z]|$)/i.test(name || '');

// ---------- Deezer ----------
async function deezerTracks(log) {
  const out = [];
  let url = `https://api.deezer.com/artist/${DEEZER_ID}/albums?limit=100`;
  const albums = [];
  while (url) { const j = await getJSON(url); albums.push(...(j.data || [])); url = j.next; }
  log(`Deezer : ${albums.length} sorties`);
  for (const al of albums) {
    const j = await getJSON(`https://api.deezer.com/album/${al.id}`);
    const tracks = (j.tracks && j.tracks.data) || [];
    for (const t of tracks) {
      out.push({
        title: t.title,
        artist: t.artist && t.artist.id !== DEEZER_ID && !/\bSCH\b/i.test(t.title) ? t.artist.name + ' (avec SCH)' : t.artist && t.artist.name,
        album: al.title, albumType: t.artist && t.artist.id !== DEEZER_ID ? 'collab' : al.record_type,
        releaseDate: al.release_date, cover: al.cover_medium, deezerId: t.id, isrc: null,
        preview: !!t.preview, explicit: t.explicit_lyrics, source: 'deezer',
        artistIds: [t.artist && t.artist.id],
      });
    }
    await sleep(120);
  }
  // featurings / collaborations sur les sorties d'autres artistes
  const seen = new Set(out.map(t => t.deezerId));
  for (const q of ['SCH', 'feat SCH', 'artist:"SCH"']) {
    let u = `https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=100`;
    let pages = 0;
    while (u && pages < 10) {
      const j = await getJSON(u); pages++;
      for (const t of j.data || []) {
        if (seen.has(t.id)) continue;
        const main = t.artist && t.artist.id === DEEZER_ID;
        const feat = /(feat|ft|avec|with|&|x)\.?\s[^)]*\bSCH\b/i.test(t.title) || /\bSCH\b/.test(t.title_short || '') && /feat|ft/i.test(t.title);
        if (!main && !feat) continue;
        seen.add(t.id);
        out.push({
          title: t.title, artist: t.artist.name, album: t.album && t.album.title, albumType: 'collab',
          releaseDate: null, cover: t.album && t.album.cover_medium, deezerId: t.id, preview: !!t.preview,
          explicit: t.explicit_lyrics, source: 'deezer', artistIds: [t.artist.id],
        });
      }
      u = j.next; await sleep(120);
    }
  }
  // contributions (top) : inclut les titres où SCH est contributeur
  const top = await getJSON(`https://api.deezer.com/artist/${DEEZER_ID}/top?limit=100`);
  for (const t of top.data || []) {
    if (seen.has(t.id)) continue; seen.add(t.id);
    out.push({ title: t.title, artist: (t.contributors || [t.artist]).map(c => c.name).join(', '), album: t.album.title,
      albumType: t.artist.id === DEEZER_ID ? 'single' : 'collab', cover: t.album.cover_medium, deezerId: t.id,
      preview: !!t.preview, explicit: t.explicit_lyrics, source: 'deezer' });
  }
  log(`Deezer : ${out.length} pistes brutes`);
  return out;
}

// ---------- Apple Music / iTunes ----------
async function appleTracks(log) {
  const out = [];
  const albums = await getJSON(`https://itunes.apple.com/lookup?id=${APPLE_ID}&entity=album&limit=200&country=fr`);
  const cols = (albums.results || []).filter(r => r.wrapperType === 'collection');
  log(`Apple Music : ${cols.length} sorties`);
  for (let i = 0; i < cols.length; i += 20) {
    const ids = cols.slice(i, i + 20).map(c => c.collectionId).join(',');
    const j = await getJSON(`https://itunes.apple.com/lookup?id=${ids}&entity=song&limit=200&country=fr`);
    for (const r of j.results || []) if (r.wrapperType === 'track') out.push(appleMap(r));
    await sleep(400);
  }
  for (const term of ['SCH', 'feat SCH']) {
    const j = await getJSON(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=200&country=fr`);
    for (const r of j.results || []) {
      if (r.artistId === APPLE_ID || (/[,&]/.test(r.artistName) && isSch(r.artistName)) || /(feat|ft)\.?\s([^)]*[,&]\s*)?SCH\b/i.test(r.trackName))
        out.push(appleMap(r));
    }
    await sleep(400);
  }
  log(`Apple Music : ${out.length} pistes brutes`);
  return out;
}
function appleMap(r) {
  const cn = r.collectionName || '';
  const albumType = r.artistId !== APPLE_ID ? 'collab' : / - Single$/i.test(cn) ? 'single' : / - EP$/i.test(cn) ? 'ep' : 'album';
  return { title: r.trackName, artist: r.artistName, album: cn.replace(/ - (Single|EP)$/i, ''), albumType, appleId: r.trackId,
    applePreview: r.previewUrl || null, cover: r.artworkUrl100 && r.artworkUrl100.replace('100x100', '300x300'),
    releaseDate: r.releaseDate && r.releaseDate.slice(0, 10), source: 'apple' };
}

// ---------- MusicBrainz ----------
async function mbRecordings(log) {
  try {
    const s = await getJSON('https://musicbrainz.org/ws/2/artist?query=artist:SCH%20AND%20country:FR&fmt=json');
    const a = (s.artists || []).find(x => x.name === 'SCH');
    if (!a) return { mbid: null, recs: [] };
    const recs = []; let offset = 0, total = 1;
    while (offset < total && offset < 1500) {
      await sleep(1100);
      const j = await getJSON(`https://musicbrainz.org/ws/2/recording?artist=${a.id}&limit=100&offset=${offset}&fmt=json`);
      total = j['recording-count'] || 0;
      recs.push(...(j.recordings || [])); offset += 100;
    }
    log(`MusicBrainz : ${recs.length} enregistrements (artiste ${a.id})`);
    return { mbid: a.id, recs };
  } catch (e) { log('MusicBrainz indisponible : ' + e.message); return { mbid: null, recs: [] }; }
}

// ---------- fusion ----------
const TYPE_RANK = { album: 0, ep: 1, single: 2, compile: 3, collab: 4 };
async function buildCatalog(log = console.log) {
  const [dz, ap, mb] = [await deezerTracks(log), await appleTracks(log), await mbRecordings(log)];
  const map = new Map();
  const add = (t) => {
    const k = norm(t.title);
    if (!k) return;
    let e = map.get(k);
    if (!e) { e = { key: k, title: t.title.replace(/\s*\((Explicit|Clean)\)/i, ''), artist: t.artist, album: t.album, albumType: t.albumType, cover: t.cover, releaseDate: t.releaseDate, sources: [] }; map.set(k, e); }
    if (!e.sources.includes(t.source)) e.sources.push(t.source);
    if (t.deezerId && (!e.deezerId || (t.preview && !e.deezerPreview) || (TYPE_RANK[t.albumType] ?? 9) < (TYPE_RANK[e.albumType] ?? 9))) {
      e.deezerId = t.deezerId; e.deezerPreview = t.preview;
      if ((TYPE_RANK[t.albumType] ?? 9) <= (TYPE_RANK[e.albumType] ?? 9)) { e.album = t.album; e.albumType = t.albumType; e.cover = t.cover || e.cover; e.artist = t.artist; e.title = t.title; }
    }
    if (t.appleId && (!e.appleId || (t.applePreview && !e.applePreview))) { e.appleId = t.appleId; e.applePreview = t.applePreview; if (!e.cover) e.cover = t.cover; }
    if (!e.releaseDate && t.releaseDate) e.releaseDate = t.releaseDate;
  };
  dz.forEach(add); ap.forEach(add);
  for (const r of mb.recs) {
    const k = norm(r.title); const e = map.get(k);
    if (e) { e.mbid = e.mbid || r.id; if (!e.sources.includes('musicbrainz')) e.sources.push('musicbrainz'); }
  }
  // Un titre n'existant que sur MusicBrainz est ignoré s'il s'agit d'une variante (live, instrumental...),
  // sinon conservé sans extrait audio.
  for (const r of mb.recs) {
    const k = norm(r.title);
    if (!k || map.has(k) || /instrumental|live|a cappella|acapella|snippet|interlude/i.test(r.title)) continue;
    map.set(k, { key: k, title: r.title, artist: 'SCH', album: null, albumType: 'autre', mbid: r.id, sources: ['musicbrainz'] });
  }
  // Enrichissement : cherche sur Deezer un extrait vérifié pour les titres qui n'en ont pas
  for (const e of map.values()) {
    if (e.applePreview || e.deezerPreview) continue;
    try {
      const j = await getJSON(`https://api.deezer.com/search/track?q=${encodeURIComponent(`artist:"SCH" track:"${e.title}"`)}&limit=10`);
      const hit = (j.data || []).find(t => t.preview && norm(t.title) === e.key && (t.artist.id === DEEZER_ID || /\bSCH\b/i.test(t.title)));
      if (hit) { e.deezerId = hit.id; e.deezerPreview = true; e.album = e.album || hit.album.title; e.cover = e.cover || hit.album.cover_medium; e.artist = hit.artist.name; if (!e.sources.includes('deezer')) e.sources.push('deezer'); }
    } catch {}
    await sleep(120);
  }
  const tracks = [...map.values()].map((e, i) => ({
    id: e.deezerId ? 'dz' + e.deezerId : e.appleId ? 'ap' + e.appleId : 'mb' + (e.mbid || i), title: e.title, artist: e.artist, album: e.album, albumType: e.albumType || 'autre',
    releaseDate: e.releaseDate || null, cover: e.cover || null, deezerId: e.deezerId || null, appleId: e.appleId || null,
    mbid: e.mbid || null, sources: e.sources,
    hasPreview: !!(e.applePreview || e.deezerPreview),
    applePreview: e.applePreview || null,
  })).sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''));
  const cat = { updatedAt: new Date().toISOString(), deezerArtist: DEEZER_ID, appleArtist: APPLE_ID, musicbrainzArtist: mb.mbid,
    total: tracks.length, withPreview: tracks.filter(t => t.hasPreview).length, tracks };
  log(`Catalogue : ${cat.total} morceaux, ${cat.withPreview} avec extrait`);
  return cat;
}

// ---------- cache ----------
let catalog = null, building = null;
function loadCache() { try { catalog = JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8')); } catch { catalog = null; } }
function refresh() {
  if (building) return building;
  building = buildCatalog().then(c => {
    if (c.total > 0) { catalog = c; fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(CATALOG_FILE, JSON.stringify(c, null, 1)); }
    return c;
  }).catch(e => { console.error('Actualisation échouée :', e.message); return catalog; })
    .finally(() => { building = null; });
  return building;
}
function maybeRefresh() { if (!catalog || Date.now() - Date.parse(catalog.updatedAt) > MAX_AGE_MS) refresh(); }

// Les URL d'extraits Deezer sont signées et expirent : on les régénère à chaque lecture.
const previewCache = new Map();
async function deezerPreview(id) {
  const c = previewCache.get(id);
  if (c && c.exp > Date.now()) return c.url;
  const t = await getJSON(`https://api.deezer.com/track/${id}`);
  const m = /exp=(\d+)/.exec(t.preview || '');
  const exp = m ? Math.min(+m[1] * 1000 - 60000, Date.now() + 600000) : Date.now() + 600000;
  if (t.preview) previewCache.set(id, { url: t.preview, exp });
  return t.preview || null;
}

// ---------- Playlists Deezer publiques ----------
const playlistCache = new Map();
const applePlaylistPreview = new Map();
async function getPlaylist(input) {
  input = input.trim();
  let id = (/^\d+$/.exec(input) || [])[0];
  if (!id) {
    let url; try { url = new URL(input); } catch { throw new Error('Lien invalide'); }
    if (url.hostname === 'link.deezer.com') { // lien court de partage : on suit la redirection
      const r = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA } });
      url = new URL(r.url);
      if (!/playlist\/\d+/.test(url.pathname)) { const mm = /playlist\/(\d+)/.exec(await r.text()); if (mm) id = mm[1]; }
    } else if (!/(^|\.)deezer\.com$/.test(url.hostname)) throw new Error('Ce n\'est pas un lien Deezer');
    id = id || (/playlist\/(\d+)/.exec(url.pathname) || [])[1];
  }
  if (!id) throw new Error('Aucune playlist trouvée dans ce lien');
  const c = playlistCache.get(id);
  if (c && c.at > Date.now() - 3600000) return c.data;
  const info = await getJSON(`https://api.deezer.com/playlist/${id}`);
  if (info.error) throw new Error('Playlist introuvable ou privée');
  const raw = [];
  let next = `https://api.deezer.com/playlist/${id}/tracks?limit=100`;
  while (next) { const j = await getJSON(next); raw.push(...(j.data || [])); next = j.next; }
  const seen = new Set(), tracks = [];
  for (const t of raw) {
    if (seen.has(t.id)) continue; seen.add(t.id);
    let preview = !!t.preview;
    if (!preview) { try { const full = await getJSON(`https://api.deezer.com/track/${t.id}`); preview = !!full.preview; } catch {} }
    if (!preview) { // repli : extrait officiel Apple Music du même titre
      try {
        const j = await getJSON(`https://itunes.apple.com/search?term=${encodeURIComponent(t.title + ' SCH')}&entity=song&limit=25&country=fr`);
        const hit = (j.results || []).find(r => r.previewUrl && norm(r.trackName) === norm(t.title) && (r.artistId === APPLE_ID || isSch(r.artistName) || isSch(r.trackName) || norm(r.artistName) === norm(t.artist && t.artist.name)));
        if (hit) { applePlaylistPreview.set('dz' + t.id, hit.previewUrl); preview = true; }
      } catch {}
    }
    tracks.push({ id: 'dz' + t.id, title: t.title, artist: t.artist && t.artist.name, album: t.album && t.album.title,
      albumType: t.artist && t.artist.id === DEEZER_ID ? 'album' : 'collab', cover: t.album && t.album.cover_medium,
      deezerId: t.id, hasPreview: preview, sources: ['deezer'] });
  }
  const data = { id, title: info.title, nbDeezer: info.nb_tracks, total: tracks.length, withPreview: tracks.filter(t => t.hasPreview).length, tracks };
  playlistCache.set(id, { at: Date.now(), data });
  return data;
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/api/health') return send(res, 200, { ok: true, catalog: !!catalog });
    if (u.pathname === '/api/catalog') {
      if (!catalog) await refresh();
      if (!catalog) return send(res, 503, { error: 'Catalogue indisponible, réessayez.' });
      const { tracks, ...meta } = catalog;
      return send(res, 200, { ...meta, building: !!building, tracks: tracks.map(({ applePreview, ...t }) => t) });
    }
    if (u.pathname === '/api/refresh' && req.method === 'POST') { const c = await refresh(); return send(res, 200, { total: c && c.total, withPreview: c && c.withPreview }); }
    if (u.pathname === '/api/playlist') return send(res, 200, await getPlaylist(u.searchParams.get('url') || ''));
    let m = /^\/api\/preview\/([a-z]{2}[\w-]+)$/.exec(u.pathname);
    if (m) {
      const t = catalog && catalog.tracks.find(x => x.id === m[1]);
      if (!t && /^dz\d+$/.test(m[1])) {
        const url = applePlaylistPreview.get(m[1]) || await deezerPreview(+m[1].slice(2));
        if (!url) return send(res, 404, { error: 'aucun extrait' });
        res.writeHead(302, { Location: url, 'Cache-Control': 'no-store' }); return res.end();
      }
      if (!t) return send(res, 404, { error: 'inconnu' });
      let url = t.applePreview;
      if (!url && t.deezerId) url = await deezerPreview(t.deezerId);
      if (!url) return send(res, 404, { error: 'aucun extrait' });
      res.writeHead(302, { Location: url, 'Cache-Control': 'no-store' }); return res.end();
    }
    // fichiers statiques
    let p = path.normalize(path.join(PUBLIC_DIR, u.pathname === '/' ? 'index.html' : u.pathname));
    if (!p.startsWith(PUBLIC_DIR)) return send(res, 403, 'interdit', 'text/plain');
    fs.readFile(p, (err, buf) => {
      if (err) return send(res, 404, 'introuvable', 'text/plain');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': /\.(png|svg)$/.test(p) ? 'public, max-age=604800' : 'no-cache' }); res.end(buf);
    });
  } catch (e) { send(res, 500, { error: e.message }); }
});

loadCache(); maybeRefresh();
setInterval(maybeRefresh, 6 * 3600 * 1000);
server.listen(PORT, () => console.log(`SCH Tournament : http://localhost:${PORT}`));
