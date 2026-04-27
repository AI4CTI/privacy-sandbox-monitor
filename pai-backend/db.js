const sqlite3 = require('sqlite3').verbose();

const db = new sqlite3.Database('./data/logs.db', (err) => {
  if (err) {
    console.error('Errore apertura DB:', err);
  } else {
    console.log(' Database SQLite connesso');
  }
});


// Crea la tabella logs 
db.run(`
  CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY,
    clientId TEXT,
    timestamp TEXT,
    api TEXT,
    args TEXT,
    url TEXT,
    referer TEXT,
    caller TEXT,
    visitId TEXT
  )
`);

// Crea la tabella sites per la cronologia dei siti visitati
db.run(`
  CREATE TABLE IF NOT EXISTS sites (
    id INTEGER PRIMARY KEY,
    clientId TEXT,
    url TEXT,
    timestamp TEXT,
    referer TEXT,
    cookies TEXT,
    visitId TEXT
  )
`);

function saveLog(log) {
  const { clientId, timestamp, api, args, url, referer, caller, visitId } = log;
  db.run(`
    INSERT INTO logs (clientId, timestamp, api, args, url, referer, caller, visitId)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, [clientId, timestamp, api, JSON.stringify(args), url, referer, caller, visitId], (err) => {
    if (err) console.error('Errore salvataggio log:', err);
  });
}


function saveSite(site) {
  const { clientId, url, timestamp, referer, cookies, visitId } = site;
  db.run(`
    INSERT INTO sites (clientId, url, timestamp, referer, cookies, visitId)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [clientId, url, timestamp, referer, JSON.stringify(cookies), visitId], (err) => {
    if (err) console.error('Errore salvataggio sito:', err);
  });
}

module.exports = { saveLog, saveSite };
