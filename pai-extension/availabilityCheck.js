// controllo disponibilità delle privacy sandbox
(() => {
  const checks = [
    { elementType: "SharedStorage", funcNames: ["append","get","set","clear","delete","batchUpdate","createWorklet"] },
    { elementType: "SharedStorageWorklet", funcNames: ["addModule"] },
    { elementType: "Navigator", funcNames: ["joinAdInterestGroup","updateAdInterestGroups","leaveAdInterestGroup","runAdAuction"] },
    { elementType: "Document", funcNames: ["browsingTopics","requestStorageAccess","requestStorageAccessFor","hasPrivateToken","hasRedemptionRecord"] },
    { elementType: "CredentialsContainer", funcNames: ["get"] }
  ];

  const result = {};
  checks.forEach(({ elementType, funcNames }) => {
    let obj = null;
    switch (elementType) {
      case "Navigator": obj = navigator; break;
      case "Document": obj = document; break;
      case "SharedStorage": obj = window.SharedStorage ? window.SharedStorage.prototype : null; break;
      case "SharedStorageWorklet": obj = window.SharedStorageWorklet ? window.SharedStorageWorklet.prototype : null; break;
      case "CredentialsContainer": obj = window.CredentialsContainer ? window.CredentialsContainer.prototype : null; break;
      default: obj = null;
    }
    funcNames.forEach(fn => {
      result[`${elementType}.${fn}`] = obj && typeof obj[fn] === 'function';
    });
  });

  chrome.runtime.sendMessage({
    type: 'privacySandboxAvailability',
    data: result
  });
  //console.log('Privacy Sandbox functions availability:', result);
})();