const express = require('express');
const cors = require('cors');
const { saveLog, saveSite } = require('./db');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

function isSafeString(v, maxLen = 1024) {
  if (typeof v !== 'string') return false;
  if (v.length === 0 || v.length > maxLen) return false;
  if (/['";=<>\x00-\x1F]/.test(v)) return false;
  return true;
}

function truncate(str, maxLen) {
  if (typeof str !== 'string') return '';
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

function isISODateString(s) {
  if (typeof s !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(s);
}

function safeParseJSON(v) {
  if (!v) return null;
  if (typeof v === 'object') return v;
  if (typeof v !== 'string') return null;
  try {
    return JSON.parse(v);
  } catch (e) {
    return null;
  }
}

function isValidUrl(u, maxLen = 2048) {
  if (typeof u !== 'string' || u.length === 0 || u.length > maxLen) return false;
  try {
    const parsed = new URL(u);
    // Ricorda solo https appena lo metto su jitsi
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (e) {
    return false;
  }
}



app.post('/api/buffer', (req, res) => {
  const items = req.body;
  if (!Array.isArray(items)) return res.status(400).json({ message: 'Expected array' });

  let processed = 0;
  let errors = 0;

  for (const it of items) {
    try {
      if (!it || typeof it !== 'object') { errors++; continue; }

      if (it.api) {
     
        const api = truncate(it.api, 256);
        const timestamp = it.timestamp;
        if (!isSafeString(api, 256) || !isISODateString(timestamp)) { errors++; continue; }

        const clientId = isSafeString(it.clientId, 128) ? it.clientId : null;
        const args = safeParseJSON(it.args) || null;
        const url = isValidUrl(it.url) ? truncate(it.url, 2048) : null;
        const referer = isValidUrl(it.referer) ? truncate(it.referer, 2048) : null;
        const caller = isSafeString(it.caller, 1024) ? truncate(it.caller, 1024) : null;
        const visitId = typeof it.visitId !== 'undefined' ? String(it.visitId) : null;

        const safeLog = {
          clientId,
          api,
          timestamp,
          args: args ? JSON.stringify(args) : null,
          url,
          referer,
          caller,
          visitId
        };

        saveLog(safeLog);
        processed++;
      } else {
        
        const clientId = isSafeString(it.clientId, 128) ? it.clientId : null;
        const timestamp = it.timestamp;
        if (!clientId || !isISODateString(timestamp)) { errors++; continue; }

        const url = isValidUrl(it.url) ? truncate(it.url, 2048) : null;
        const referer = isValidUrl(it.referer) ? truncate(it.referer, 2048) : null;
        const cookies = safeParseJSON(it.cookies) || null;
        const visitId = typeof it.visitId !== 'undefined' ? String(it.visitId) : null;

        const safeSite = {
          clientId,
          url,
          timestamp,
          referer,
          cookies: cookies ? JSON.stringify(cookies) : null,
          visitId
        };

        saveSite(safeSite);
        processed++;
      }
    } catch (e) {
      console.error('Item processing error:', e);
      errors++;
    }
  }

  res.status(200).json({ message: 'Items processed', processed, errors });
});

app.listen(PORT, () => {
  console.log(`Server avviato su http://localhost:${PORT}`);
});
