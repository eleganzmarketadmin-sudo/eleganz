"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale } from "../../lib/i18n/LocaleContext";
import { StudioWorkspace, type Fetcher } from "./StudioWorkspace";
import { GalerieValidation } from "./GalerieValidation";
import { CentreAffinity } from "./CentreAffinity";
import { ProductionQualite } from "./ProductionQualite";
import { ExportParametres } from "./ExportParametres";
import { Bibliotheque } from "./Bibliotheque";
import { DesignCollections } from "./DesignCollections";
import { IconeDiaphragme, ICONES_MENU } from "./IconesStudio";
import styles from "./StudioShell.module.css";

/**
 * Coquille de navigation du Studio Créatif IA — §11 du cahier des charges
 * ELEGANZ Creative Studio AI (19 déc. 2026, suite à la "MISSION CORRECTIVE"
 * du propriétaire : "une interface minimaliste d'importation de
 * photographies" n'est PAS le logiciel attendu). Le §11 liste exactement
 * 8 menus ; cette coquille les affiche TOUS — jamais un menu caché ou
 * supprimé — mais seuls sept sont profonds à ce stade (séquencement
 * "profondeur d'abord" choisi par le propriétaire) :
 *
 *   - Studio créatif       → StudioWorkspace.tsx (inchangé, fonctionne déjà)
 *   - Galerie / Validation → GalerieValidation.tsx (19 déc. 2026)
 *   - Centre Affinity      → CentreAffinity.tsx (19 déc. 2026)
 *   - Production / Qualité → ProductionQualite.tsx (19 déc. 2026)
 *   - Export / Paramètres  → ExportParametres.tsx (19 déc. 2026)
 *   - Bibliothèque         → Bibliotheque.tsx (19 déc. 2026 — modèles et
 *     styles appréciés réels ; LUT/textures/polices/licences honnêtement
 *     "bientôt disponible" À L'INTÉRIEUR de cet espace, voir ce fichier)
 *   - Design et collections → DesignCollections.tsx (19 déc. 2026 — moteur
 *     natif ELEGANZ : catalogue FERMÉ de 4 gabarits réels composés par
 *     sharp + SVG, voir apps/api/src/studio/design-gabarits.ts ; jamais une
 *     intégration Canva, jamais un éditeur libre)
 *
 * La seule entrée du §11 encore RÉELLE dans la navigation (jamais retirée
 * "au nom de la simplification") mais affichant honnêtement "bientôt
 * disponible" tant qu'aucune fonctionnalité réelle n'est branchée derrière
 * est Accueil / Projets — jamais un bouton qui prétend faire quelque chose
 * qu'il ne fait pas (règle explicite du propriétaire : "chaque menu,
 * sous-menu et bouton doit correspondre à une fonctionnalité réellement
 * opérationnelle").
 *
 * Le Directeur artistique conversationnel (§11, requis par la "MISSION
 * CORRECTIVE" — connexion d'un vrai assistant conversationnel, approuvée
 * par le propriétaire) n'est PAS un menu séparé du §11 : il est construit
 * À L'INTÉRIEUR de la carte de chaque photographie (voir
 * GalerieValidation.tsx → DirecteurArtistique.tsx), avec un VRAI appel API
 * (apps/api/src/studio/directeur-artistique.ts) qui ne fait que PROPOSER
 * une action parmi un catalogue fermé — jamais l'exécuter lui-même.
 * Honnêteté opérationnelle : tant que la variable d'environnement
 * ANTHROPIC_API_KEY n'est pas configurée sur le déploiement Railway, cet
 * espace répond par un message d'indisponibilité clair, jamais une fausse
 * conversation.
 *
 * Limite connue et assumée de cette étape : chaque espace profond garde
 * SON PROPRE sélecteur de projet (pas d'état de projet partagé entre
 * menus) — voir le commentaire dans GalerieValidation.tsx.
 *
 * Refonte visuelle (20 déc. 2026, retour propriétaire — capture d'écran
 * jointe d'une maquette de référence, "je veux un rendu et présentation
 * semblable... et les couleurs") : bloc de marque "ELEGANZ CREATIVE STUDIO
 * AI", icônes par menu, accent doré sur fond sombre — voir
 * StudioShell.module.css pour le détail des jetons. `immersif` distingue
 * les deux points d'entrée qui partagent ce même composant (voir
 * studio.service.ts pour le double accès indépendant/boutique) : l'accès
 * indépendant (apps/web/app/studio/page.tsx) affiche le bloc de marque et
 * le lien de retour, puisqu'il porte TOUT le chrome de la page ; l'accès
 * intégré boutique (studio-gestion/page.tsx) vit DÉJÀ à l'intérieur de la
 * coquille Gestion (son propre bandeau "ELEGANZ Gestion", sa propre
 * navigation) — y afficher une deuxième marque et un deuxième lien de
 * retour serait un doublon confus, jamais démontré nécessaire, donc omis.
 */

