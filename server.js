// Streamly tracker server
// Records visitor IP, approximate location and ISP, and shows them
// on a password-protected dashboard. The public site has NO login.

const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'visits.json');

// Set this in your hosting provider's "Environment Variables" settings.
// Never put your real password directly in this file if you share the code.
const DASHBOARD_PASSWORD = process.env.DASHBOARD_PASSWORD || 'changeme123';

app.set('trust proxy', true); // so req.ip is the real visitor IP behind the host's proxy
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

// --- Record a visit ---
app.get('/api/track', async (req, res) => {
  const ip = getClientIp(req).replace('::ffff:', '');
  let geo = { country: 'Unknown', region: 'Unknown', city: 'Unknown', isp: 'Unknown' };

  // Skip lookup for local/private addresses (testing on your own machine)
  const isLocal = /^(127\.|10\.|192\.168\.|::1)/.test(ip);
  if (!isLocal) {
    try {
      const r = await fetch(`https://ipapi.co/${ip}/json/`);
      const d = await r.json();
      if (!d.error) {
        geo = {
          country: d.country_name || 'Unknown',
          region: d.region || 'Unknown',
          city: d.city || 'Unknown',
          isp: d.org || 'Unknown'
        };
      }
    } catch (e) { console.error('GEO LOOKUP FAILED:', e.message); }
  }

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

// --- Dashboard data (password protected) ---
app.get('/api/visits', (req, res) => {
  if (req.query.password !== DASHBOARD_PASSWORD) {
    return res.status(401).json({ error: 'Wrong password' });
  }
  const visits = loadVisits().slice().reverse();
  res.json(visits);
});

app.listen(PORT, () => console.log(`Streamly tracker running on port ${PORT}`));
