"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/LocaleContext";
import type { Fetcher, ErreurApi } from "./StudioWorkspace";
import styles from "./ProductionQualite.module.css";

/**
 * Production / Qualité dédiée — §11 du cahier des charges (19 déc. 2026,
 * suite à la "MISSION CORRECTIVE" du propriétaire) : "File réelle,
 * progression, incidents, reprises, coûts, audits et défauts."
 *
 * Honnêteté sur "coûts" : aucun suivi de coût MONÉTAIRE par projet ou par
 * boutique n'existe dans ce module (voir docs/studio/COST_MODEL.md) — le
 * seul chiffre réel disponible est le volume de travaux Affinity demandés
 * (proxy de la consommation du quota Canva partagé), affiché tel quel,
 * jamais un montant inventé.
 */

interface PhotoIncident {
  id: string;
  originalUrl: string;
  erreur: string | null;
  projetNom: string;
}

interface ConceptAReprendre {
  code: string;
  qualiteVerdict: string | null;
  qualiteTotal: number | null;
  qualiteDefautCritique: boolean;
}

interface PhotoAReprendre {
  id: string;
  originalUrl: string;
  projetNom: string;
  concepts: ConceptAReprendre[];
}

interface TableauProductionQualite {
  totalPhotos: number;
  parStatut: Record<string, number>;
  incidents: PhotoIncident[];
  aReprendre: PhotoAReprendre[];
  volumeJobsAffinity: number;
}

const ORDRE_STATUTS = ["IMPORTEE", "ANALYSEE", "EN_PRODUCTION", "PRETE", "ECHEC"] as const;

export function ProductionQualite({ apiBase, fetcher }: { apiBase: string; fetcher: Fetcher }) {
  const { t } = useLocale();
  const [tableau, setTableau] = useState<TableauProductionQualite | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const donnees = await fetcher.get<TableauProductionQualite>(`${apiBase}/production-qualite`);
        setTableau(donnees);
      } catch (e) {
        setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  return (
    <div>
      <div className={styles.entete}>
        <h2>{t("studio_menuProductionQualite")}</h2>
        <p className={styles.note}>{t("studio_productionQualiteNote")}</p>
      </div>

      {erreur && <div className={styles.erreur}>{erreur}</div>}
      {!tableau && !erreur && <p>{t("studio_chargement")}</p>}

      {tableau && (
        <>
          <section className={styles.sectionProduction}>
            <h3>{t("studio_productionFileReelle")}</h3>
            <div className={styles.grilleStatuts}>
              {ORDRE_STATUTS.map((statut) => (
                <div key={statut} className={styles.carteStatut}>
                  <span className={styles.compteurStatut}>{tableau.parStatut[statut] ?? 0}</span>
                  <span className={styles.libelleStatut}>{t(`studio_productionStatut_${statut}`)}</span>
                </div>
              ))}
            </div>
            <p className={styles.totalPhotos}>
              {t("studio_productionTotalPhotos").replace("{n}", String(tableau.totalPhotos))}
            </p>
          </section>

          <section className={styles.sectionProduction}>
            <h3>{t("studio_productionIncidents")}</h3>
            {tableau.incidents.length === 0 ? (
              <p className={styles.texteAttente}>{t("studio_productionAucunIncident")}</p>
            ) : (
              <ul className={styles.listeIncidents}>
                {tableau.incidents.map((p) => (
                  <li key={p.id} className={styles.ligneIncident}>
                    <img src={p.originalUrl} alt="" className={styles.vignette} />
                    <div>
                      <p className={styles.titreLigne}>{p.projetNom}</p>
                      <p className={styles.erreurLigne}>{p.erreur}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.sectionProduction}>
            <h3>{t("studio_productionReprises")}</h3>
            {tableau.aReprendre.length === 0 ? (
              <p className={styles.texteAttente}>{t("studio_productionAucuneReprise")}</p>
            ) : (
              <ul className={styles.listeIncidents}>
                {tableau.aReprendre.map((p) => (
                  <li key={p.id} className={styles.ligneIncident}>
                    <img src={p.originalUrl} alt="" className={styles.vignette} />
                    <div>
                      <p className={styles.titreLigne}>{p.projetNom}</p>
                      <p className={styles.detailLigne}>
                        {p.concepts
                          .map(
                            (c) =>
                              `${c.code}${c.qualiteDefautCritique ? ` (${t("studio_qualiteDefautCritiqueCourt")})` : ""} — ${c.qualiteTotal ?? "?"}/100`,
                          )
                          .join(" · ")}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.sectionProduction}>
            <h3>{t("studio_productionCouts")}</h3>
            <p className={styles.note}>{t("studio_productionCoutsNote")}</p>
            <p className={styles.volumeAffinity}>
              {t("studio_productionVolumeAffinity").replace("{n}", String(tableau.volumeJobsAffinity))}
            </p>
          </section>
        </>
      )}
    </div>
  );
}
