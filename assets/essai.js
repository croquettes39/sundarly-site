// Version d'essai « abonnement » : bandeau, styles et boutons de démonstration
(function () {
  var st = document.createElement("style");
  st.textContent = ".ab-bande{background:#1f1f2e;color:#fff;text-align:center;padding:9px 14px;font-size:14px;font-weight:600}.ab-bande a{color:#fff;text-decoration:underline}.ab-zone{display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin:22px 0}.ab-zone button{font:inherit;font-weight:600;padding:10px 18px;border-radius:999px;border:1.5px solid var(--rose);background:#fff;color:var(--rose);cursor:pointer}.ab-zone button[aria-pressed=true]{background:var(--rose);color:#fff}.ab-grille{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:18px}.ab-fort{border:2px solid var(--rose)}.ab-prix{margin:10px 0}.ab-prix b{font-size:34px;color:var(--rose);white-space:nowrap}.ab-llc{margin:22px 0 10px;padding:16px 18px;border-radius:14px;background:var(--rose-pale)}.ab-paiement{margin:14px 0;padding:14px;border-radius:12px;background:var(--rose-pale);font-size:14px}.ab-paiement p{margin:6px 0 2px}.ab-paiement ul{margin:0 0 8px;padding-left:18px}.ab-ok ol{padding-left:20px;display:grid;gap:8px;margin:14px 0}.ab-gros{font-size:28px;color:var(--rose)}.ab-moyen{display:flex;gap:12px;align-items:center;padding:14px 0;border-bottom:1px solid #eee;flex-wrap:wrap}.ab-moyen input{width:20px;height:20px;accent-color:#D81B60}.ab-moyen>span{flex:1 1 200px}.ab-moyen small{display:block;color:#666}#f-moyens .champ{margin-top:16px}.ab-ligne{display:flex;gap:10px;flex-wrap:wrap}.ab-ligne input{font:inherit;padding:11px;border:1px solid #bbb;border-radius:10px;flex:1 1 160px;min-width:0}.ab-demande{display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;align-items:center}.ab-code{margin:14px 0}.ab-code summary{cursor:pointer;font-weight:600;color:var(--rose);margin-bottom:10px}";
  document.head.appendChild(st);
  var b = document.createElement("div"); b.className = "ab-bande"; b.innerHTML = 'Version d\'essai, rien n\'est enregistré. <a href="/essai">Toutes les pages</a>';
  document.body.insertBefore(b, document.body.firstChild);
  // Les pages qui écrivent vraiment dans la base sont remplacées par l'espace d'exemple
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (a && /(publier|compte|espace-hote|verification|reservations)(\.html|$|\?)/.test(a.getAttribute("href"))) { e.preventDefault(); location.href = "/essai-espace"; }
  }, true);
  function q(s, f) { document.querySelectorAll(s).forEach(f); }
  function dit(id, t) { var m = document.getElementById(id); m.className = "message ok"; m.textContent = t; }
  q("[data-zone]", function (x) { x.addEventListener("click", function () {
    var z = x.getAttribute("data-zone");
    q("[data-zone]", function (y) { y.setAttribute("aria-pressed", String(y === x)); });
    q(".ab-prix b", function (p) { p.textContent = p.getAttribute("data-" + z); });
  }); });
  q("[data-essai]", function (x) { var t = x.textContent; x.addEventListener("click", function (e) { e.preventDefault(); x.textContent = "Pas actif dans l'essai"; setTimeout(function () { x.textContent = t; }, 1800); }); });
  q("[data-rep]", function (x) { x.addEventListener("click", function () { dit("m-dem", x.getAttribute("data-rep")); }); });
  [["f-code", "m-code", "Code accepté (essai) : 12 mois gratuits, jusqu'au 1er janvier 2028."], ["f-moyens", "m-moyens", "Enregistré (essai)."]].forEach(function (f) { var e = document.getElementById(f[0]); if (e) e.addEventListener("submit", function (ev) { ev.preventDefault(); dit(f[1], f[2]); }); });
})();
