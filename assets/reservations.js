// Sundarly — mes réservations (voyageur et hôte)
(function () {
  "use strict";
  var A = window.SundarlyAuth, client = A.client;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var SYM = { EUR: "€", MAD: "DH", CHF: "CHF" };
  function prix(v, d) { return Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " " + (SYM[d] || d); }
  function j(d) { return new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }); }
  function etat(r) {
    if (r.statut === "annulee") return '<span class="badge badge-refus">Annulée</span>';
    if (!r.contrat_accepte_le) return '<span class="badge badge-cours">Contrat à accepter</span>';
    if (r.statut === "terminee") return '<span class="badge badge-ok">Séjour terminé</span>';
    return '<span class="badge badge-ok">Confirmée</span>';
  }
  // ---------- Paiement direct entre voyageur et propriétaire ----------
  var NOMS = { stripe: "Carte bancaire (Stripe)", paypal: "PayPal", payoneer: "Payoneer", especes: "Espèces à l'arrivée" };
  var PAYPAL_DEVISES = ["EUR", "USD", "CAD", "CHF", "MXN", "BRL"];
  function heure(d) { return new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
  function etatDirect(r) {
    if (r.statut === "annulee") return ["Annulée", "badge-refus"];
    if (r.statut === "demande") return [r.role === "hote" ? "À accepter" : "En attente de réponse", "badge-cours"];
    if (!r.contrat_accepte_le) return ["Contrat à signer", "badge-cours"];
    return [r.statut === "terminee" ? "Séjour terminé" : "Confirmée", "badge-ok"];
  }
  function payer(r) {
    var acompte = Math.floor(r.total * 20) / 100, h = "<strong>Payer le propriétaire</strong>";
    if (r.paye_direct_le) return "<strong>Paiement reçu par le propriétaire</strong>";
    if (r.moyen === "especes") return h + "<p>Vous payez " + prix(r.total, r.devise) + " en espèces à l'arrivée. Demandez un reçu.</p>";
    if (!r.compte) return h + "<p>Le propriétaire a changé ce moyen de paiement. Contactez-le avant de payer.</p>";
    if (r.moyen === "stripe") return h + "<p>Montant à indiquer : <b>" + prix(r.total, r.devise) + '</b></p><a class="btn" target="_blank" rel="noopener noreferrer" href="' + esc(r.compte + "?client_reference_id=" + r.id) + '">Payer par carte</a>';
    var lien = /^https:\/\/paypal\.me\//.test(r.compte);
    return h + "<p>Acompte maximum avant l'arrivée : <b>" + prix(acompte, r.devise) + "</b></p><p>Le reste se paie à l'arrivée. Demandez un reçu.</p>" +
      (lien ? '<a class="btn" target="_blank" rel="noopener noreferrer" href="' + esc(r.compte + (PAYPAL_DEVISES.indexOf(r.devise) >= 0 ? "/" + acompte + r.devise : "")) + '">Payer avec PayPal</a>'
        : "<p>" + esc(NOMS[r.moyen]) + ' : <b translate="no">' + esc(r.compte) + "</b></p>");
  }
  function carteDirecte(r) {
    var e = etatDirect(r), lien = "contrat.html?id=" + encodeURIComponent(r.id), voy = r.role === "voyageur", actions = "", bloc = "";
    var auj = new Date().toLocaleDateString("sv-SE"), signe = !!r.contrat_accepte_le;
    if (r.statut === "demande" && !voy) actions += '<button type="button" class="btn" data-fn="repondre_demande" data-oui="1">Accepter</button> <button type="button" class="pilule" data-fn="repondre_demande">Refuser</button>';
    if (r.statut === "confirmee" && voy && !signe) actions += '<a class="btn" href="' + lien + '">Signer le contrat</a> ';
    if (signe) actions += '<a class="pilule" href="' + lien + '">Voir le contrat</a> ';
    if (r.statut === "confirmee" && signe) {
      if (voy) bloc += payer(r);
      else { bloc += "<strong>" + (r.paye_direct_le ? "Paiement reçu" : "Le voyageur vous paie directement") + "</strong>"; if (!r.paye_direct_le) actions += '<button type="button" class="btn" data-fn="marquer_paye_direct">J\'ai reçu le paiement</button> '; }
      if (r.contact) bloc += "<p><span>" + (voy ? "Contact du propriétaire" : "Contact du voyageur") + '</span> : <span translate="no">' + esc(r.contact.telephone || "") + " · " + esc(r.contact.email || "") + "</span></p>";
    }
    if ((r.statut === "demande" && voy) || (r.statut === "confirmee" && r.arrivee >= auj)) actions += '<button type="button" class="pilule" data-fn="annuler_direct" data-sur="1">Annuler</button>';
    var delai = r.statut === "demande" ? r.reponse_limite : r.statut === "confirmee" && !signe ? r.contrat_limite : null;
    return '<article class="resa-carte" data-resa="' + esc(r.id) + '">' + (r.photo ? '<img src="' + esc(r.photo) + '" alt="" loading="lazy">' : "") +
      '<div><strong>' + esc(r.titre) + '</strong><p class="gris petit">' + esc(r.ville) + " · " + j(r.arrivee) + " → " + j(r.depart) + " · " + r.voyageurs + " voyageur(s)" +
      (r.autre ? " · " + (voy ? "hôte : " : "voyageur : ") + esc(r.autre) : "") + "</p>" +
      '<p><span class="badge ' + e[1] + '">' + e[0] + "</span> <strong>" + prix(r.total, r.devise) + "</strong> · <span>" + esc(NOMS[r.moyen] || "") + "</span></p>" +
      (delai ? '<p class="gris petit"><span>À faire avant le</span> ' + esc(heure(delai)) + "</p>" : "") + (r.motif ? '<p class="gris petit">' + esc(r.motif) + "</p>" : "") +
      (bloc ? '<div style="background:var(--rose-pale);border-radius:12px;padding:14px;margin:10px 0">' + bloc + "</div>" : "") +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">' + actions + '</div><p class="fr-erreur" data-err role="alert"></p></div></article>';
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-fn]"); if (!b) return;
    var z = b.closest("[data-resa]"), fn = b.getAttribute("data-fn"), t = b.textContent;
    if (b.hasAttribute("data-sur") && !b.dataset.pret) { b.dataset.pret = "1"; b.textContent = "Touchez encore pour annuler"; setTimeout(function () { b.dataset.pret = ""; b.textContent = t; }, 5000); return; }
    var p = { p_reservation: z.getAttribute("data-resa") }; if (fn === "repondre_demande") p.p_accepter = b.hasAttribute("data-oui");
    z.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
    client.rpc(fn, p).then(function (r) { if (r.error) throw r.error; fetch("/api/envoyer-emails", { method: "POST" }).catch(function () {}); return charger(); })
      .catch(function (e) { console.error(e); z.querySelector("[data-err]").textContent = (e && e.message) || "Une erreur est survenue. Réessayez."; z.querySelectorAll("button").forEach(function (x) { x.disabled = false; }); });
  });
  function carte(r) {
    if (r.mode === "direct") return carteDirecte(r);
    var lien = "contrat.html?id=" + encodeURIComponent(r.id);
    var action = r.role === "voyageur" && !r.contrat_accepte_le && r.statut !== "annulee" ? '<a class="btn" href="' + lien + '">Accepter le contrat</a>' : '<a class="pilule" href="' + lien + '">Voir le contrat</a>';
    return '<article class="resa-carte">' + (r.photo ? '<img src="' + esc(r.photo) + '" alt="" loading="lazy">' : "") +
      '<div><strong>' + esc(r.titre) + '</strong><p class="gris petit">' + esc(r.ville) + " · " + j(r.arrivee) + " → " + j(r.depart) + " · " + r.voyageurs + " voyageur(s)" +
      (r.autre ? " · " + (r.role === "voyageur" ? "hôte : " : "voyageur : ") + esc(r.autre) : "") + "</p>" +
      "<p>" + etat(r) + " " + (r.role === "voyageur" ? "Payé : <strong>" + prix(r.total, r.devise) + "</strong>" : "Vous recevrez : <strong>" + prix(r.montant_hote, r.devise) + "</strong>") + "</p>" +
      (r.motif ? '<p class="gris petit">' + esc(r.motif) + "</p>" : "") + action + "</div></article>";
  }
  function charger() { return client.rpc("mes_reservations").then(function (r) {
    if (r.error) throw r.error;
    var l = r.data || [];
    var v = l.filter(function (x) { return x.role === "voyageur"; }), h = l.filter(function (x) { return x.role === "hote"; });
    $("voyages").innerHTML = v.length ? v.map(carte).join("") : '<p class="vide">Aucun voyage pour le moment. <a href="logements.html">Découvrir les logements</a></p>';
    $("hote").innerHTML = h.length ? h.map(carte).join("") : '<p class="vide">Aucune réservation de vos logements pour le moment.</p>';
    $("chargement").hidden = true; $("contenu").hidden = false;
  }); }
  A.exiger("reservations.html").then(charger).catch(function (e) { console.error(e); $("chargement").textContent = "Impossible de charger vos réservations. Rechargez la page."; });
})();
