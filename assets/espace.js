// Sundarly — espace hôte
(function () {
  "use strict";
  var A = window.SundarlyAuth, client = A.client;
  function $(id) { return document.getElementById(id); }
  function msg(form, type, t) { var m = form.querySelector(".message"); m.className = "message " + type; m.textContent = t; }
  var SESSION = null, PROFIL = null;

  $("btn-deconnexion").addEventListener("click", function () {
    (client ? client.auth.signOut() : Promise.resolve()).then(function () { location.replace("/"); });
  });

  if (!client) { $("chargement").textContent = "Le site n'est pas encore relié à la base de données."; return; }

  A.exiger("espace-hote.html")
    .then(function (s) { SESSION = s; return A.profil(s); })
    .then(function (p) {
      PROFIL = p;
      // Identité obligatoire en premier (comme Airbnb) : pas d'accès à l'espace sans pièce d'identité envoyée
      if (p.statut_verification === "non_verifie" || p.statut_verification === "refuse") {
        return client.rpc("est_admin").then(function (r) {
          if (r && r.data) return true;
          location.replace("verification.html?retour=espace-hote.html");
          return new Promise(function () {});
        });
      }
    })
    .then(function () { afficherProfil(); afficherVerif(); return chargerAnnonces(); })
    .then(function () { return chargerBanque(); })
    .then(function () { return chargerMoyens(); })
    .then(function () { $("chargement").hidden = true; $("contenu").hidden = false; })
    .catch(function (e) {
      console.error(e);
      $("chargement").textContent = "Impossible de charger votre espace. Rechargez la page ; si le problème continue, écrivez à info@sundarly.com.";
    });

  // ---------- Profil ----------
  function afficherProfil() {
    $("prenom").textContent = PROFIL.prenom;
    var f = $("f-profil");
    ["prenom", "nom", "telephone", "pays", "date_naissance"].forEach(function (n) { f.elements[n].value = PROFIL[n] || ""; });
    f.elements.email.value = SESSION.user.email;
  }
  $("f-profil").addEventListener("submit", function (e) {
    e.preventDefault(); var f = this;
    if (!f.checkValidity()) { f.reportValidity(); return; }
    var maj = {
      prenom: f.elements.prenom.value.trim(), nom: f.elements.nom.value.trim(),
      telephone: f.elements.telephone.value.trim(), pays: f.elements.pays.value.trim() || null,
      date_naissance: f.elements.date_naissance.value || null
    };
    client.from("profils").update(maj).eq("id", SESSION.user.id).select().single().then(function (r) {
      if (r.error) throw r.error;
      PROFIL = r.data; $("prenom").textContent = PROFIL.prenom;
      msg(f, "ok", "Informations enregistrées.");
    }).catch(function (err) {
      console.error(err);
      msg(f, "erreur", /date/.test(err.message || "") ? "Vous devez avoir 18 ans ou plus." : "L'enregistrement n'a pas fonctionné. Réessayez.");
    });
  });

  // ---------- Vérification d'identité (obligatoire) ----------
  var TEXTES = {
    non_verifie: ["Obligatoire", "Votre identité n'est pas encore vérifiée : vous ne pouvez ni publier d'annonce ni réserver tant que ce n'est pas fait. Cela prend 2 minutes : une pièce d'identité et un selfie.", "badge-refus"],
    en_cours: ["En cours", "Merci ! Vos documents sont en cours de vérification par notre équipe (en général sous 48 h).", "badge-cours"],
    verifie: ["Vérifiée", "Votre identité est vérifiée. Vos annonces peuvent être mises en ligne après validation.", "badge-ok"],
    refuse: ["À refaire", "Vos documents n'ont pas pu être validés (photo floue, pièce expirée…). Merci de les envoyer à nouveau : c'est obligatoire pour utiliser Sundarly.", "badge-refus"]
  };
  function afficherVerif() {
    var st = PROFIL.statut_verification, t = TEXTES[st] || TEXTES.non_verifie;
    var aFaire = st === "non_verifie" || st === "refuse";
    $("verif-badge").textContent = t[0]; $("verif-badge").className = "badge " + t[2];
    $("verif-texte").textContent = t[1];
    $("cta-verif").hidden = !aFaire;
    $("bloc-verif").classList.toggle("ok", !aFaire);
    // Pas d'annonce sans pièce d'identité envoyée
    if (aFaire) $("lien-publier").href = "verification.html?retour=publier.html";
  }

  // ---------- Annonces ----------
  var STATUTS = {
    en_attente: ["En cours de vérification", "badge-cours"], validee: ["Validée", "badge-ok"],
    en_ligne: ["En ligne", "badge-ok"], refusee: ["Refusée", "badge-refus"], archivee: ["Archivée", "badge-attente"]
  };
  var SYM = { EUR: "€", MAD: "DH", CHF: "CHF" };
  function chargerAnnonces() {
    return client.from("annonces")
      .select("id,titre,ville,pays,statut,prix_nuit,devise,photos,created_at")
      .eq("hote_id", SESSION.user.id).order("created_at", { ascending: false })
      .then(function (r) {
        if (r.error) throw r.error;
        ANNONCES = r.data;
        var z = $("annonces"); z.innerHTML = "";
        $("aucune").hidden = r.data.length > 0;
        r.data.forEach(function (a) {
          var st = STATUTS[a.statut] || [a.statut, "badge-attente"];
          var el = document.createElement("a"); el.className = "annonce-ligne"; el.href = "annonce.html?id=" + encodeURIComponent(a.id);
          var img = document.createElement("div"); img.className = "annonce-photo";
          if (a.photos && a.photos[0]) { var i = document.createElement("img"); i.src = a.photos[0]; i.alt = ""; i.loading = "lazy"; img.appendChild(i); }
          var txt = document.createElement("div"); txt.className = "annonce-texte";
          var h = document.createElement("strong"); h.textContent = a.titre;
          var p = document.createElement("span"); p.className = "gris";
          p.textContent = a.ville + ", " + a.pays + " · " + Number(a.prix_nuit).toLocaleString("fr-FR") + " " + (SYM[a.devise] || a.devise) + " / nuit";
          txt.appendChild(h); txt.appendChild(p);
          var badge = document.createElement("span"); badge.className = "badge " + st[1]; badge.textContent = st[0];
          var mod = document.createElement("span"); mod.className = "lien-modifier"; mod.textContent = "Modifier";
          el.appendChild(img); el.appendChild(txt); el.appendChild(badge); el.appendChild(mod);
          z.appendChild(el);
        });
      });
  }

  // ---------- Compte bancaire (versements) ----------
  // Visible dès que l'hôte a au moins une annonce ; le RIB est enregistré pour chacune de ses annonces.
  var ANNONCES = [];
  function etatBanque(ok) {
    $("banque-badge").textContent = ok ? "Renseigné" : "À compléter";
    $("banque-badge").className = "badge " + (ok ? "badge-ok" : "badge-refus");
    $("banque-texte").textContent = ok
      ? "Votre compte bancaire est enregistré. Pour le changer, remplissez à nouveau le formulaire : le nouveau compte remplacera l'ancien."
      : "Obligatoire pour recevoir l'argent de vos réservations. Sans compte bancaire, nous ne pouvons pas vous verser vos revenus.";
    $("bloc-banque").classList.toggle("carte-verif", !ok);
  }
  function chargerBanque() {
    if (!ANNONCES.length) return;
    $("bloc-banque").hidden = false;
    return client.rpc("banque_renseignee").then(function (r) { etatBanque(!r.error && r.data === true); });
  }
  // ---------- Moyens de paiement du propriétaire (paiement direct) ----------
  function etatMoyens(m) {
    var ok = !!(m && (m.stripe_lien || m.paypal || m.payoneer || m.especes));
    $("bloc-banque").hidden = ok; // le RIB ne sert qu'au paiement par Sundarly
    $("moyens-badge").textContent = ok ? "Paiement direct" : "Paiement par Sundarly";
    $("moyens-badge").className = "badge " + (ok ? "badge-ok" : "badge-attente");
    $("moyens-texte").textContent = ok
      ? "Les voyageurs vous envoient une demande, puis vous paient directement. Pour revenir au paiement par Sundarly, videz toutes les cases."
      : "Facultatif. Pour l'instant, les voyageurs paient en ligne et Sundarly vous reverse l'argent. Ajoutez votre compte pour être payé directement.";
  }
  function chargerMoyens() {
    if (!ANNONCES.length) return;
    return client.from("moyens_paiement").select("stripe_lien,paypal,payoneer,especes").eq("hote_id", SESSION.user.id).maybeSingle().then(function (r) {
      if (r.error) { console.error(r.error); return; }
      var m = r.data || {}, f = $("f-moyens");
      ["stripe_lien", "paypal", "payoneer"].forEach(function (n) { f.elements[n].value = m[n] || ""; });
      f.elements.especes.checked = !!m.especes;
      etatMoyens(m); $("bloc-moyens").hidden = false;
    });
  }
  var EMAIL = /^[^@\s<>"']+@[^@\s<>"']+\.[A-Za-z]{2,20}$/;
  $("f-moyens").addEventListener("submit", function (e) {
    e.preventDefault(); var f = this;
    var st = f.elements.stripe_lien.value.trim().replace(/[?#].*$/, "").replace(/\/$/, ""), pp = f.elements.paypal.value.trim(), py = f.elements.payoneer.value.trim();
    if (/(sk|rk|pk)_(live|test)_/.test(st + pp + py)) { msg(f, "erreur", "Ne collez jamais une clé Stripe ici. Il faut seulement le lien de paiement."); return; }
    if (st && !/^https:/.test(st)) st = "https://" + st.replace(/^http:\/\//, "");
    if (st && (!/^https:\/\/buy\.stripe\.com\/[A-Za-z0-9_]{6,120}$/.test(st) || /\/test_/.test(st))) { msg(f, "erreur", "Le lien Stripe doit commencer par https://buy.stripe.com/ et ne pas être un lien de test."); return; }
    if (pp && !EMAIL.test(pp)) {
      var x = pp.match(/^(?:https?:\/\/)?(?:www\.)?paypal\.(?:me|com\/paypalme)\/([A-Za-z0-9]{1,40})\/?$/i);
      if (!x) { msg(f, "erreur", "Indiquez votre lien paypal.me ou l'e-mail de votre compte PayPal."); return; }
      pp = "https://paypal.me/" + x[1];
    }
    if (py && !EMAIL.test(py)) { msg(f, "erreur", "Indiquez l'e-mail de votre compte Payoneer."); return; }
    var m = { hote_id: SESSION.user.id, stripe_lien: st || null, paypal: pp || null, payoneer: py || null, especes: f.elements.especes.checked, modifie_le: new Date().toISOString() };
    var b = f.querySelector("button[type=submit]"); b.disabled = true; msg(f, "", "Enregistrement…");
    client.from("moyens_paiement").upsert(m).then(function (r) {
      b.disabled = false; if (r.error) throw r.error;
      f.elements.stripe_lien.value = st; f.elements.paypal.value = pp;
      etatMoyens(m); msg(f, "ok", "Vos moyens de paiement sont enregistrés.");
    }).catch(function (e2) { console.error(e2); b.disabled = false; msg(f, "erreur", "L'enregistrement n'a pas fonctionné. Réessayez."); });
  });
  function ibanValide(iban) {
    if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
    var r = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, function (c) { return String(c.charCodeAt(0) - 55); });
    var reste = 0;
    for (var i = 0; i < r.length; i += 7) reste = parseInt(String(reste) + r.substr(i, 7), 10) % 97;
    return reste === 1;
  }
  var AMERIQUE = ["États-Unis", "Canada", "Brésil", "Argentine", "Chili", "Colombie", "Pérou", "Autre pays d'Amérique"];
  function erreurNumero(n, p) {
    if (!n) return "Indiquez votre numéro de compte.";
    if (p === "Maroc") return /^[0-9]{24}$/.test(n) ? "" : "Le RIB marocain doit contenir exactement 24 chiffres.";
    if (p === "Tunisie") return /^[0-9]{20}$/.test(n) ? "" : "Le RIB tunisien doit contenir exactement 20 chiffres.";
    if (p === "Mexique") return /^[0-9]{18}$/.test(n) ? "" : "La CLABE doit contenir exactement 18 chiffres.";
    if (AMERIQUE.indexOf(p) >= 0) return /^[A-Z0-9]{10,34}$/.test(n) ? "" : "Ce numéro de compte ne semble pas complet. Vérifiez-le.";
    return ibanValide(n) ? "" : "Cet IBAN n'est pas valide. Vérifiez qu'il n'y a pas d'erreur de frappe.";
  }
  $("f-banque").elements.pays_banque.addEventListener("change", function () {
    var p = this.value, f = $("f-banque");
    var lib = p === "Maroc" || p === "Tunisie" ? "RIB (" + (p === "Maroc" ? "24" : "20") + " chiffres)" : p === "Mexique" ? "CLABE (18 chiffres)" : AMERIQUE.indexOf(p) >= 0 ? "Numéro de compte bancaire" : "IBAN";
    $("banque-l-numero").textContent = lib;
    f.elements.numero.placeholder = p === "Maroc" ? "011 780 0000123456789012 34" : p === "Suisse" ? "CH93 0076 2011 6238 5295 7" : AMERIQUE.indexOf(p) >= 0 || p === "Tunisie" || p === "Mexique" ? "" : "FR76 3000 6000 0112 3456 7890 189";
  });
  $("f-banque").addEventListener("submit", function (e) {
    e.preventDefault(); var f = this;
    if (!f.checkValidity()) { f.reportValidity(); return; }
    var p = f.elements.pays_banque.value, n = f.elements.numero.value.replace(/[\s.-]/g, "").toUpperCase();
    var err = erreurNumero(n, p);
    if (err) { msg(f, "erreur", err); return; }
    var bic = f.elements.bic.value.replace(/\s/g, "").toUpperCase();
    var lignes = ANNONCES.map(function (a) {
      return { annonce_id: a.id, hote_id: SESSION.user.id, titulaire: f.elements.titulaire.value.trim(), pays_banque: p,
        numero: n, bic: bic || null, nom_banque: f.elements.nom_banque.value.trim() || null };
    });
    var b = f.querySelector("button"); b.disabled = true; msg(f, "", "Enregistrement…");
    client.from("coordonnees_bancaires").insert(lignes).then(function (r) {
      b.disabled = false;
      if (r.error) throw r.error;
      f.reset(); etatBanque(true);
      msg(f, "ok", "Merci ! Votre compte bancaire est enregistré.");
    }).catch(function (err2) {
      console.error(err2); b.disabled = false;
      msg(f, "erreur", "L'enregistrement n'a pas fonctionné. Réessayez ; si le problème continue, écrivez à info@sundarly.com.");
    });
  });
})();
