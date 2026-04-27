// Crea il banner anche se il buffer non è popolato
function waitForBufferAndShowBanner() {
  if (Array.isArray(window.__paiLogBuffer) && window.__paiLogBuffer.length >= 0) {
    if (typeof window.__paiInjectBanner === "function") {
      window.__paiInjectBanner();
    }
  } else {
    // Aspetta mezzo secondo e riprova
    setTimeout(waitForBufferAndShowBanner, 500);
  }
}

// Avvia il ciclo
waitForBufferAndShowBanner();
