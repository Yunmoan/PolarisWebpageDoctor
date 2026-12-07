if (window.parent !== window) {
  window.parent.postMessage('website-doctor-frame', window.location.protocol + '//' + window.location.host);
}
