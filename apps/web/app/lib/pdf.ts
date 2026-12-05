"use client";

import { getToken } from "./api";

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
 * factures" en plus des Commandes, qui l'avait jusqu'ici en copie locale) —
 * garde uniquement les chiffres (et le préfixe +) pour construire un lien
 * wa.me valide quel que soit le format saisi par l'utilisateur.
 */
export function construireLienWhatsapp(numero: string): string {
  const chiffres = numero.replace(/[^\d]/g, "");
  return `https://wa.me/${chiffres}`;
}

/** Variante avec un message pré-rempli (paramètre `text` du lien wa.me). */
export function construireLienWhatsappAvecMessage(numero: string, message: string): string {
  const chiffres = numero.replace(/[^\d]/g, "");
  return `https://wa.me/${chiffres}?text=${encodeURIComponent(message)}`;
}

/**
 * Détecte l'enveloppe native Capacitor (apps Market/Gestion empaquetées pour
 * les stores, 5 déc. 2026). Capacitor expose cette globale sans qu'il soit
 * besoin d'importer son SDK dans le site web ordinaire — reste `false` sur
 * le site web classique, qui ne charge jamais le pont natif.
 */
function estApplicationNative(): boolean {
  return typeof window !== "undefined" && !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
}

/**
 * À l'intérieur de l'enveloppe Capacitor, `window.open`/`location.href` sur
 * un domaine externe reste piégé dans la web-view de l'app : pas de
 * navigateur système, donc pas de détection par l'OS des liens `wa.me` pour
 * proposer d'ouvrir l'app WhatsApp installée. On route donc explicitement
 * vers le navigateur système via `@capacitor/browser`, chargé dynamiquement
 * pour ne jamais alourdir le site web ordinaire (qui ne passe jamais par
 * cette branche — voir estApplicationNative ci-dessus).
 */
async function ouvrirDansNavigateurSysteme(url: string): Promise<void> {
  const { Browser } = await import("@capacitor/browser");
  await Browser.open({ url });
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
