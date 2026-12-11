/**
 * Normalisation des numéros de téléphone/WhatsApp (11 déc. 2026, retour
 * propriétaire : "lorsque le numéro n'a pas ce format [code pays, ex.
 * +24382069...] on ne sait pas partager le fichier directement sur
 * WhatsApp").
 *
 * Tout partage direct vers WhatsApp sur cette plateforme passe par un lien
 * `https://wa.me/<numéro>` (voir construireLienWhatsapp/
 * construireLienWhatsappAvecMessage dans ./pdf.ts). Ce lien n'ouvre la bonne
 * conversation que si `<numéro>` est au format international complet
 * (indicatif pays inclus, sans le "0" de tronc local) — un numéro saisi à la
 * RDC-locale ("0820691234") ne fonctionne pas tel quel : WhatsApp ne sait
 * pas à qui l'attribuer.
 *
 * Cette fonction est le point unique de normalisation, appelée :
 * - EN SAISIE, sur chaque champ où la personne tape un numéro de
 *   WhatsApp/téléphone destiné à un partage WhatsApp (onBlur), pour que la
 *   valeur stockée soit déjà propre ;
 * - EN CONSTRUCTION DE LIEN, à l'intérieur de construireLienWhatsapp/
 *   construireLienWhatsappAvecMessage, en filet de sécurité pour les numéros
 *   déjà enregistrés avant ce correctif (aucune migration de données
 *   nécessaire : la normalisation s'applique au moment de l'usage).
 */

/** Indicatif pays par défaut — RDC, seul marché de la plateforme à ce jour. */
export const INDICATIF_PAYS_DEFAUT = "243";

/**
 * Normalise un numéro vers le format international "+<indicatif><abonné>"
 * (chiffres uniquement après le "+", aucun espace ni séparateur — le seul
 * format qu'un lien wa.me ouvre de façon fiable).
 *
 * Règles, dans l'ordre :
 * 1. Déjà préfixé "+" → on ne touche qu'aux séparateurs (espaces, points,
 *    tirets, parenthèses) ; on fait confiance à la personne qui a saisi un
 *    indicatif international, quel qu'il soit (voyageurs, diaspora).
 * 2. Préfixe "00" (notation internationale alternative, ex. "00243...") →
 *    converti en "+243...".
 * 3. Commence déjà par l'indicatif par défaut SANS "+" (ex. "243820691234"
 *    tapé tel quel) → on ajoute seulement le "+", sans dupliquer l'indicatif.
 * 4. Commence par le "0" de tronc local RDC (ex. "0820691234", la façon dont
 *    la plupart des gens pensent et tapent leur propre numéro) → le "0" est
 *    retiré et l'indicatif par défaut est ajouté devant.
 * 5. Toute autre saisie (chiffres seuls, déjà sans le "0" de tête) →
 *    l'indicatif par défaut est ajouté devant tel quel.
 *
 * Une chaîne vide ou uniquement faite d'espaces est renvoyée inchangée (pas
 * de numéro à normaliser) — ne jamais transformer "" en "+243", ce qui
 * laisserait croire à un numéro renseigné là où il n'y en a pas.
 */
export function normaliserNumeroWhatsapp(numero: string, indicatifParDefaut: string = INDICATIF_PAYS_DEFAUT): string {
  const brut = numero.trim();
  if (!brut) return brut;

  // Ne garde que les chiffres et un éventuel "+" (peu importe sa position de
  // saisie d'origine — on le replace nous-mêmes en tête si besoin).
  let chiffres = brut.replace(/[^\d+]/g, "").replace(/\+/g, "");
  const dejaInternational = brut.trim().startsWith("+") || brut.trim().startsWith("00");

  if (brut.trim().startsWith("00")) {
    chiffres = chiffres.replace(/^00/, "");
  }

  if (dejaInternational) {
    return `+${chiffres}`;
  }

  if (chiffres.startsWith(indicatifParDefaut)) {
    return `+${chiffres}`;
  }

  if (chiffres.startsWith("0")) {
    chiffres = chiffres.slice(1);
  }

  return `+${indicatifParDefaut}${chiffres}`;
}
