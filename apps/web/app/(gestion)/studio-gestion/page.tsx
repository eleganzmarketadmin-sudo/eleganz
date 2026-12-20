"use client";

import { ProtectedGestionPage } from "../../components/ProtectedGestionPage";
import { StudioShell } from "../../components/studio/StudioShell";
import { useShop } from "../../lib/shop-context";
import { api, getToken } from "../../lib/api";
import { useLocale } from "../../lib/i18n/LocaleContext";
import styles from "./page.module.css";

/**
 * Studio Créatif IA ELEGANZ — accès INTÉGRÉ BOUTIQUE (19 déc. 2026, cahier
 * des charges du propriétaire). Même composant `StudioWorkspace` que
 * l'accès indépendant (/studio, voir ce fichier), mais branché sur les
 * routes `/shops/:shopId/studio/...` — gated par MenuGestion.STUDIO_CREATIF
 * (GestionShell.tsx) côté affichage et StaffRole.OWNER/MANAGER côté API
 * (studio.controller.ts::ShopStudioController, même position que Boost/
 * Statistiques). Ici, `currentShop` est déjà garanti par ProtectedGestionPage
 * (jamais null une fois ce contenu rendu) — contrairement à /studio, pas
 * besoin de résoudre le jeton nous-mêmes : le client HTTP partagé `api.ts`
 * suffit (même espace "defaut" que le reste de Gestion).
 */
export default function StudioGestionPage() {
  return (
    <ProtectedGestionPage>
      <StudioGestionContenu />
    </ProtectedGestionPage>
  );
}

function StudioGestionContenu() {
  const { currentShop } = useShop();
  const { t } = useLocale();

  if (!currentShop) return null;

  return (
    <div className={styles.page}>
      <h1 className={styles.titre}>{t("nav_studioCreatif")}</h1>
      <StudioShell
        apiBase={`/shops/${currentShop.id}/studio`}
        fetcher={api}
        uploaderFichier={uploaderDirect}
        obtenirJeton={getToken}
        immersif={false}
      />
    </div>
  );
}

async function uploaderDirect(uploadUrl: string, fichier: File): Promise<void> {
  const res = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": fichier.type }, body: fichier });
  if (!res.ok) {
    throw new Error("L'envoi du fichier vers le stockage a échoué. Réessayez.");
  }
}
