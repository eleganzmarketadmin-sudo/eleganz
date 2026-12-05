"use client";

/**
 * Petits utilitaires partagés pour l'enveloppe native Capacitor (apps Market/
 * Gestion empaquetées pour les stores, 5 déc. 2026). Regroupés ici (plutôt
 * que dupliqués dans pdf.ts et ailleurs) car un second besoin natif est
 * apparu rapidement : masquer certaines actions sur iOS pour des raisons de
 * conformité store (voir estPlateformeIOSNative ci-dessous).
 */

/**
 * Détecte l'enveloppe native Capacitor, Android ou iOS confondus. Capacitor
 * expose cette globale sans qu'il soit besoin d'importer son SDK dans le site
 * web ordinaire — reste `false` sur le site web classique, qui ne charge
 * jamais le pont natif.
 */
export function estApplicationNative(): boolean {
  return (
    typeof window !== "undefined" &&
    !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
      ?.isNativePlatform?.()
  );
}

/**
 * Détecte spécifiquement l'enveloppe iOS (5 déc. 2026, préparation lancement
 * stores). Sert à masquer, sur iOS uniquement, les actions qui font
 * aujourd'hui « acheter/changer de bouquet » ou « déposer une preuve de
 * paiement » : ces actions ne débitent aucune carte dans l'app (elles créent
 * une Invoice PENDING réglée hors-app par virement/mobile money, voir
 * BillingService), mais une action qui *débloque des fonctionnalités
 * payantes* par un circuit autre que In-App Purchase est exactement ce que
 * l'Apple App Store Guideline 3.1.1 vise, indépendamment de la présence ou
 * non d'un formulaire de carte. Tant qu'ELEGANZ n'a pas tranché entre
 * adopter Apple IAP pour ces achats ou assumer formellement le statut
 * d'app "reader" sans aucun achat déclenchable depuis l'app iOS, la version
 * la plus sûre est de ne RIEN proposer d'achetable dans l'app iOS et de
 * renvoyer vers le site, consulté dans un navigateur ordinaire. Android
 * n'est volontairement PAS concerné par ce verrou : la politique Google Play
 * sur le "alternative billing" diffère et n'a pas été auditée dans le cadre
 * de ce chantier — ne pas étendre ce comportement à Android sans un examen
 * séparé de cette politique.
 */
export function estPlateformeIOSNative(): boolean {
  return (
    typeof window !== "undefined" &&
    (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor?.getPlatform?.() ===
      "ios"
  );
}

/**
 * À l'intérieur de l'enveloppe Capacitor, `window.open`/`location.href` sur
 * un domaine externe reste piégé dans la web-view de l'app : pas de
 * navigateur système, donc pas de détection par l'OS des liens `wa.me`, et
 * pas moyen pour la personne de retrouver une page normale du site. On passe
 * donc par `@capacitor/browser`, chargé dynamiquement pour ne jamais
 * alourdir le site web ordinaire (qui ne passe jamais par cette branche —
 * voir estApplicationNative ci-dessus).
 */
export async function ouvrirDansNavigateurSysteme(url: string): Promise<void> {
  const { Browser } = await import("@capacitor/browser");
  await Browser.open({ url });
}
