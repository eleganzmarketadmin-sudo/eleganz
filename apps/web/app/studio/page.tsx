"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SiteHeader } from "../components/SiteHeader";
import { Footer } from "../components/Footer";
import { StudioWorkspace } from "../components/studio/StudioWorkspace";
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
 */
export default function StudioIndependantPage() {
  const { t } = useLocale();
  const [connecte, setConnecte] = useState<boolean | null>(null);

  useEffect(() => {
    setConnecte(!!resoudreJetonStudio());
  }, []);

  return (
    <div className={styles.page}>
      <SiteHeader />
      <main className={styles.corps}>
        <div className={styles.entete}>
          <h1 className={styles.titre}>{t("nav_studioCreatif")}</h1>
          <p className={styles.sousTitre}>{t("studio_noteIncrement")}</p>
        </div>

        {connecte === null && <p>{t("studio_chargement")}</p>}

        {connecte === false && (
          <div className={styles.blocConnexion}>
            <p>{t("studio_connexionRequise")}</p>
            <Link href="/connexion" className={styles.lienConnexion}>
              {t("action_seConnecter")}
            </Link>
          </div>
        )}

        {connecte === true && (
          <StudioWorkspace
            apiBase="/studio"
            fetcher={studioApi}
            uploaderFichier={uploaderFichierDirect}
            obtenirJeton={resoudreJetonStudio}
          />
        )}
      </main>
      <Footer variante="accueil" />
    </div>
  );
}
