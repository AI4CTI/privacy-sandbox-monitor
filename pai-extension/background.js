// URL globale per le chiamate fetch
const API_BASE_URL = 'http://localhost:3000/api';
// Single buffer key in chrome.storage.local (holds both logs and sites)
const BUFFER_KEY = 'buffer';
const BUFFER_RETRY_KEY = 'buffer_retry';
const FLUSH_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

// runtime retry timer id (not persisted)
let retryTimerId = null;


function storageGet(key) {
  return new Promise((resolve) => {
    chrome.storage.local.get(key, (res) => {
      resolve(res[key]);
    });
  });
}

function storageSet(obj) {
  return new Promise((resolve) => {
    chrome.storage.local.set(obj, () => resolve());
  });
}

async function appendToBuffer(key, item) {
  try {
    const arr = (await storageGet(key)) || [];
    arr.push(item);
    await storageSet({ [key]: arr });
  } catch (e) {
    console.error('Errore appendToBuffer:', e);
  }
}

async function uploadBuffer(key, endpoint) {
  const arr = (await storageGet(key)) || [];
  if (!arr || arr.length === 0) return { sent: 0, total: 0, success: true };

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(arr)
    });

    if (!res.ok) {
      console.warn(`Upload ${key} fallito: HTTP ${res.status}`);
      return { sent: 0, total: arr.length, success: false };
    }


    await storageSet({ [key]: [] });
    await storageSet({ [BUFFER_RETRY_KEY]: 0 });
    return { sent: arr.length, total: arr.length, success: true };
  } catch (err) {
    console.warn(`Errore upload ${key}:`, err);
    return { sent: 0, total: arr.length, success: false };
  }
}

async function flushBuffers() {
  
  try {
    const bufferEndpoint = `${API_BASE_URL}/buffer`;
    const r = await uploadBuffer(BUFFER_KEY, bufferEndpoint);
    if (r.sent > 0) {
      console.log(`Flushed buffer: ${r.sent}/${r.total}`);
    }

    if (!r.success && r.total > 0) {
      
      const currentRetry = (await storageGet(BUFFER_RETRY_KEY)) || 0;
      const nextRetry = currentRetry + 1;
      await storageSet({ [BUFFER_RETRY_KEY]: nextRetry });
      const delay = Math.min(FLUSH_INTERVAL_MS, Math.pow(2, nextRetry) * 1000);
      if (retryTimerId) clearTimeout(retryTimerId);
      retryTimerId = setTimeout(() => {
        retryTimerId = null;
        flushBuffers();
      }, delay);
      console.log(`Scheduled retry in ${Math.round(delay / 1000)}s (attempt ${nextRetry})`);
    } else {
      
      await storageSet({ [BUFFER_RETRY_KEY]: 0 });
      if (retryTimerId) {
        clearTimeout(retryTimerId);
        retryTimerId = null;
      }
    }
  } catch (e) {
    console.error('Errore flushBuffers:', e);
  }
}
chrome.runtime.onInstalled.addListener(() => {
  //console.log("PAI Tracker installed");
  // apriamo la pagina di spiegazione all'utente
  chrome.tabs.create({ url: chrome.runtime.getURL("explanation.html") });
  // mettiamo il livello a beginner subito appena installato l' utente può cambiarlo successivamente in expert
  const defaultLevel = "beginner";
  chrome.storage.local.set({ userLevel: defaultLevel }, () => {
    //console.log("Livello utente impostato di default a:", defaultLevel);
  //imposta a 0 la pausa per default
    chrome.storage.local.set({ collectionPausedUntil: 0 }, () => {
      //console.log("Pausa collezione impostata a 0 (non in pausa)");
  // crea un id unico del sito 
  chrome.storage.local.set({ visitId:1},() => {
    //console.log("Visit ID initialized to 1");
      });

    });
  });
});

// On startup (service worker activation), attempt to flush existing buffers
flushBuffers();

// Schedule periodic flush
setInterval(() => {
  flushBuffers();
}, FLUSH_INTERVAL_MS);


function getRandomToken() {
  const randomPool = new Uint8Array(32);
  crypto.getRandomValues(randomPool);
  return Array.from(randomPool, b => b.toString(16).padStart(2, '0')).join('');
}

function getOrCreateUserId(callback) {
  chrome.storage.sync.get('userid', (items) => {
    if (items.userid) {
      callback(items.userid);
    } else {
      const newId = getRandomToken();
      chrome.storage.sync.set({ userid: newId }, () => {
        callback(newId);
      });
    }
  });
}

function getOrCreateUserLevel(callback) {
  chrome.storage.local.get('userLevel', (items) => {
    if (items.userLevel) {
      callback(items.userLevel);
    } else {
      setTimeout(getOrCreateUserLevel, 1000, callback);
    }
  });
}