type MenuId =
  | "accueil"
  | "studio_creatif"
  | "design_collections"
  | "galerie_validation"
  | "production_qualite"
  | "centre_affinity"
  | "bibliotheque"
  | "export_parametres";

const MENUS: { id: MenuId; labelKey: string; disponible: boolean }[] = [
  { id: "accueil", labelKey: "studio_menuAccueilProjets", disponible: false },
  { id: "studio_creatif", labelKey: "studio_menuStudioCreatif", disponible: true },
  { id: "design_collections", labelKey: "studio_menuDesignCollections", disponible: true },
  { id: "galerie_validation", labelKey: "studio_menuGalerieValidation", disponible: true },
  { id: "production_qualite", labelKey: "studio_menuProductionQualite", disponible: true },
  { id: "centre_affinity", labelKey: "studio_menuCentreAffinity", disponible: true },
  { id: "bibliotheque", labelKey: "studio_menuBibliotheque", disponible: true },
  { id: "export_parametres", labelKey: "studio_menuExportParametres", disponible: true },
];

export function StudioShell(props: {
  apiBase: string;
  fetcher: Fetcher;
  uploaderFichier: (uploadUrl: string, fichier: File) => Promise<void>;
  obtenirJeton: () => string | null;
  immersif?: boolean;
}) {
  const { t } = useLocale();
  const [menuActif, setMenuActif] = useState<MenuId>("studio_creatif");
  const menuCourant = MENUS.find((m) => m.id === menuActif)!;
  const immersif = props.immersif ?? true;

  return (
    <div className={`${styles.coquille} ${immersif ? styles.coquilleImmersive : ""}`}>
      <nav className={styles.barreLaterale} aria-label={t("studio_navigationPrincipale")}>
        {immersif && (
          <Link href="/" className={styles.marque}>
            <span className={styles.pastilleMarque} aria-hidden="true">
              <IconeDiaphragme />
            </span>
            <span>
              <span className={styles.nomMarque}>ELEGANZ</span>
              <span className={styles.sousNomMarque}>{t("studio_titreApplication").toUpperCase()}</span>
            </span>
          </Link>
        )}
        {!immersif && <p className={styles.etiquetteBarre}>{t("studio_titreApplication")}</p>}

        <ul className={styles.listeMenus}>
          {MENUS.map((m) => {
            const Icone = ICONES_MENU[m.id];
            return (
              <li key={m.id}>
                <button
                  type="button"
                  className={`${styles.itemMenu} ${menuActif === m.id ? styles.itemMenuActif : ""}`}
                  onClick={() => setMenuActif(m.id)}
                >
                  {Icone && <Icone className={styles.iconeMenu} />}
                  <span className={styles.libelleMenu}>
                    <span>{t(m.labelKey)}</span>
                    {!m.disponible && <span className={styles.badgeBientot}>{t("studio_badgeBientotDisponible")}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {immersif && (
          <Link href="/" className={styles.retourSite}>
            {t("studio_retourSite")}
          </Link>
        )}
      </nav>

      <div className={styles.contenu}>
        {menuActif === "studio_creatif" && <StudioWorkspace {...props} />}
        {menuActif === "galerie_validation" && <GalerieValidation {...props} />}
        {menuActif === "centre_affinity" && <CentreAffinity {...props} />}
        {menuActif === "production_qualite" && <ProductionQualite apiBase={props.apiBase} fetcher={props.fetcher} />}
        {menuActif === "export_parametres" && <ExportParametres apiBase={props.apiBase} fetcher={props.fetcher} />}
        {menuActif === "bibliotheque" && <Bibliotheque apiBase={props.apiBase} fetcher={props.fetcher} />}
        {menuActif === "design_collections" && <DesignCollections apiBase={props.apiBase} fetcher={props.fetcher} />}
        {menuCourant.disponible === false && (
          <div className={styles.bientotDisponible}>
            <h2>{t(menuCourant.labelKey)}</h2>
            <p>{t("studio_texteBientotDisponible")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
