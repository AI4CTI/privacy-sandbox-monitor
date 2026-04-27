(() => {
  if (window.__paiBannerInjected) return;
  window.__paiBannerInjected = true;

  // Trusted Types policy globale
  let trustedPolicy = null;
  if (window.trustedTypes) {
    trustedPolicy = window.trustedTypes.createPolicy('pai-policy', {
      createHTML: (input) => input
    });
  }

  // stato pausa
  window.__pause = false;


  const pauseSVG = `<svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="10" fill="#ff6b6b"/>
    <rect x="8" y="7" width="2" height="10" rx="1" fill="#fff"/>
    <rect x="14" y="7" width="2" height="10" rx="1" fill="#fff"/>
  </svg>`;

  
  const resumeSVG = `<svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="10" fill="#4CAF50"/>
    <polygon points="9,7 17,12 9,17" fill="#fff"/>
  </svg>`;

  // aggiorno lo stato di pausa
  async function updatePauseState() {
    function waitForResponse() {
      return new Promise(resolve => {
        function handler(event) {
          if (event.source !== window) return;
          if (event.data?.type === "pai-collection-paused-response") {
            window.removeEventListener("message", handler);
            resolve(Boolean(event.data.paused));
          }
        }
        window.addEventListener("message", handler);
        // Invio richiesta al content script / background
        window.postMessage({ type: "pai-collection-paused-request" }, "*");
      });
    }

    const paused = await waitForResponse();
    window.__pause = paused;   // aggiorna lo stato di pausa
    updateToggleIcon();        // aggiorna il bottone nel banner (resume)
  }

  // funzione per aggiornare l' icona
  function updateToggleIcon() {
    const toggleBtn = document.getElementById("__pai_toggle_pause");
    if (!toggleBtn) return;

    if (window.__pause) {
      if (trustedPolicy) {
        toggleBtn.innerHTML = trustedPolicy.createHTML(resumeSVG);
      } else {
        toggleBtn.innerHTML = resumeSVG;
      }
      toggleBtn.title = "Resume data collection now";
      toggleBtn.style.backgroundColor = "#4CAF50"; 
    } else {
      if (trustedPolicy) {
        toggleBtn.innerHTML = trustedPolicy.createHTML(pauseSVG);
      } else {
        toggleBtn.innerHTML = pauseSVG;
      }
      toggleBtn.title = "How long to pause data collection?";
      toggleBtn.style.backgroundColor = "#ff6b6b"; 
    }
  }

  // Aggiornamento icona in modo asincrono, con retry
  window.__paiUpdatePauseIconAsync = function () {
    const tryUpdate = () => {
      const btn = document.getElementById("__pai_toggle_pause");
      if (btn) {
        updateToggleIcon();
      } else {
        setTimeout(tryUpdate, 100);
      }
    };
    tryUpdate();
  };

  

// funzione che restituisce una spiegazione per beginners su una categoria specifica
function getBeginnerExplanation(category) {
  const explanations = {
    "Protected Audience API": "Shows you ads based on your interests without tracking.",
    "Attribution Reporting API": "Helps advertisers know if ads worked, without identifying you.",
    "Topics API": "Shares general topics you like, not personal info.",
    "Shared Storage API": "Lets websites store shared data privately.",
    "Private Aggregation API": "Only sends combined data, not personal details.",
    "Private State Tokens API": "Helps websites check if you're real without tracking.",
    "CHIPS API": "Keeps cookie data separated by website for privacy.",
    "Fenced Frames API": "Displays ads in safe, isolated areas.",
    "Federated Credential Management API": "Helps you log in using trusted identity providers.",
    "Related Website Sets API": "Lets trusted sites share limited data safely."
  };
  return explanations[category] || "Category explanation coming soon.";
}

// funzione che restituisce la lista di chiamanti delle privacy sandbox
function getPrivacySandboxCallersByCategory(logs, PS_APIS) {
  const categoryCallers = {};

  for (const [category] of Object.entries(PS_APIS)) {
    categoryCallers[category] = new Set();
  }

  for (const log of logs) {
    if (!log.caller) continue;
    const { api, description, args } = log;
    const fullFunc = description || api || "";
    const func = fullFunc.split(".").pop();
    let matchedCategory = null;

    // Stessa logica di categorizzazione usata in renderSummary
    if (func === "fetch" && args?.[1] && typeof args[1] === "object") {
      const init = args[1];
      const fetchFeaturesMap = {
        browsingTopics: "Topics API",
        attributionReporting: "Attribution Reporting API",
        privateToken: "Private State Tokens API",
        sharedStorageWritable: "Shared Storage API"
      };

      for (const [prop, category] of Object.entries(fetchFeaturesMap)) {
        if (prop in init) {
          matchedCategory = category;
          break;
        }
      }
    }

    if (!matchedCategory && func === "open" && args?.some(arg => typeof arg === "string" && arg.includes("attributionsrc"))) {
      matchedCategory = "Attribution Reporting API";
    }

    if (!matchedCategory) {
      for (const [category, methods] of Object.entries(PS_APIS)) {
        for (const method of methods) {
          if (api === method || fullFunc === method) {
            matchedCategory = category;
            break;
          }
        }
        if (matchedCategory) break;
      }
    }

    // Se non trovato nelle categorie principali, usa fallback
    if (!matchedCategory) {
      const element = api?.split(".")[0] || "Other";
      matchedCategory = element;
      if (!categoryCallers[element]) {
        categoryCallers[element] = new Set();
      }
    }

    // Aggiungi i caller alla categoria trovata
    if (matchedCategory && categoryCallers[matchedCategory]) {
      if (Array.isArray(log.caller)) {
        log.caller.forEach(caller => {
          if (caller && typeof caller === "string") categoryCallers[matchedCategory].add(caller);
        });
      } else if (typeof log.caller === "string") {
        categoryCallers[matchedCategory].add(log.caller);
      }
    }
  }

  // Converte i Set in array
  for (const cat in categoryCallers) {
    categoryCallers[cat] = Array.from(categoryCallers[cat]);
  }

  return categoryCallers;
}

// summary diverso a seconda se l' utente è beginner o expert
function renderSummary(logs, list, userLevel = window.__paiGetUserLevel()) {
  const summary = {};

  //console.log("Rendering summary with logs:", logs, "and user level:", userLevel);

  const PS_APIS = {
    "Protected Audience API": [
      "Navigator.joinAdInterestGroup",
      "Navigator.runAdAuction",
      "Navigator.updateAdInterestGroups",
      "Navigator.leaveAdInterestGroup",
    ],
    "Attribution Reporting API": [
      "window.open",
    ],
    "Topics API": [
      "Document.browsingTopics",
    ],
    "Shared Storage API": [
      "SharedStorage.set",
      "SharedStorage.get",
      "SharedStorage.append",
      "SharedStorage.clear",
      "SharedStorage.delete",
      "SharedStorage.batchUpdate",
      "SharedStorage.createWorklet",
      "SharedStorageWorklet.addModule"
    ],
    "Private Aggregation API": [
      "PrivateAggregation.sendHistogramReport"
    ],
    "Private State Tokens API": [
      "Document.hasPrivateToken",
      "Document.hasRedemptionRecord"
    ],
    "CHIPS API": [
      "Document.cookie"
    ],
    "Fenced Frames API": [
      "document.createElement('fencedframe')"
    ],
    "Federated Credential Management API": [
      "navigator.credentials.get",
      "CredentialsContainer.get"
    ],
    "Related Website Sets API": [
      "Document.requestStorageAccessFor"
    ]
  };

  for (const log of logs) {
    const { api, description, args } = log;
    const fullFunc = description || api || "";
    const func = fullFunc.split(".").pop();
    let matched = false;

    if (func === "fetch" && args?.[1] && typeof args[1] === "object") {
      const init = args[1];
      const fetchFeaturesMap = {
        browsingTopics: { category: "Topics API", fn: "browsingTopics" },
        attributionReporting: { category: "Attribution Reporting API", fn: "attributionReporting" },
        privateToken: { category: "Private State Tokens API", fn: "hasPrivateToken" },
        sharedStorageWritable: { category: "Shared Storage API", fn: "set" }
      };

      for (const [prop, { category, fn }] of Object.entries(fetchFeaturesMap)) {
        if (prop in init) {
          if (!summary[category]) summary[category] = {};
          summary[category][fn] = (summary[category][fn] || 0) + 1;
          matched = true;
        }
      }

      if (matched) continue;
    }

    if (func === "open" && args?.some(arg => typeof arg === "string" && arg.includes("attributionsrc"))) {
      const element = "Attribution Reporting API";
      const fn = "window.open (attributionsrc)";
      if (!summary[element]) summary[element] = {};
      summary[element][fn] = (summary[element][fn] || 0) + 1;
      continue;
    }

    for (const [category, methods] of Object.entries(PS_APIS)) {
      for (const method of methods) {
        if (api === method || fullFunc === method) {
          const fn = method;
          if (!summary[category]) summary[category] = {};
          summary[category][fn] = (summary[category][fn] || 0) + 1;
          matched = true;
          break;
        }
      }
      if (matched) break;
    }

    if (!matched) {
      const element = api?.split(".")[0] || "Other";
      const fallbackFn = api || fullFunc;
      if (!summary[element]) summary[element] = {};
      summary[element][fallbackFn] = (summary[element][fallbackFn] || 0) + 1;
    }
  }

  if (typeof trustedPolicy !== 'undefined' && trustedPolicy) {
    list.innerHTML = trustedPolicy.createHTML("");
  } else {
    list.innerHTML = "";
  }

  // Aggiungi bottone "More Info" centralizzato solo per beginner
  if (userLevel === "beginner") {
    const moreInfoContainer = document.createElement("div");
    moreInfoContainer.style.cssText = `
      text-align: center;
      margin: 0;
      padding: 0 0 4px 0;
      border-bottom: 1px solid rgba(255,255,255,0.15);
    `;

    const moreInfoButton = document.createElement("button");
    moreInfoButton.textContent = "More Info";
    moreInfoButton.style.cssText = `
      background: rgba(76, 175, 80, 0.8);
      color: white;
      border: none;
      border-radius: 6px;
      padding: 8px 16px;
      font-size: 14px;
      cursor: pointer;
      transition: all 0.2s ease;
    `;
    moreInfoButton.onmouseenter = () => {
      moreInfoButton.style.background = "rgba(76, 175, 80, 1)";
      moreInfoButton.style.transform = "scale(1.05)";
    };
    moreInfoButton.onmouseleave = () => {
      moreInfoButton.style.background = "rgba(76, 175, 80, 0.8)";
      moreInfoButton.style.transform = "scale(1)";
    };
    moreInfoButton.onclick = () => {
      // Invia messaggio al content script per aprire explanation.html
      window.postMessage({ 
        type: "pai-open-explanation", 
        category: "general" 
      }, "*");
    };

    moreInfoContainer.appendChild(moreInfoButton);
    list.appendChild(moreInfoContainer);
  }

  Object.entries(summary).forEach(([category, functions]) => {
    const total = Object.values(functions).reduce((sum, count) => sum + count, 0);
    const container = document.createElement("div");
    container.style.margin = "8px 0";

    if (userLevel === "beginner") {
      const details = document.createElement("details");
      details.open = false;

      const summaryTag = document.createElement("summary");
      summaryTag.style.cssText = `
        font-weight: bold;
        font-size: 16px;
        cursor: pointer;
        padding: 8px 0;
        list-style: none;
        border-bottom: 1px solid rgba(255,255,255,0.15);
        display: flex;
        justify-content: space-between;
        align-items: center;
      `;
      if (typeof trustedPolicy !== 'undefined' && trustedPolicy) {
        summaryTag.innerHTML = trustedPolicy.createHTML(`
          <span>${category}</span>
          <span style="font-size: 14px; background: rgba(255,255,255,0.1); padding: 2px 8px; border-radius: 8px;">
            ${total}
          </span>
        `);
      } else {
        if (typeof trustedPolicy !== 'undefined' && trustedPolicy) {
          summaryTag.innerHTML = trustedPolicy.createHTML(`
            <span>${category}</span>
            <span style="font-size: 14px; background: rgba(255,255,255,0.1); padding: 2px 8px; border-radius: 8px;">
              ${total}
            </span>
          `);
        } else {
          summaryTag.innerHTML = `
            <span>${category}</span>
            <span style="font-size: 14px; background: rgba(255,255,255,0.1); padding: 2px 8px; border-radius: 8px;">
              ${total}
            </span>
          `;
        }
      }

      const explanation = document.createElement("div");
      explanation.style.cssText = `padding: 8px 0; font-size: 14px; font-style: italic; color: #ccc;`;
      explanation.textContent = getBeginnerExplanation(category);

      const groupContent = document.createElement("div");
      groupContent.style.cssText = `padding: 8px 0 0 8px;`;
      /*
      // Lista delle funzioni chiamate
      Object.entries(functions)
        .sort((a, b) => b[1] - a[1])
        .forEach(([funcName, count]) => {
          const row = document.createElement("div");
          row.style.padding = "2px 0";
          if (typeof trustedPolicy !== 'undefined' && trustedPolicy) {
            row.innerHTML = trustedPolicy.createHTML(`<code style="font-weight:bold;">${funcName}</code>: ${count}`);
          } else {
            row.innerHTML = `<code style="font-weight:bold;">${funcName}</code>: ${count}`;
          }
          groupContent.appendChild(row);
        });*/

      // Recupera i callers separati per categoria
      const categoryCallers = getPrivacySandboxCallersByCategory(logs, PS_APIS);
      const callers = categoryCallers[category] || [];

      if (callers.length > 0) {
        const callersDetails = document.createElement("details");
        callersDetails.style.padding = "4px 0 0 8px";

        const callersSummary = document.createElement("summary");
        callersSummary.textContent = `${callers.length} callers`;
        callersSummary.style.cursor = "pointer";
        callersSummary.style.fontStyle = "italic";
        callersSummary.style.fontSize = "13px";

        const callersList = document.createElement("ul");
        callersList.style.fontSize = "13px";
        callersList.style.paddingLeft = "18px";
        callers.forEach(caller => {
          const li = document.createElement("li");
          li.textContent = caller;
          callersList.appendChild(li);
        });

        callersDetails.appendChild(callersSummary);
        callersDetails.appendChild(callersList);
        groupContent.appendChild(callersDetails);
      }

      details.appendChild(summaryTag);
      details.appendChild(explanation);
      details.appendChild(groupContent);
      container.appendChild(details);
    } else if (userLevel === "intermediate") {
      const heading = document.createElement("div");
      heading.style.cssText = `
        font-weight: bold;
        font-size: 16px;
        margin-bottom: 6px;
        border-bottom: 1px solid rgba(255,255,255,0.15);
        padding-bottom: 4px;
        display: flex;
        justify-content: space-between;
      `;
      heading.innerHTML = `
        <span>${category}</span>
        <span style="font-size: 14px; background: rgba(255,255,255,0.1); padding: 2px 8px; border-radius: 8px;">
          ${total}
        </span>
      `;
      container.appendChild(heading);
    } else if (userLevel === "expert") {
      // Contenitore collapsibile
      const details = document.createElement("details");
      details.style.margin = "8px 0";
      details.style.padding = "0";
      details.style.border = "none";
      details.style.background = "transparent";
      details.open = false; // di base chiuso

      // Intestazione della sezione
      const summaryTag = document.createElement("summary");
      summaryTag.style.cssText = `
        font-weight: bold;
        font-size: 16px;
        cursor: pointer;
        padding: 8px 0;
        list-style: none;
        border-bottom: 1px solid rgba(255,255,255,0.15);
        display: flex;
        justify-content: space-between;
        align-items: center;
      `;

     if (trustedPolicy) {
  summaryTag.innerHTML = trustedPolicy.createHTML(`
    <span>${category}</span>
    <span style="font-size: 14px; background: rgba(255,255,255,0.1); padding: 2px 8px; border-radius: 8px;">
      ${total}
    </span>
  `);
} else {
  // This else block is for environments where Trusted Types isn't enabled.
  // This approach is not recommended but keeps the code working in some scenarios.
  // The best practice is to always use a policy or createElement.
  summaryTag.innerHTML = `
    <span>${category}</span>
    <span style="font-size: 14px; background: rgba(255,255,255,0.1); padding: 2px 8px; border-radius: 8px;">
      ${total}
    </span>
  `;
}

      // Contenuto della sezione
      const groupContent = document.createElement("div");
      groupContent.style.cssText = `
        padding: 8px 0 0 8px;
      `;

      Object.entries(functions)
        .sort((a, b) => b[1] - a[1])
        .forEach(([funcName, count]) => {
          const row = document.createElement("div");
          row.style.padding = "2px 0";
          if (typeof trustedPolicy !== 'undefined' && trustedPolicy) {
            row.innerHTML = trustedPolicy.createHTML(`<code style="font-weight:bold;">${funcName}</code>: ${count}`);
          } else {
            row.innerHTML = `<code style="font-weight:bold;">${funcName}</code>: ${count}`;
          }
          groupContent.appendChild(row);
        });

      // Recupera i callers separati per categoria
      const categoryCallers = getPrivacySandboxCallersByCategory(logs, PS_APIS);
      const callers = categoryCallers[category] || [];

      if (callers.length > 0) {
        const callersDetails = document.createElement("details");
        callersDetails.style.padding = "4px 0 0 8px";

        const callersSummary = document.createElement("summary");
        callersSummary.textContent = `${callers.length} callers`;
        callersSummary.style.cursor = "pointer";
        callersSummary.style.fontStyle = "italic";
        callersSummary.style.fontSize = "13px";

        const callersList = document.createElement("ul");
        callersList.style.fontSize = "13px";
        callersList.style.paddingLeft = "18px";
        callers.forEach(caller => {
          const li = document.createElement("li");
          li.textContent = caller;
          callersList.appendChild(li);
        });

        callersDetails.appendChild(callersSummary);
        callersDetails.appendChild(callersList);
        groupContent.appendChild(callersDetails);
      }
      details.appendChild(summaryTag);
      details.appendChild(groupContent);
      list.appendChild(details);
    }

    list.appendChild(container);
  });
}

function createBanner() {
  if (window.top !== window.self) {
    // Sei dentro un iframe, non creare banner
    return;
  }

  const existing = document.getElementById("__pai_banner");
  if (existing) {
    existing.style.display = "flex";
    const list = document.getElementById("__pai_log_list");
    if (list) renderSummary(window.__paiLogBuffer, list);
    updateLogCountBadge();
    return;
  }

  const theme = localStorage.getItem("__pai_theme") || "dark";
  const isDark = theme === "dark";

  // === BANNER ===
  const banner = document.createElement("div");
  banner.id = "__pai_banner";
  banner.dataset.theme = theme;
  banner.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    width: 600px;
    max-height: 800px;
    backdrop-filter: blur(20px) saturate(180%);
    -webkit-backdrop-filter: blur(20px) saturate(180%);
    border-radius: 20px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 15px 40px rgba(0,0,0,0.6);
    font-family: 'Segoe UI', sans-serif;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    z-index: 2147483647;
    transform: translateY(-20px);
    opacity: 0;
    animation: slideIn 0.5s ease-out forwards;
    cursor: move;
  `;

  applyTheme(banner, theme);

  const styleSheet = document.createElement("style");
  styleSheet.textContent = `
    @keyframes slideIn {
      to { transform: translateY(0); opacity: 1; }
    }
    #__pai_log_list::-webkit-scrollbar {
      width: 8px;
    }
    #__pai_log_list::-webkit-scrollbar-thumb {
      background: rgba(255,255,255,0.15);
      border-radius: 4px;
    }
    [data-theme="light"] {
      background: rgba(255,255,255,0.8) !important;
      color: #111 !important;
    }
    [data-theme="light"] #__pai_log_list {
      color: #111 !important;
    }
    [data-theme="light"] button svg {
      color: #111 !important;
    }
  `;
  document.head.appendChild(styleSheet);

  // === DRAGGABLE ===
  makeDraggable(banner);

  // === HEADER ===
  const header = document.createElement("div");
  header.style.cssText = `
    padding: 14px 18px;
    background: rgba(0,0,0,0.3);
    border-bottom: 1px solid rgba(255,255,255,0.08);
    display: flex;
    justify-content: space-between;
    align-items: center;
  `;

  const title = document.createElement("div");
  title.style.cssText = `display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 20px;`;

  let trustedPolicy;
  try {
    trustedPolicy = trustedTypes.createPolicy("pai_policy", {
      createHTML: input => input // sanifica se dinamico
    });
  } catch (e) {
    // Se già esiste, ignora l'errore
    trustedPolicy = trustedTypes?.pai_policy;
  }

  if (trustedPolicy) {
    title.innerHTML = trustedPolicy.createHTML(`
      Privacy Sandbox Monitor 
      <span id="__pai_log_count" style="background:#ff4d4d;color:#fff;padding:2px 6px;border-radius:8px;font-size:14px;">0</span>
    `);
  } else {
    title.innerHTML = `
      Privacy Sandbox Monitor 
      <span id="__pai_log_count" style="background:#ff4d4d;color:#fff;padding:2px 6px;border-radius:8px;font-size:14px;">0</span>
    `;
  }

  const buttonGroup = document.createElement("div");
  buttonGroup.style.cssText = `display: flex; gap: 14px;`;

  const makeIconBtn = (svg, title, onClick, color = "#fff") => {
    const btn = document.createElement("button");
    if (trustedPolicy) {
      btn.innerHTML = trustedPolicy.createHTML(svg.replace(/currentColor/g, color));
    } else {
      btn.innerHTML = svg.replace(/currentColor/g, color);
    }
    btn.title = title;
    btn.onclick = onClick;
    btn.style.cssText = `
      background: rgba(255,255,255,0.05);
      border: none;
      border-radius: 8px;
      padding: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.2s ease;
    `;
    btn.onmouseenter = () => {
      btn.style.transform = "scale(1.15)";
      btn.style.background = "rgba(255,255,255,0.15)";
    };
    btn.onmouseleave = () => {
      btn.style.transform = "scale(1)";
      btn.style.background = "rgba(255,255,255,0.05)";
    };
    return btn;
  };

  const broomSVG = `<svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24"><path d="M20.6 14.5l-6.3-6.3-1.8 1.8-5-5L5 6.5l5 5-1.8 1.8 6.3 6.3 6.1-6.1z"/></svg>`;
  const csvSVG = `<svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24"><path d="M19 2H8c-1.1 0-2 .9-2 2v4h2V4h11v16H8v-4H6v4c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM2 12l3.5-3v2h4v2h-4v2L2 12z"/></svg>`;
  const closeSVG = `<svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24"><path stroke="currentColor" stroke-width="2" d="M6 6l12 12M6 18L18 6"/></svg>`;
  const themeSVG = `<svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2a1 1 0 0 0-1 1v1a9 9 0 1 0 9 9h1a1 1 0 1 0 0-2h-1a9.001 9.001 0 0 0-8-8V3a1 1 0 0 0-1-1z"/></svg>`;

  const clearBtn = makeIconBtn(broomSVG, "Clear Log", () => {
    window.__paiLogBuffer = [];
    window.__paiUpdateBannerSummary();
    updateLogCountBadge();
  }, "#f0c420");

  const exportBtn = makeIconBtn(csvSVG, "Export CSV", () => {
    exportLogAsCSV(window.__paiLogBuffer);
  }, "#00e5ff");

  const themeBtn = makeIconBtn(themeSVG, "Toggle Dark/Light Mode", () => {
    const current = banner.dataset.theme;
    const next = current === "dark" ? "light" : "dark";
    banner.dataset.theme = next;
    applyTheme(banner, next);
    localStorage.setItem("__pai_theme", next);
  });

  const closeBtn = makeIconBtn(closeSVG, "Close", () => {
    const b = document.getElementById("__pai_banner");
    if (b) b.style.display = "none";
  });

  const levelSelect = document.createElement("select");
  levelSelect.title = "Set User Level";
  levelSelect.style.cssText = `
    background: #222; /* sfondo scuro */
    border: none;
    border-radius: 8px;
    padding: 6px 10px;
    color: #fff; /* testo bianco */
    cursor: pointer;
    font-weight: bold;
  `;

  // Aggiungi le opzioni
  ["beginner", "expert"].forEach(level => { // ho cancellato intermediate utilizziamo solo due livelli
    const option = document.createElement("option");
    option.value = level;
    option.textContent = level.charAt(0).toUpperCase() + level.slice(1);
    levelSelect.appendChild(option);
  });

  // Disabilita il select finché non ricevi il valore
  levelSelect.disabled = true;
  window.postMessage({ type: "pai-get-user-level" }, "*");
  // Ascolta la risposta con il livello
  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (event.data?.type === "pai-user-level-response") {
      levelSelect.value = event.data.userLevel;
      levelSelect.disabled = false; // abilita dopo aver ricevuto il valore
      if (window.__paiUpdateBannerSummary) window.__paiUpdateBannerSummary();
    }
  });

  // Quando cambia il livello, invia il nuovo livello al content script
  levelSelect.addEventListener("change", () => {
    const selectedLevel = levelSelect.value;
    window.postMessage({ type: "pai-set-user-level", userLevel: selectedLevel }, "*");
    window.__paiUpdateBannerSummary(); // aggiorna il contenuto del banner
  });

  // Ascolta modifiche da altre tab
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.userLevel) {
        const newLevel = changes.userLevel.newValue;
        levelSelect.value = newLevel;
        //console.log("Livello utente aggiornato da un'altra tab:", newLevel);
        window.__paiUpdateBannerSummary(); // aggiorna il contenuto del banner
      }
      if (area === "local" && changes.__pai_collectionPaused !== undefined) {
        window.__pause = changes.__pai_collectionPaused.newValue;
        window.__paiUpdatePauseIconAsync(); // aggiorna il bottone in tutte le tab
      }
    });
  }

  window.__paiGetUserLevel = () => levelSelect.value;
  //console.log("User level function set to:", window.__paiGetUserLevel());

  // creazione del bottone pause / resume
  const toggleBtn = makeIconBtn(
    pauseSVG,
    "How long to pause data collection?",
    () => {
      // Aggiornamento ottimistico immediato
      window.__pause = !window.__pause;
      updateToggleIcon();
      if (!window.__pause) {
        window.postMessage({ type: "pai-pause-collection", durationMinutes: 0 }, "*");
      } else {
        const input = prompt("How many minutes to pause data collection?", "5");
        if (input === null) {
          // Se annullato, ripristina lo stato
          window.__pause = false;
          updateToggleIcon();
          alert("Operation canceled.");
          return;
        }
        const cleanInput = input.trim();
        if (!/^\d+$/.test(cleanInput)) {
          window.__pause = false;
          updateToggleIcon();
          alert("Please enter numbers only (no letters or special characters).");
          return;
        }
        const minutes = parseInt(cleanInput, 10);
        if (minutes <= 0) {
          window.__pause = false;
          updateToggleIcon();
          alert("Please enter a number greater than zero.");
          return;
        }
        if (minutes > 1440) { // limite massimo 24 ore
          window.__pause = false;
          updateToggleIcon();
          alert("Maximum pause is 1440 minutes (24 hours).");
          return;
        }
        window.postMessage({ type: "pai-pause-collection", durationMinutes: minutes }, "*");
      }
      // Quando arriva la risposta reale, lo stato viene corretto
    },
    "#ff6b6b"
  );
  toggleBtn.id = "__pai_toggle_pause"; // serve per updateToggleIcon

  // ascolto le risposte da altre tab
  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (event.data?.type === "pai-collection-paused-response") {
      window.__pause = event.data.paused;
      updateToggleIcon();
    }
  });

  // Ordine bottoni: level -> toggle -> clear -> export -> theme -> close
  buttonGroup.appendChild(levelSelect);
  buttonGroup.appendChild(toggleBtn);
  buttonGroup.appendChild(clearBtn);
  buttonGroup.appendChild(exportBtn);
  buttonGroup.appendChild(themeBtn);
  buttonGroup.appendChild(closeBtn);

  // Header & container
  header.append(title, buttonGroup);
  banner.appendChild(header);

  const list = document.createElement("div");
  list.id = "__pai_log_list";
  list.style.cssText = `
    flex: 1;
    overflow-y: auto;
    padding: 14px 18px;
    line-height: 1.5em;
  `;
  banner.appendChild(list);

  document.body.appendChild(banner);
  renderSummary(window.__paiLogBuffer, list, window.__paiGetUserLevel());
  updateLogCountBadge();

  // Imposta icona coerente allo stato iniziale
  updateToggleIcon();
}


