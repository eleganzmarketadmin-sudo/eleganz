"use client";

import { PartenaireShell } from "../PartenaireShell";
import { MessagerieEcran } from "../../components/MessagerieEcran";
import { useLocale } from "../../lib/i18n/LocaleContext";

// Messagerie du portail partenaires (7 déc. 2026, 4ᵉ volet — "échanger par
// les messages avec la boutique") — MessagerieEcran est déjà entièrement
// générique par compte authentifié (voir livreur/messagerie/page.tsx, même
// réutilisation à l'identique) : aucun changement backend n'était
// nécessaire, voir MessagingService.contacterBoutique.
export default function MessageriePartenairePage() {
  const { t } = useLocale();
  return (
    <PartenaireShell>
      <h1>{t("nav_messagerie")}</h1>
      <MessagerieEcran />
    </PartenaireShell>
  );
}
