"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "../../lib/i18n/LocaleContext";
import type { Fetcher, ErreurApi, Photo } from "./StudioWorkspace";
import styles from "./DirecteurArtistique.module.css";

/**
 * Directeur artistique conversationnel — §11 du cahier des charges (19 déc.
 * 2026, suite à la "MISSION CORRECTIVE" du propriétaire) : "Conversation
 * avec le directeur artistique [...]. Demander des précisions uniquement si
 * nécessaires; confirmer les transformations sensibles, transferts ou
 * budgets." Intégré sur la carte de chaque photographie (voir
 * GalerieValidation.tsx::SectionPhotoGalerie).
 *
 * Décision explicite du propriétaire (AskUserQuestion) : "Oui, connecter un
 * vrai assistant conversationnel" (coût API nouveau, déjà approuvé) — voir
 * apps/api/src/studio/directeur-artistique.ts côté serveur.
 *
 * Garde-fou visible ici : le directeur ne fait jamais qu'une PROPOSITION
 * (actionProposee) — ce composant affiche un bouton "Appliquer" explicite
 * qui appelle le MÊME point d'entrée déjà utilisé ailleurs dans l'interface
 * (régénération, combinaison, export, design, travail Affinity). Rien ne
 * s'exécute tant que l'utilisateur n'a pas cliqué.
 */

interface MessageDirecteur {
  id: string;
  role: "UTILISATEUR" | "DIRECTEUR";
  contenu: string;
  actionProposee: ActionProposee | null;
  createdAt: string;
}

type ActionProposee =
  | { type: "regeneration"; input: { conceptId: string; [k: string]: unknown } }
  | { type: "combinaison"; input: { conceptLumiereId: string; conceptCouleurId: string } }
  | { type: "export"; input: { conceptId: string; format: string; resolution: string } }
  | { type: "design"; input: { conceptId: string; gabarit: string; titre?: string; sousTitre?: string; accentHex?: string } }
  | { type: "job_affinity"; input: { scriptId: string; conceptId?: string; consigne?: string; zoneSelectionnee?: string } };

export function DirecteurArtistique({ photo, apiBase, fetcher, onChange }: { photo: Photo; apiBase: string; fetcher: Fetcher; onChange: () => void }) {
  const { t } = useLocale();
  const [messages, setMessages] = useState<MessageDirecteur[] | null>(null);
  const [texte, setTexte] = useState("");
  const [envoiEnCours, setEnvoiEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actionsAppliquees, setActionsAppliquees] = useState<Record<string, boolean>>({});
  const finListeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const liste = await fetcher.get<MessageDirecteur[]>(`${apiBase}/photos/${photo.id}/directeur-artistique/messages`);
        setMessages(liste);
      } catch (e) {
        setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo.id]);

  useEffect(() => {
    finListeRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages?.length]);

  async function envoyer() {
    const message = texte.trim();
    if (!message) return;
    setEnvoiEnCours(true);
    setErreur(null);
    try {
      const resultat = await fetcher.post<{ messageUtilisateur: MessageDirecteur; messageDirecteur: MessageDirecteur }>(
        `${apiBase}/photos/${photo.id}/directeur-artistique/messages`,
        { message },
      );
      setMessages((prec) => [...(prec ?? []), resultat.messageUtilisateur, resultat.messageDirecteur]);
      setTexte("");
    } catch (e) {
      setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setEnvoiEnCours(false);
    }
  }

  async function appliquerAction(messageId: string, action: ActionProposee) {
    setErreur(null);
    try {
      switch (action.type) {
        case "regeneration": {
          const { conceptId, ...overrides } = action.input;
          await fetcher.post(`${apiBase}/concepts/${conceptId}/regenerer`, overrides);
          break;
        }
        case "combinaison": {
          await fetcher.post(`${apiBase}/photos/${photo.id}/combiner`, {
            conceptLumiereId: action.input.conceptLumiereId,
            conceptCouleurId: action.input.conceptCouleurId,
          });
          break;
        }
        case "export": {
          await fetcher.post(`${apiBase}/concepts/${action.input.conceptId}/exports`, {
            format: action.input.format,
            resolution: action.input.resolution,
          });
          break;
        }
        case "design": {
          const { conceptId, ...reste } = action.input;
          await fetcher.post(`${apiBase}/concepts/${conceptId}/designs`, reste);
          break;
        }
        case "job_affinity": {
          const { scriptId, conceptId, ...champs } = action.input;
          const parametres: Record<string, string> = {};
          if (champs.consigne) parametres.consigne = champs.consigne;
          if (champs.zoneSelectionnee) parametres.zoneSelectionnee = champs.zoneSelectionnee;
          await fetcher.post(`${apiBase}/photos/${photo.id}/affinity-jobs`, {
            scriptId,
            conceptId,
            parametres: Object.keys(parametres).length > 0 ? parametres : undefined,
          });
          break;
        }
      }
      setActionsAppliquees((prec) => ({ ...prec, [messageId]: true }));
      onChange();
    } catch (e) {
      setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    }
  }

  return (
    <div className={styles.conteneur}>
      <h4>{t("studio_directeurArtistique")}</h4>
      <p className={styles.note}>{t("studio_directeurArtistiqueNote")}</p>

      <div className={styles.listeMessages}>
        {(messages ?? []).length === 0 && <p className={styles.texteAttente}>{t("studio_directeurAucunMessage")}</p>}
        {(messages ?? []).map((m) => (
          <div key={m.id} className={m.role === "UTILISATEUR" ? styles.messageUtilisateur : styles.messageDirecteur}>
            <p>{m.contenu}</p>
            {m.actionProposee && (
              <div className={styles.carteAction}>
                <span className={styles.libelleAction}>{t(`studio_actionType_${m.actionProposee.type}`)}</span>
                <button
                  onClick={() => appliquerAction(m.id, m.actionProposee as ActionProposee)}
                  disabled={!!actionsAppliquees[m.id]}
                >
                  {actionsAppliquees[m.id] ? t("studio_actionAppliquee") : t("studio_appliquer")}
                </button>
              </div>
            )}
          </div>
        ))}
        <div ref={finListeRef} />
      </div>

      {erreur && <p className={styles.erreur}>{erreur}</p>}

      <div className={styles.zoneEnvoi}>
        <input
          type="text"
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !envoiEnCours) envoyer();
          }}
          placeholder={t("studio_directeurPlaceholder")}
          maxLength={2000}
        />
        <button onClick={envoyer} disabled={envoiEnCours || texte.trim() === ""}>
          {envoiEnCours ? t("studio_directeurEnvoiEnCours") : t("studio_directeurEnvoyer")}
        </button>
      </div>
    </div>
  );
}
