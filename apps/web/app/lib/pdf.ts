"use client";

import { getToken } from "./api";
import { estApplicationNative, ouvrirDansNavigateurSysteme } from "./capacitor";
import { normaliserNumeroWhatsapp } from "./telephone";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/**
 * URL publique (sans authentification) d'un document, utilisable comme lien
 * partageable — ex. dans un message WhatsApp (12 nov. 2026, demande :
 * "donner la possibilité à la boutique de partager la facture après
 * paiement effectif via whatsapp"). Voir DocumentsService.renderPdfPublic
 * côté API : restreint aux documents liés à une commande Marketplace
 * (l'identifiant UUID, non énumérable, tient lieu de jeton d'accès).
 */
export function construireUrlPdfPublique(documentId: string): string {
  return `${API_BASE}/documents/public/${documentId}/pdf`;
}

/**
 * Ouvre un document PDF protégé par jeton dans un nouvel onglet. Un simple
 * lien <a href> ne peut pas porter l'en-tête Authorization, donc on
 * récupère le PDF nous-mêmes et on ouvre l'URL mémoire obtenue.
 *
 * Point important : la fenêtre doit être ouverte de façon SYNCHRONE, dans le
 * même tick que le clic — pas après un `await fetch(...)`. Beaucoup de
 * navigateurs (Safari iOS, webviews Android, Chrome en mode strict) ne
 * considèrent un `window.open()` comme déclenché par un geste utilisateur
 * que s'il survient avant la première pause asynchrone ; appelé après un
 * `await`, il est bloqué silencieusement (ou lève une erreur dans certains
 * webviews), ce qui provoquait l'échec « le ticket n'a pas pu être ouvert
 * pour impression ». On ouvre donc un onglet vide tout de suite, puis on y
 * pointe l'URL du PDF une fois prêt. Si même ça échoue (bloqueur de popup
 * très strict), on retombe sur un téléchargement direct du fichier.
 */
export async function ouvrirDocumentPdf(path: string): Promise<void> {
  let fenetre: Window | null = null;
  try {
    fenetre = window.open("", "_blank");
  } catch {
    fenetre = null;
  }

  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    fenetre?.close();
    throw new Error(
      "Impossible de joindre le serveur ELEGANZ pour générer le document. Vérifiez votre connexion et réessayez.",
    );
  }

  if (!res.ok) {
    fenetre?.close();
    const texte = await res.text().catch(() => "");
    let message = "Le document n'a pas pu être généré.";
    try {
      const data = texte ? JSON.parse(texte) : null;
      if (data?.message) {
        message = Array.isArray(data.message) ? data.message.join(", ") : data.message;
      }
    } catch {
      // réponse non-JSON — on garde le message générique
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);

  if (fenetre && !fenetre.closed) {
    fenetre.location.href = url;
    return;
  }

  // Popup bloquée malgré l'ouverture synchrone (réglage navigateur très
  // strict, ou webview sans fenêtres secondaires) : on télécharge le fichier
  // directement plutôt que d'échouer silencieusement.
  const lien = window.document.createElement("a");
  lien.href = url;
  lien.download = path.split("/").pop()?.replace(/[?#].*$/, "") || "document.pdf";
  window.document.body.appendChild(lien);
  lien.click();
  lien.remove();
}

/**
 * Partage d'un document par WhatsApp (12 nov. 2026, extrait en fonctions
 * partagées le 4 déc. 2026 pour être réutilisé par la caisse et "Mes
 * factures" en plus des Commandes, qui l'avait jusqu'ici en copie locale).
 *
 * 11 déc. 2026, retour propriétaire : "lorsque le numéro n'a pas [le] format
 * [code pays] on ne sait pas partager le fichier directement sur WhatsApp" —
 * passe désormais par normaliserNumeroWhatsapp (voir ./telephone.ts) avant de
 * construire le lien `wa.me`, au lieu de simplement garder les chiffres tels
 * que saisis : un numéro RDC local ("0820691234", sans indicatif pays) ne
 * correspond à aucun compte WhatsApp pour `wa.me`, qui exige le format
 * international complet. Filet de sécurité valable même pour les numéros
 * déjà enregistrés avant ce correctif — aucune migration de données requise,
 * la normalisation s'applique au moment du partage.
 */
export function construireLienWhatsapp(numero: string): string {
  const numeroInternational = normaliserNumeroWhatsapp(numero);
  const chiffres = numeroInternational.replace(/[^\d]/g, "");
  return `https://wa.me/${chiffres}`;
}

/** Variante avec un message pré-rempli (paramètre `text` du lien wa.me). */
export function construireLienWhatsappAvecMessage(numero: string, message: string): string {
  const numeroInternational = normaliserNumeroWhatsapp(numero);
  const chiffres = numeroInternational.replace(/[^\d]/g, "");
  return `https://wa.me/${chiffres}?text=${encodeURIComponent(message)}`;
}

/**
 * Ouvre WhatsApp pré-adressé à `numero` avec `message` déjà rempli, dans la
 * fenêtre que l'appelant a ouverte de façon SYNCHRONE au clic (même
 * raisonnement que ouvrirDocumentPdf ci-dessus contre les bloqueurs de popup
 * mobiles : la fenêtre doit être créée avant la première pause asynchrone,
 * donc l'appelant l'ouvre lui-même avant tout `await` et nous la transmet
 * une fois le lien prêt). Repli sur un nouvel onglet si cette fenêtre a été
 * fermée ou bloquée entre-temps.
 */
export function ouvrirPartageWhatsapp(fenetre: Window | null, numero: string, message: string): void {
  const lien = construireLienWhatsappAvecMessage(numero, message);
  if (estApplicationNative()) {
    // La fenêtre vide ouverte par l'appelant ne sert à rien ici (pas de
    // popup system dans une web-view native) — on la referme et on passe
    // directement par le navigateur système.
    fenetre?.close();
    void ouvrirDansNavigateurSysteme(lien);
    return;
  }
  if (fenetre && !fenetre.closed) {
    fenetre.location.href = lien;
  } else {
    window.open(lien, "_blank", "noopener,noreferrer");
  }
}