function applyTheme(banner, theme) {
  if (theme === "light") {
    banner.style.background = "rgba(255,255,255,0.85)";
    banner.style.color = "#111";
  } else {
    banner.style.background = "rgba(25,25,25,0.6)";
    banner.style.color = "#f5f5f5";
  }
}


function updateLogCountBadge() {
  const badge = document.getElementById("__pai_log_count");
  if (badge) badge.textContent = window.__paiLogBuffer?.length || 0;
}


function makeDraggable(el) {
  let isDown = false, offsetX = 0, offsetY = 0;

  el.addEventListener("mousedown", e => {
    isDown = true;
    offsetX = e.clientX - el.offsetLeft;
    offsetY = e.clientY - el.offsetTop;
    document.body.style.userSelect = "none";
  });

  document.addEventListener("mousemove", e => {
    if (!isDown) return;
    el.style.left = `${e.clientX - offsetX}px`;
    el.style.top = `${e.clientY - offsetY}px`;
    el.style.right = "auto";
  });

  document.addEventListener("mouseup", () => {
    isDown = false;
    document.body.style.userSelect = "";
  });
}

function exportLogAsCSV(logs) {
  if (!logs || !logs.length) return;

  const header = Object.keys(logs[0]);
  const rows = logs.map(log =>
    header.map(k => JSON.stringify(log[k] ?? "")).join(",")
  );

  const csvContent = [header.join(","), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  // Costruzione nome file
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const domain = location.hostname.replace(/\./g, "_"); // es. www.example.com → www_example_com

  const filename = `pai-log_timestamp_${domain}_${yyyy}_${mm}_${dd}.csv`;

  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// inizializzo lo stato di pausa
updatePauseState();
window.__paiInjectBanner = createBanner;
window.__paiUpdateBannerSummary = function () {
  const tryUpdate = () => {
    const list = document.getElementById("__pai_log_list");
    if (list) {
      renderSummary(window.__paiLogBuffer, list, window.__paiGetUserLevel());
    } else {
      setTimeout(tryUpdate, 100);
    }
  };
  tryUpdate();
};

// Aggiorna lo stato pausa quando la tab diventa attiva

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    updatePauseState();
    window.__paiUpdatePauseIconAsync();
  }
});

})();
