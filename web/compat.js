// Sin sintaxis moderna: avisa si el navegador o el WebView de la tele es demasiado antiguo.
setTimeout(function () {
  if (window.__nemoReady) return;
  document.getElementById('view').innerHTML = '<h1>Hay que actualizar</h1><p>Este dispositivo usa un navegador demasiado antiguo para Nemo. En Android TV, actualiza «Android System WebView» desde Google Play y vuelve a abrir la app.</p>';
}, 8000);
