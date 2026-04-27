
// Funzione per hashare i valori
async function hashValue(value) {
  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(value);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const fullHash = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
    return fullHash.substring(0, 8); // Tronca a 8 caratteri
  } catch (err) {
    console.warn("Errore durante l'hash:", err);
    return 'hasherr';
  }
}

// Funzione per hashare i valori dei parametri URL mantenendo la struttura
async function hashUrlParameters(url) {
  try {
    if (!url) return null;
    const urlObj = new URL(url);
    
    // Se non ci sono parametri, ritorna l'URL base
    if (urlObj.searchParams.size === 0) {
      return urlObj.origin + urlObj.pathname;
    }
    
    // Ricostruisce l'URL con i valori hashati
    const hashedParams = new URLSearchParams();
    for (const [key, value] of urlObj.searchParams.entries()) {
      const hashedValue = await hashValue(value);
      hashedParams.append(key, hashedValue);
    }
    
    return urlObj.origin + urlObj.pathname + '?' + hashedParams.toString();
  } catch (err) {
    console.warn("Errore hash parametri URL:", err);
    return url; // Ritorna l'URL originale in caso di errore
  }
}

// Funzione per ottenere il visitId aggiornato dall'injector

function getAndUpdateVisitId() {
  return new Promise((resolve) => {
    function handleResponse(event) {
      if (event.source !== window) return;
      if (event.data?.type === "pai-visitid-response") {
        window.removeEventListener("message", handleResponse);
        resolve(event.data.visitId);
      }
    }
    window.addEventListener("message", handleResponse);
    window.postMessage({ type: "pai-getupdate-visitid" }, "*");
  });
}


// Gestione del visitId con cache e supporto iframe

function getVisitIdCached() {
  // Se già disponibile → restituisco subito
  if (window.__visitId) {
    return Promise.resolve(window.__visitId);
  }

  // Se una richiesta è già in corso , riuso la stessa Promise
  if (window.__visitIdPromise) {
    return window.__visitIdPromise;
  }

  // Se siamo dentro un iframe , chiediamo il visitId al top frame
  if (window !== window.top) {
    window.__visitIdPromise = new Promise((resolve) => {
      function handleResponse(event) {
        if (event.source !== window.top) return;
        if (event.data?.type === "pai-visitid-broadcast") {
          window.removeEventListener("message", handleResponse);
          window.__visitId = event.data.visitId;
          resolve(window.__visitId);
        }
      }

      window.addEventListener("message", handleResponse);

      //  Richiesta al top frame
      window.top.postMessage({ type: "pai-visitid-request" }, "*");
    });

    return window.__visitIdPromise;
  }

  // Se siamo nel top frame , otteniamo il visitId e lo broadcastiamo
  window.__visitIdPromise = getAndUpdateVisitId().then((visitId) => {
    window.__visitId = visitId;

    //  Invia il visitId a tutti gli iframe
    for (const frame of document.querySelectorAll("iframe")) {
      try {
        frame.contentWindow.postMessage({ type: "pai-visitid-broadcast", visitId }, "*");
      } catch (e) {
        console.warn("[PAI Tracker] Errore nell'invio del visitId all'iframe:", e);
      }
    }

    return visitId;
  });

  return window.__visitIdPromise;
}


// Listener nel top frame per fornire il visitId agli iframe

if (window === window.top) {
  window.addEventListener("message", (event) => {
    if (event.data?.type === "pai-visitid-request") {
      if (window.__visitId) {
        //  Se il visitId è già disponibile , invialo subito
        if (event.source) {
          event.source.postMessage({ type: "pai-visitid-broadcast", visitId: window.__visitId }, "*");
        }
      } else {
        //  Altrimenti aspetta che sia pronto e invialo
        getVisitIdCached().then((visitId) => {
          if (event.source) {
            event.source.postMessage({ type: "pai-visitid-broadcast", visitId }, "*");
          }
        });
      }
    }
  });
}


// Main injected code

