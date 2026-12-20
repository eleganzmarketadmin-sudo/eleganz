"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { StudioShell } from "../components/studio/StudioShell";
import { IconeDiaphragme } from "../components/studio/IconesStudio";
import { studioApi, uploaderFichierDirect, resoudreJetonStudio } from "../lib/studio-client";
import { useLocale } from "../lib/i18n/LocaleContext";
import styles from "./page.module.css";

/**
 * Studio Créatif IA ELEGANZ — accès INDÉPENDANT (19 déc. 2026, cahier des
 * charges : "ce module est d'une part indépendant comme studio photo pro").
 * Page top-level volontairement hors des groupes de routes Gestion/Admin/
 * etc. : ouverte à tout compte ELEGANZ déjà connecté, quel que soit l'espace
 * d'origine (voir studio-client.ts pour pourquoi `useAuth()` seul ne suffit
 * pas ici). Pas de redirection automatique vers une connexion précise —
 * contrairement aux portails dédiés (Admin, Livreur…), ce module n'a pas de
 * connexion qui lui soit propre : on invite simplement à se connecter dans
 * n'importe quel espace déjà existant, puis à revenir.
 *
 * Coquille immersive (20 déc. 2026, retour propriétaire — capture d'écran à
 * l'appui : "la barre de menu [du site public] vient faire quoi ici ?") :
 * cette page affichait jusqu'ici l'en-tête et le pied de page du site public
 * (SiteHeader/Footer, Accueil/Gestion/Market/...), pensés pour la vitrine
 * marchande, pas pour un studio de production. Un studio créatif est un
 * espace de travail à part entière (voir la maquette de référence fournie
 * par le propriétaire le même jour) : sa propre identité ("ELEGANZ CREATIVE
 * STUDIO AI") et sa propre navigation verticale vivent maintenant dans
 * StudioShell.tsx, qui porte TOUT le chrome (plus de bandeau du site
 * au-dessus). Le seul chemin de retour vers le site public est désormais le
 * lien discret en bas de la barre latérale (voir StudioShell.module.css,
 * `.retourSite`) — jamais un piège sans sortie, mais jamais non plus la
 * navigation marchande complète qui n'a rien à faire dans un studio.
 */
export default function StudioIndependantPage() {
  const { t } = useLocale();
  const [connecte, setConnecte] = useState<boolean | null>(null);

  useEffect(() => {
    setConnecte(!!resoudreJetonStudio());
  }, []);

  if (connecte === true) {
    return (
      <StudioShell
        apiBase="/studio"
        fetcher={studioApi}
        uploaderFichier={uploaderFichierDirect}
        obtenirJeton={resoudreJetonStudio}
      />
    );
  }

  return (
    <div className={styles.pageAvantConnexion}>
      <Link href="/" className={styles.marqueAvantConnexion}>
        <span className={styles.pastilleMarque} aria-hidden="true">
          <IconeDiaphragme />
        </span>
        <span>
          <span className={styles.nomMarque}>ELEGANZ</span>
          <span className={styles.sousNomMarque}>{t("studio_titreApplication").toUpperCase()}</span>
        </span>
      </Link>

      <div className={styles.carteAvantConnexion}>
        {connecte === null && <p>{t("studio_chargement")}</p>}

        {connecte === false && (
          <>
            <p>{t("studio_connexionRequise")}</p>
            <Link href="/connexion" className={styles.lienConnexion}>
              {t("action_seConnecter")}
            </Link>
          </>
        )}

        <Link href="/" className={styles.lienRetourAvantConnexion}>
          {t("studio_retourSite")}
        </Link>
      </div>
    </div>
  );
}
