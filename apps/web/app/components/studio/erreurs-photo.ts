/**
 * Détection des échecs NON récupérables par un simple "Réessayer" (20 déc.
 * 2026, retour utilisateur — "quand on clique sur reessayer... on a aucun
 * resultat"). `reessayerPhoto` (studio.service.ts) remet toujours une photo
 * ECHEC en IMPORTEE pour que le worker la retraite comme neuve — correct
 * pour un échec TRANSITOIRE (ex. le bug sharp/esModuleInterop déjà corrigé),
 * mais inutile pour un échec STRUCTUREL : une image dépassant la limite de
 * 60 Mpx (recettes.ts::analyserPhoto) a toujours la même résolution après
 * un réessai, donc échouera exactement de la même façon à chaque tentative
 * — ce qui, vu de l'utilisateur, ressemble à "le bouton ne fait rien".
 *
 * Ces deux messages sont les deux seules erreurs structurelles levées par
 * analyserPhoto (voir recettes.ts) ; tout le reste (erreur réseau, bug
 * applicatif transitoire...) reste proposé au réessai normalement. Détection
 * par sous-chaîne plutôt qu'un champ structuré dédié (ex. `erreurRecuperable`
 * en base) : portée volontairement minimale pour ce correctif ciblé, les deux
 * messages sources sont fixes et non traduits (recettes.ts est le seul
 * endroit qui les écrit).
 */
export function estEchecStructurelNonRecuperable(erreur: string | null): boolean {
  if (!erreur) return false;
  return erreur.includes("Mpx") || erreur.includes("Image illisible");
}