(() => {
  if (window.__paiInjected) return;
  window.__paiInjected = true;

  window.__visitIdRequest = false;
  window.__paiLogBuffer = window.__paiLogBuffer || [];

  // Listener per aggiornamento pausa da background
  chrome.runtime?.onMessage?.addListener((msg) => {
    if (msg.type === "PAUSE_COLLECTION_UPDATED") {
      window.__pause = (Date.now() < msg.pausedUntil);
      if (typeof updateToggleIcon === "function") updateToggleIcon();
    }
  });


  //  Funzioni globali

  function addLogEntry_buffer(log) {
    window.__paiLogBuffer.push(log);
    if (typeof window.__paiUpdateBannerSummary === "function") {
      window.__paiUpdateBannerSummary();
    }
  }

  function fetchUserId() {
    return new Promise((resolve) => {
      function handleResponse(event) {
        if (event.source !== window) return;
        if (event.data?.type === "pai-userid-response") {
          window.removeEventListener("message", handleResponse);
          resolve(event.data.userid);
        }
      }
      window.addEventListener("message", handleResponse);
      window.postMessage({ type: "pai-userid-request" }, "*");
    });
  }

  function fetchCookies(url) {
    return new Promise((resolve) => {
      function handleResponse(event) {
        if (event.source !== window) return;
        if (event.data?.type === "pai-cookies-response") {
          window.removeEventListener("message", handleResponse);
          resolve(event.data.cookies || []);
        }
      }
      window.addEventListener("message", handleResponse);
      window.postMessage({ type: "pai-cookies-request", url }, "*");
    });
  }

  function notifyParent(log) {
    if (window !== window.parent) {
      let safeLog;
      try {
        safeLog = JSON.parse(JSON.stringify(log));
      } catch (e) {
        console.warn("[PAI Tracker] Impossibile serializzare il log per postMessage:", e);
        return;
      }
      window.parent.postMessage({ type: "pai-tracker-log", data: safeLog }, "*");
    }
  }

  window.addEventListener("message", (event) => {
    if (!event.data || event.data.type !== "pai-tracker-log") return;
    const log = event.data.data;
    if (window === window.top) addLogEntry_buffer(log);
  });

 
  //  Main tracking wrapper
 
  (function () {
    if (window.__paiHooked) return;
    window.__paiHooked = true;

    const api_calls = [
      { elementType: "SharedStorage", funcNames: ["append","get","set","clear","delete","batchUpdate","createWorklet"] },
      { elementType: "SharedStorageWorklet", funcNames: ["addModule"] },
      { elementType: "Navigator", funcNames: ["joinAdInterestGroup","updateAdInterestGroups","leaveAdInterestGroup","runAdAuction"] },
      { elementType: "Document", funcNames: ["browsingTopics","requestStorageAccess","requestStorageAccessFor","hasPrivateToken","hasRedemptionRecord"] },
      {
        elementType: undefined,
        funcNames: ["fetch", "open"],
        funcFilter: function (callDetails) {
          const { args, description } = callDetails;
          switch (description) {
            case "fetch": {
              const FETCH_PS_PROPERTIES = ["browsingTopics","attributionReporting","privateToken","sharedStorageWritable"];
              return typeof args[1] === "object" && args[1] !== null &&
                    FETCH_PS_PROPERTIES.some(p => Object.prototype.hasOwnProperty.call(args[1], p));
            }
            case "open":
              return args.some(arg => typeof arg === "string" && arg.includes("attributionsrc"));
          }
          return true;
        }
      },
      { elementType: "CredentialsContainer", funcNames: ["get"] }
    ];

    chrome.runtime?.onMessage?.addListener((msg) => {
      if (msg.type === "SHOW_BANNER") {
        if (typeof window.__paiInjectBanner === "function") {
          window.__paiInjectBanner();
        } else {
          console.warn("[PAI Tracker] Banner non trovato");
        }
      }
    });

    function logApiCall(name, args, funcFilter, description = "") {
      if (funcFilter) {
        const callDetails = { args, description };
        if (!funcFilter(callDetails)) return;
      }

      function resolveCaller() {
        try {
          let url = "";
          if (document.currentScript && document.currentScript.src) {
            url = document.currentScript.src;
          } else {
            const caller = new Error().stack || "";
            const urls = caller.match(/https?:\/\/[^\s)]+/g) || [];
            for (const u of urls) {
              if (!u.startsWith(location.origin)) {
                url = u;
                break;
              }
            }
            if (!url) url = urls[0] || "inline-script";
          }
          const match = url.match(/https?:\/\/(?:www\.)?([^\/]+)/);
          const domain = match ? match[1].split('.').slice(-2).join('.') : url;
          return `${domain}`;
        } catch {
          return "unknown";
        }
      }

      const caller = resolveCaller();

      isCollectionPaused().then((paused) => {
        if (paused) {
          console.log("[PAI Tracker] Collezione temporaneamente disabilitata");
          return;
        }

        //  Aspetta SEMPRE il visitId
        Promise.all([
          fetchUserId(), 
          getVisitIdCached(), 
          hashUrlParameters(location.href),
          hashUrlParameters(document.referrer)
        ])
          .then(([clientId, visitId, hashedUrl, hashedReferer]) => {
            const log = {
              clientId,
              api: name,
              timestamp: new Date().toISOString(),
              args,
              url: hashedUrl,
              referer: hashedReferer,
              caller: caller,
              visitId
            };

            //console.log("[PAI Tracker]", log);

            if (window === window.top) {
              addLogEntry_buffer(log);
            } else {
              notifyParent(log);
            }

            try {
              const event = new CustomEvent("__pai_log_event", { detail: log });
              window.dispatchEvent(event);
            } catch (err) {
              console.warn("Errore invio log al content script:", err);
            }
          });
      });
    }

    function hookAPI(obj, methodName, funcFilter, description) {
      try {
        const original = obj[methodName];
        if (typeof original !== "function") return;

        obj[methodName] = new Proxy(original, {
          apply(target, thisArg, argumentsList) {
            logApiCall(`${obj.constructor?.name || "Unknown"}.${methodName}`, argumentsList, funcFilter, description);
            window.__paiAnyHooked = true;
            return Reflect.apply(target, thisArg, argumentsList);
          }
        });
      } catch (e) {
        console.warn(`[PAI Tracker] Failed to hook ${methodName}:`, e);
      }
    }

    for (const entry of api_calls) {
      let target;
      if (typeof entry.elementType === "string") {
        target = window[entry.elementType];
        if (!target) continue;
        if (target.prototype && Object.getOwnPropertyNames(target.prototype).length > 0) {
          target = target.prototype;
        }
      } else {
        target = window;
      }

      for (const methodName of entry.funcNames) {
        if (typeof target[methodName] === "function") {
          hookAPI(target, methodName, entry.funcFilter, methodName);
        }
      }
    }
  })();


  //  Gestione clientId nel top frame

  if (window === window.top) {
    window.addEventListener("message", (event) => {
      if (event.data?.type === "pai-client-id-request") {
        const LOCAL_KEY = "paiClientId";
        let id = localStorage.getItem(LOCAL_KEY);
        if (!id) {
          id = crypto.randomUUID();
          localStorage.setItem(LOCAL_KEY, id);
        }
        window.postMessage({ type: "pai-client-id-response", clientId: id }, "*");
      }
    });
  }


  //  Salva la cronologia dei siti visitati
 
  if (window === window.top) {
    isCollectionPaused().then((paused) => {
      if (paused) {
        //console.log("[PAI Tracker] Collezione temporaneamente disabilitata");
        return;
      }

      Promise.all([
        fetchUserId(), 
        getVisitIdCached(), 
        fetchCookies(location.href), 
        hashUrlParameters(location.href),
        hashUrlParameters(document.referrer)
      ])
        .then(([clientId, visitId, cookies, hashedUrl, hashedReferer]) => {
          const siteLog = {
            clientId,
            url: hashedUrl,
            referer: hashedReferer,
            timestamp: new Date().toISOString(),
            cookies,
            visitId
          };

          try {
            const event = new CustomEvent("__pai_site_event", { detail: siteLog });
            window.dispatchEvent(event);
          } catch (err) {
            console.warn("Errore dispatch site event:", err);
          }
        });
    });
  }
})();


//  Funzione per controllare se la collezione è in pausa

function isCollectionPaused() {
  return new Promise((resolve) => {
    function handleResponse(event) {
      if (event.source !== window) return;
      if (event.data?.type === "pai-collection-paused-response") {
        window.removeEventListener("message", handleResponse);
        resolve(event.data.paused);
      }
    }
    window.addEventListener("message", handleResponse);
    window.postMessage({ type: "pai-collection-paused-request" }, "*");
  });
}
