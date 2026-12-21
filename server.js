const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'visits.json');
const DASHBOARD_PASSWORD = process.env.DASHBOARD_PASSWORD || 'changeme123';

app.set('trust proxy', true);
app.use(express.static(path.join(__dirname, 'public')));

function loadVisits() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { return []; }
}
function saveVisits(visits) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(visits.slice(-2000), null, 0));
}
function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return xff.split(',')[0].trim();
  return req.ip || req.connection.remoteAddress || '';
}

async function lookupGeo(ip) {
  // Try provider 1
  try {
    const r = await fetch(`https://ipapi.co/${ip}/json/`);
    const d = await r.json();
    if (!d.error) {
      return { country: d.country_name || 'Unknown', region: d.region || 'Unknown', city: d.city || 'Unknown', isp: d.org || 'Unknown', geoError: null };
    }
  } catch (e) { /* try next provider */ }

  // Try provider 2 (fallback)
  try {
    const r = await fetch(`https://ip-api.com/json/${ip}`);
    const d = await r.json();
    if (d.status === 'success') {
      return { country: d.country || 'Unknown', region: d.regionName || 'Unknown', city: d.city || 'Unknown', isp: d.isp || 'Unknown', geoError: null };
    }
    return { country: 'Unknown', region: 'Unknown', city: 'Unknown', isp: 'Unknown', geoError: 'provider2: ' + (d.message || d.status) };
  } catch (e) {
    return { country: 'Unknown', region: 'Unknown', city: 'Unknown', isp: 'Unknown', geoError: 'both providers failed: ' + e.message };
  }
}

app.get('/api/track', async (req, res) => {
  const ip = getClientIp(req).replace('::ffff:', '');
  const isLocal = /^(127\.|10\.|192\.168\.|::1)/.test(ip);
  const geo = isLocal
    ? { country: 'Local', region: 'Local', city: 'Local', isp: 'Local', geoError: null }
    : await lookupGeo(ip);

  const visit = {
    t: Date.now(),
    ip,
    ...geo,
    page: req.query.page || '/',
    device: /Android/i.test(req.headers['user-agent']) ? 'Android'
           : /iPhone|iPad/i.test(req.headers['user-agent']) ? 'iOS'
           : /Mobi/i.test(req.headers['user-agent']) ? 'Mobile' : 'Desktop',
    ref: req.get('referer') || 'direct'
  };

  const visits = loadVisits();
  visits.push(visit);
  saveVisits(visits);
  res.json({ ok: true });
});

app.get('/api/visits', (req, res) => {
  if (req.query.password !== DASHBOARD_PASSWORD) {
    return res.status(401).json({ error: 'Wrong password' });
  }
  res.json(loadVisits().slice().reverse());
});

app.listen(PORT, () => console.log(`Streamly tracker running on port ${PORT}`));
