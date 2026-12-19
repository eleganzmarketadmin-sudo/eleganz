"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/LocaleContext";
import type { Fetcher, ErreurApi, AffinityJobStatut } from "./StudioWorkspace";
import { libellecleStatut } from "./StudioWorkspace";
import statutStyles from "./StudioWorkspace.module.css";
import styles from "./CentreAffinity.module.css";

/**
 * Centre Affinity dédié — §11 du cahier des charges (19 déc. 2026, suite à
 * la "MISSION CORRECTIVE" du propriétaire) : "Connexion, capacités
 * détectées, scripts/macros disponibles, journal des opérations."
 *
 * Honnêteté sur ce qui est réellement affiché ici :
 * - "État de connexion" dérive la dernière activité connue du JOURNAL des
 *   travaux (dernier job pris en charge par un agent) — il n'existe PAS de
 *   témoin de connexion en temps réel (pas de battement de cœur de
 *   l'agent-pont) : "jamais connecté" si aucun job n'a jamais été pris en
 *   charge, sinon la date/l'identifiant du dernier agent ayant travaillé.
 * - "Capacités disponibles" est le catalogue FIXE de RECETTES_AFFINITY
 *   (affinity-scripts.ts) — jamais une détection en direct de ce qui est
 *   installé sur l'ordinateur de la personne (aucune télémétrie de ce
 *   type n'existe).
 * - "Journal des opérations" est RÉEL : tous les AffinityBridgeJob de ce
 *   compte, toutes photos/projets confondus (voir
 *   studio.service.ts::listerJournalAffinity).
 * - L'exécution réelle (un agent-pont qui pilote Affinity par contrôle
 *   d'ordinateur) n'a jamais été testée de bout en bout dans cet
 *   environnement — voir docs/studio/TEST_REPORT.md. Ce centre pilote la
 *   FILE D'ATTENTE, pas Affinity lui-même.
 */

interface Capacite {
  scriptId: string;
  type: string;
  titre: string;
  description: string;
  parametresAttendus: string[];
  parametresFacultatifs: string[];
}

interface JournalEntree {
  id: string;
  type: string;
  statut: AffinityJobStatut;
  scriptId: string;
  erreur: string | null;
  createdAt: string;
  demarreAt: string | null;
  pris_en_charge_par: string | null;
  photo: { id: string; originalUrl: string; project: { nom: string } | null } | null;
  concept: { id: string; nom: string; code: string } | null;
}

export function CentreAffinity({
  apiBase,
  fetcher,
  obtenirJeton,
}: {
  apiBase: string;
  fetcher: Fetcher;
  uploaderFichier: (uploadUrl: string, fichier: File) => Promise<void>;
  obtenirJeton: () => string | null;
}) {
  const { t } = useLocale();
  const [capacites, setCapacites] = useState<Capacite[] | null>(null);
  const [journal, setJournal] = useState<JournalEntree[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [jetonCopie, setJetonCopie] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [c, j] = await Promise.all([
          fetcher.get<Capacite[]>(`${apiBase}/affinity/capacites`),
          fetcher.get<JournalEntree[]>(`${apiBase}/affinity/journal`),
        ]);
        setCapacites(c);
        setJournal(j);
      } catch (e) {
        setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  async function copierJeton() {
    const jeton = obtenirJeton();
    if (!jeton) return;
    try {
      await navigator.clipboard.writeText(jeton);
      setJetonCopie(true);
      setTimeout(() => setJetonCopie(false), 4000);
    } catch {
      setErreur(t("studio_erreurGenerique"));
    }
  }

  const dernierAgent = journal?.find((j) => j.pris_en_charge_par) ?? null;

  return (
    <div>
      <div className={styles.entete}>
        <h2>{t("studio_menuCentreAffinity")}</h2>
        <p className={styles.note}>{t("studio_centreAffinityNote")}</p>
      </div>

      {erreur && <div className={styles.erreur}>{erreur}</div>}

      <section className={styles.sectionCentre}>
        <h3>{t("studio_affinityEtatConnexion")}</h3>
        {dernierAgent ? (
          <p>
            {t("studio_affinityDernierAgent")
              .replace("{agent}", dernierAgent.pris_en_charge_par ?? "")
              .replace("{date}", dernierAgent.demarreAt ? new Date(dernierAgent.demarreAt).toLocaleString() : "—")}
          </p>
        ) : (
          <p className={styles.texteAttente}>{t("studio_affinityJamaisConnecte")}</p>
        )}
        <button type="button" className={styles.boutonJeton} onClick={copierJeton}>
          {jetonCopie ? t("studio_affinityJetonCopie") : t("studio_affinityCopierJeton")}
        </button>
        <p className={styles.noteJeton}>{t("studio_affinityJetonIntro")}</p>
      </section>

      <section className={styles.sectionCentre}>
        <h3>{t("studio_affinityCapacitesDisponibles")}</h3>
        <p className={styles.note}>{t("studio_affinityCapacitesNote")}</p>
        {capacites === null && <p>{t("studio_chargement")}</p>}
        <ul className={styles.listeCapacites}>
          {capacites?.map((c) => (
            <li key={c.scriptId} className={styles.carteCapacite}>
              <strong>{c.titre}</strong>
              <p>{c.description}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.sectionCentre}>
        <h3>{t("studio_affinityJournalOperations")}</h3>
        {journal === null && <p>{t("studio_chargement")}</p>}
        {journal !== null && journal.length === 0 && (
          <p className={styles.texteAttente}>{t("studio_affinityJournalVide")}</p>
        )}
        <ul className={styles.listeJournal}>
          {journal?.map((j) => (
            <li key={j.id} className={styles.ligneJournal}>
              {j.photo?.originalUrl && <img src={j.photo.originalUrl} alt="" className={styles.vignetteJournal} />}
              <div className={styles.infosJournal}>
                <p className={styles.titreJournal}>
                  {j.photo?.project?.nom ?? ""}
                  {j.concept ? ` — ${j.concept.nom}` : ""}
                </p>
                <p className={styles.detailJournal}>
                  {j.scriptId} — {new Date(j.createdAt).toLocaleString()}
                </p>
                {j.erreur && <p className={styles.erreurJournal}>{j.erreur}</p>}
              </div>
              <span className={`${statutStyles.statutTravailAffinity} ${statutStyles[`statut${j.statut}`]}`}>
                {t(`studio_affinityStatut${libellecleStatut(j.statut)}`)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
