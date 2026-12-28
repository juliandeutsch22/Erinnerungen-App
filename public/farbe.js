// farbe.js — der Grund der Seite und die Leiste ganz oben am Telefon.
//
// Beide folgen der Wahl in Stoa („Hell", „Dunkel", „System"), nicht dem Gerät:
// sonst stünde bei „Hell" auf einem dunkel gestellten iPhone ein schwarzer Balken
// über der App. Läuft vor dem ersten Bild; später ruft der ThemeProvider
// `stoaFarbe` bei jedem Wechsel. Eigene Datei, weil die Inhaltsregel keine
// Skripte in der Seite erlaubt.
(function () {
  function setze(dunkel) {
    var farbe = dunkel ? '#0C1C20' : '#FFFFFF';
    var html = document.documentElement;
    html.style.backgroundColor = farbe;
    html.style.colorScheme = dunkel ? 'dark' : 'light';
    var leiste = document.querySelector('meta[name="theme-color"]');
    if (leiste) leiste.setAttribute('content', farbe);
  }
  window.stoaFarbe = setze;
  var wahl;
  try {
    wahl = JSON.parse(localStorage.getItem('stille.settings') || '{}').state.themePref;
  } catch (e) {
    wahl = 'system';
  }
  setze(wahl === 'dark' || (wahl !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches));
})();
