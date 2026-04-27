// Ascolta eventi di log sito e invia al background
window.addEventListener("__pai_site_event", (event) => {
  const siteLog = event.detail;
  if (!siteLog) return;
  chrome.runtime.sendMessage({
    type: "LOG_SITE_VISIT",
    payload: siteLog
  });
});
(() => {
  const injectedScript = document.createElement("script");
  injectedScript.src = chrome.runtime.getURL("injected.js");
  injectedScript.onload = function () { this.remove(); };
  (document.head || document.documentElement).appendChild(injectedScript);

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === "SHOW_BANNER") {
      const bannerScript = document.createElement("script");
      bannerScript.src = chrome.runtime.getURL("banner.js");
      bannerScript.onload = () => {
        bannerScript.remove();

        const callBannerScript = document.createElement("script");
        callBannerScript.src = chrome.runtime.getURL("callBanner.js");
        callBannerScript.onload = () => callBannerScript.remove();
        (document.head || document.documentElement).appendChild(callBannerScript);
      };
      (document.head || document.documentElement).appendChild(bannerScript);
    }
  });
})();

window.addEventListener("__pai_log_event", (event) => {
  const log = event.detail;
  if (!log) return;

  chrome.runtime.sendMessage({
    type: "LOG_API_CALL",
    payload: log
  });
});

// UserId bridge
window.addEventListener("message", async (event) => {
  if (event.source !== window) return;

  if (event.data?.type === "pai-userid-request") {
    try {
      chrome.runtime.sendMessage({ type: "getUserId" }, (response) => {
        if (chrome.runtime.lastError) {
          if (chrome.runtime.lastError.message.includes('Extension context invalidated')) {
            console.warn('Context invalidated, messaggio ignorato');
            return;
          }
          console.error('Errore chrome.runtime.sendMessage:', chrome.runtime.lastError);
          return;
        }
        window.postMessage({
          type: "pai-userid-response",
          userid: response.userid
        }, "*");
      });
    } catch (err) {
      console.error('Eccezione in sendMessage:', err);
    }
  }
});

// User level bridge
window.addEventListener("message", (event) => {
  if (event.source !== window) return;

  if (event.data?.type === "pai-get-user-level") {
    chrome.runtime.sendMessage({ type: "getUserLevel" }, (response) => {
      if (chrome.runtime.lastError) {
        if (chrome.runtime.lastError.message.includes('Extension context invalidated')) {
          console.warn('Context invalidated, messaggio ignorato');
          return;
        }
        console.error('Errore chrome.runtime.sendMessage:', chrome.runtime.lastError);
        return;
      }
      window.postMessage({
        type: "pai-user-level-response",
        userLevel: response?.userLevel
      }, "*");
    });
  }

  if (event.data?.type === "pai-set-user-level") {
    const level = event.data.userLevel;
    chrome.runtime.sendMessage({ type: "setUserLevel", level }, (response) => {
      if (chrome.runtime.lastError) {
        if (chrome.runtime.lastError.message.includes('Extension context invalidated')) {
          console.warn('Context invalidated, messaggio ignorato');
          return;
        }
        console.error('Errore chrome.runtime.sendMessage:', chrome.runtime.lastError);
        return;
      }
      if (response?.success) {
        window.postMessage({
          type: "pai-user-level-response",
          userLevel: level
        }, "*");
      }
    });
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.userLevel) {
    const newLevel = changes.userLevel.newValue;
    window.postMessage({
      type: "pai-user-level-response",
      userLevel: newLevel
    }, "*");
    // Aggiorna subito il summary in tutte le tab
    if (window.__paiUpdateBannerSummary) window.__paiUpdateBannerSummary();
  }
});
window.addEventListener("message", (event) => {
  if (!event.data) return;

  // richiesta cookie dall’injected
  if (event.data.type === "pai-cookies-request") {
    const url = event.data.url;
    chrome.runtime.sendMessage({ type: "pai-cookies-request", url }, (response) => {
      window.postMessage(
        { type: "pai-cookies-response", cookies: response.cookies },
        "*"
      );
    });
  }
});

// listener per la pausa
window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  if (event.data?.type === "pai-pause-collection") {
    chrome.runtime.sendMessage({
      type: "PAUSE_COLLECTION",
      durationMinutes: event.data.durationMinutes
    });
  }
});
// controlla se è in pausa 
window.addEventListener("message", (event) => {
  if (!event.data) return;

  if (event.data.type === "pai-collection-paused-request") {
    chrome.storage.local.get("collectionPausedUntil", (data) => {
      const pausedUntil = data.collectionPausedUntil || 0;
      const now = Date.now();
      //console.log("[PAI Tracker] Controllo stato pausa collezione:", pausedUntil, now);
      const paused = pausedUntil && now < parseInt(pausedUntil, 10) ;

      window.postMessage({ type: "pai-collection-paused-response", paused }, "*");
    }); 
  }
});


// Bridge per il get e update di visitId
window.addEventListener("message", (event) => {
  if (event.source !== window || !event.data) return;
  if (event.data.type === "pai-getupdate-visitid") {
    chrome.runtime.sendMessage({ type: "getAndUpdateVisitId" }, (response) => {
      window.postMessage({
        type: "pai-visitid-response",
        visitId: response?.visitId || null
      }, "*");
    });
  }
});

// Handler per aprire explanation.html
window.addEventListener("message", (event) => {
  if (event.source !== window || !event.data) return;
  if (event.data.type === "pai-open-explanation") {
    // Invia messaggio al background script per aprire explanation.html
    chrome.runtime.sendMessage({
      type: "OPEN_EXPLANATION",
      category: event.data.category
    });
  }
});




