// Sin sintaxis moderna: avisa si el navegador o el WebView de la tele es demasiado antiguo.
setTimeout(function () {
  if (window.__nemoReady) return;
  document.getElementById('view').innerHTML = '<h1>Hay que actualizar</h1><p>Este dispositivo usa un navegador demasiado antiguo para Nemo. En Android TV, actualiza «Android System WebView» desde Google Play y vuelve a abrir la app.</p>';
}, 8000);

// Lo que le falta al WebView de 2020 (Chrome 80 a 91), habitual en teles y móviles sin actualizar.
(function () {
  function put(o, n, f) { if (!o[n]) Object.defineProperty(o, n, { value: f, writable: true, configurable: true }); }
  [Element.prototype, Document.prototype, DocumentFragment.prototype].forEach(function (p) {
    put(p, 'replaceChildren', function () { while (this.lastChild) this.removeChild(this.lastChild); this.append.apply(this, arguments); });
  });
  function at(i) { i = Math.trunc(i) || 0; return this[i < 0 ? this.length + i : i]; }
  put(Array.prototype, 'at', at); put(String.prototype, 'at', at);
  put(String.prototype, 'replaceAll', function (a, b) { return a instanceof RegExp ? this.replace(a, b) : this.split(a).join(typeof b === 'function' ? b(a) : b); });
  // Sin separación entre elementos en fila (Chrome 84), la ponen los estilos con esta clase.
  var d = document.createElement('div'); d.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute'; d.innerHTML = '<i></i><i></i>';
  document.documentElement.appendChild(d); if (d.scrollHeight !== 1) document.documentElement.classList.add('nogap'); d.remove();
})();