// Ascolta messaggi
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "getUserId") {
    getOrCreateUserId((id) => {
      sendResponse({ userid: id });
    });
    return true;
  }

  if (message.type === "getUserLevel") {
    getOrCreateUserLevel((level) => {
      sendResponse({ userLevel: level });
    });
    return true;
  }

  if (message.type === "setUserLevel") {
    const level = message.level;
    chrome.storage.local.set({ userLevel: level }, () => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.type === 'LOG_API_CALL') {
    appendToBuffer(BUFFER_KEY, message.payload);
  }

  // Handler per log sito visitato
  if (message.type === 'LOG_SITE_VISIT') {
    appendToBuffer(BUFFER_KEY, message.payload);
  }

  if (message.type === 'privacySandboxAvailability') {
    chrome.storage.local.set({ privacySandboxAvailability: message.data });
  }
  if (message.type === "PAUSE_COLLECTION") {
  const durationMs = message.durationMinutes * 60 * 1000;
  const until = Date.now() + durationMs;

  chrome.storage.local.set({ collectionPausedUntil: until }, () => {
    //console.log(`[PAI] Collezione disabilitata fino a ${new Date(until).toLocaleTimeString()}`);
      // Notifica tutte le tab dell'aggiornamento
      chrome.tabs.query({}, (tabs) => {
        for (const tab of tabs) {
          if (tab.id) {
            chrome.tabs.sendMessage(tab.id, {
              type: "PAUSE_COLLECTION_UPDATED",
              pausedUntil: until
            }, (response) => {
              if (chrome.runtime.lastError) {
                // Ignora errore se la tab non ha content script
                console.warn(`Tab ${tab.id}:`, chrome.runtime.lastError.message);
              }
            });
          }
        }
      });
    });
}

// Gestione unificata get/update visitId
if (message.type === "getAndUpdateVisitId") {
  chrome.storage.local.get("visitId", (data) => {
    let visitId = typeof data.visitId === "number" ? data.visitId : 0;
    // Restituisco il valore attuale
    sendResponse({ visitId });
    // Aggiorno subito per la prossima richiesta
    chrome.storage.local.set({ visitId: visitId + 1 }, () => {
      //console.log("Visit ID updated to:", visitId + 1);
    });
  });
  return true;
}

// Handler per aprire explanation.html
if (message.type === "OPEN_EXPLANATION") {
  const explanationUrl = chrome.runtime.getURL("explanation.html");
  
  // Controlla se esiste già una tab con explanation.html aperta
  chrome.tabs.query({ url: explanationUrl }, (existingTabs) => {
    if (existingTabs && existingTabs.length > 0) {
      // Se esiste già, attiva quella tab invece di crearne una nuova
      const existingTab = existingTabs[0];
      chrome.tabs.update(existingTab.id, { active: true });
      chrome.windows.update(existingTab.windowId, { focused: true });
    } else {
      // Se non esiste, crea una nuova tab
      chrome.tabs.create({ url: explanationUrl });
    }
  });
}

});

// Gestione click icona
chrome.action.onClicked.addListener((tab) => {
  if (!tab.id || !tab.url || tab.url.startsWith("chrome://")) {
    console.warn("Tab non valida o URL non consentito:", tab?.url);
    return;
  }

  chrome.storage.local.get('privacySandboxAvailability', (result) => {
    const availability = result.privacySandboxAvailability || {};
    // Verifica che tutte le funzioni siano disponibili
    const allAvailable = Object.values(availability).every(v => v === true);

    if (allAvailable) {
      chrome.tabs.sendMessage(tab.id, { type: "SHOW_BANNER" }, (response) => {
        if (chrome.runtime.lastError) {
          chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ["injector.js"],
          });
        }
      });
    } else {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icon48.png',
        title: 'Protected Audience API Tracker',
        message: 'Non tutte le funzioni Privacy Sandbox sono disponibili su questa pagina.',
        priority: 2,
        requireInteraction: true
      });
    }
  });
});


// Listner per i cookie 
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "pai-cookies-request") {
    chrome.cookies.getAll({ url: msg.url }, (cookies) => {
      async function hashValue(value) {
        const encoder = new TextEncoder();
        const data = encoder.encode(value);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
      }

      Promise.all(cookies.map(async c => ({
        name: c.name,
        value: await hashValue(c.value),
        domain: c.domain,
        path: c.path,
        secure: c.secure,
        httpOnly: c.httpOnly,
        sameSite: c.sameSite,
        expirationDate: c.expirationDate,
        partitionKey: c.partitionKey || null // per le CHIPS
      }))).then(normalized => {
        sendResponse({ cookies: normalized });
      });
    });
    return true; 
  }
});

