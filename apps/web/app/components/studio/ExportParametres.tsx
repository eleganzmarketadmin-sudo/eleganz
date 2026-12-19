"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/LocaleContext";
import type { Fetcher, ErreurApi, ProjetResume, ProjetDetail, Photo, Concept } from "./StudioWorkspace";
import styles from "./ExportParametres.module.css";

/**
 * Export / Paramètres dédié — §11 du cahier des charges (19 déc. 2026,
 * suite à la "MISSION CORRECTIVE" du propriétaire) : "Formats, destinations,
 * profils, confidentialité, ressources, intégrations et plafonds."
 *
 * Honnêteté sur la portée réelle :
 *   - "Formats/profils" : JPEG/PNG/WebP/TIFF/PDF via sharp/pdfkit (voir
 *     export-avance.ts côté API) — jamais le format natif Affinity (.afphoto),
 *     jamais un profil ICC spécifique (seul sRGB est réellement appliqué).
 *   - "Confidentialité/plafonds" : deux réglages RÉELLEMENT opérationnels
 *     (voir studio.service.ts — PRIVE filtre vraiment la liste des projets
 *     côté boutique, le plafond borne vraiment la création de travaux
 *     Affinity) — jamais un simple indicateur affiché sans conséquence.
 *   - "Destinations/intégrations" : AUCUNE intégration externe (Drive,
 *     email...) n'existe — le lien de téléchargement direct est la seule
 *     destination réelle, jamais présenté comme un envoi vers un service
 *     tiers.
 */

type FormatExport = "jpeg" | "png" | "webp" | "tiff" | "pdf";
type ResolutionExport = "ecran" | "impression_a4" | "impression_a3" | "originale";

const FORMATS: FormatExport[] = ["jpeg", "png", "webp", "tiff", "pdf"];
const RESOLUTIONS: ResolutionExport[] = ["ecran", "impression_a4", "impression_a3", "originale"];

interface ParametresProjet {
  confidentialite: "PARTAGE_EQUIPE" | "PRIVE";
  plafondJobsAffinityMensuel: number | null;
  formatExportDefaut: string | null;
  resolutionExportDefaut: string | null;
  volumeJobsAffinityCeMois: number;
}

interface ExportEnregistre {
  id: string;
  format: string;
  resolutionDemandee: string;
  largeur: number;
  hauteur: number;
  url: string;
  checksum: string;
  createdAt: string;
}

export function ExportParametres({ apiBase, fetcher }: { apiBase: string; fetcher: Fetcher }) {
  const { t } = useLocale();
  const [projets, setProjets] = useState<ProjetResume[] | null>(null);
  const [projetId, setProjetId] = useState("");
  const [projetActif, setProjetActif] = useState<ProjetDetail | null>(null);
  const [parametres, setParametres] = useState<ParametresProjet | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [etatEnregistrement, setEtatEnregistrement] = useState<"idle" | "en_cours" | "fait">("idle");

  const [formConfidentialite, setFormConfidentialite] = useState<"PARTAGE_EQUIPE" | "PRIVE">("PARTAGE_EQUIPE");
  const [formPlafond, setFormPlafond] = useState("");
  const [formFormatDefaut, setFormFormatDefaut] = useState<FormatExport>("jpeg");
  const [formResolutionDefaut, setFormResolutionDefaut] = useState<ResolutionExport>("ecran");

  useEffect(() => {
    (async () => {
      try {
        const liste = await fetcher.get<ProjetResume[]>(`${apiBase}/projects`);
        setProjets(liste);
        if (liste.length > 0) setProjetId((courant) => courant || liste[0].id);
      } catch (e) {
        setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  useEffect(() => {
    if (!projetId) {
      setProjetActif(null);
      setParametres(null);
      return;
    }
    (async () => {
      try {
        const [detail, params] = await Promise.all([
          fetcher.get<ProjetDetail>(`${apiBase}/projects/${projetId}`),
          fetcher.get<ParametresProjet>(`${apiBase}/projects/${projetId}/parametres`),
        ]);
        setProjetActif(detail);
        setParametres(params);
        setFormConfidentialite(params.confidentialite);
        setFormPlafond(params.plafondJobsAffinityMensuel !== null ? String(params.plafondJobsAffinityMensuel) : "");
        setFormFormatDefaut((params.formatExportDefaut as FormatExport) ?? "jpeg");
        setFormResolutionDefaut((params.resolutionExportDefaut as ResolutionExport) ?? "ecran");
      } catch (e) {
        setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projetId]);

  async function enregistrerParametres() {
    setEtatEnregistrement("en_cours");
    try {
      const plafondValeur = formPlafond.trim() === "" ? null : Math.max(1, parseInt(formPlafond, 10) || 1);
      await fetcher.patch(`${apiBase}/projects/${projetId}/parametres`, {
        confidentialite: formConfidentialite,
        plafondJobsAffinityMensuel: plafondValeur,
        formatExportDefaut: formFormatDefaut,
        resolutionExportDefaut: formResolutionDefaut,
      });
      setParametres((prec) =>
        prec
          ? {
              ...prec,
              confidentialite: formConfidentialite,
              plafondJobsAffinityMensuel: plafondValeur,
              formatExportDefaut: formFormatDefaut,
              resolutionExportDefaut: formResolutionDefaut,
            }
          : prec,
      );
      setEtatEnregistrement("fait");
      setTimeout(() => setEtatEnregistrement("idle"), 2500);
    } catch (e) {
      setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      setEtatEnregistrement("idle");
    }
  }

  return (
    <div>
      <div className={styles.entete}>
        <h2>{t("studio_menuExportParametres")}</h2>
        <p className={styles.note}>{t("studio_exportParametresNote")}</p>
      </div>

      {erreur && <div className={styles.erreur}>{erreur}</div>}

      <div className={styles.selecteurProjet}>
        <label>{t("studio_projet")}</label>
        <select value={projetId} onChange={(e) => setProjetId(e.target.value)}>
          {(projets ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.nom}
            </option>
          ))}
        </select>
      </div>

      {!projetActif && projets && projets.length === 0 && <p className={styles.texteAttente}>{t("studio_aucunProjet")}</p>}

      {projetActif && parametres && (
        <>
          <section className={styles.section}>
            <h3>{t("studio_parametresProjet")}</h3>
            <div className={styles.grilleParametres}>
              <label className={styles.champ}>
                {t("studio_confidentialite")}
                <select
                  value={formConfidentialite}
                  onChange={(e) => setFormConfidentialite(e.target.value as "PARTAGE_EQUIPE" | "PRIVE")}
                >
                  <option value="PARTAGE_EQUIPE">{t("studio_confidentialitePartageEquipe")}</option>
                  <option value="PRIVE">{t("studio_confidentialitePrive")}</option>
                </select>
              </label>

              <label className={styles.champ}>
                {t("studio_plafondAffinity")}
                <input
                  type="number"
                  min={1}
                  placeholder={t("studio_plafondAucun")}
                  value={formPlafond}
                  onChange={(e) => setFormPlafond(e.target.value)}
                />
              </label>

              <label className={styles.champ}>
                {t("studio_formatExportDefaut")}
                <select value={formFormatDefaut} onChange={(e) => setFormFormatDefaut(e.target.value as FormatExport)}>
                  {FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {t(`studio_format_${f}`)}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.champ}>
                {t("studio_resolutionExportDefaut")}
                <select
                  value={formResolutionDefaut}
                  onChange={(e) => setFormResolutionDefaut(e.target.value as ResolutionExport)}
                >
                  {RESOLUTIONS.map((r) => (
                    <option key={r} value={r}>
                      {t(`studio_resolution_${r}`)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <p className={styles.volumeInfo}>
              {t("studio_volumeAffinityCeMois")
                .replace("{n}", String(parametres.volumeJobsAffinityCeMois))
                .replace(
                  "{plafond}",
                  parametres.plafondJobsAffinityMensuel !== null
                    ? String(parametres.plafondJobsAffinityMensuel)
                    : t("studio_plafondAucun"),
                )}
            </p>

            <button className={styles.boutonEnregistrer} onClick={enregistrerParametres} disabled={etatEnregistrement === "en_cours"}>
              {etatEnregistrement === "fait" ? t("studio_parametresEnregistres") : t("action_enregistrer")}
            </button>
          </section>

          <section className={styles.section}>
            <h3>{t("studio_exportAvance")}</h3>
            <p className={styles.note}>{t("studio_exportAvanceNote")}</p>

            {projetActif.photos.length === 0 ? (
              <p className={styles.texteAttente}>{t("studio_aucunePhoto")}</p>
            ) : (
              <ul className={styles.listePhotos}>
                {projetActif.photos.map((photo) => (
                  <PhotoExportCarte
                    key={photo.id}
                    photo={photo}
                    apiBase={apiBase}
                    fetcher={fetcher}
                    formatDefaut={(parametres.formatExportDefaut as FormatExport) ?? "jpeg"}
                    resolutionDefaut={(parametres.resolutionExportDefaut as ResolutionExport) ?? "ecran"}
                  />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function PhotoExportCarte({
  photo,
  apiBase,
  fetcher,
  formatDefaut,
  resolutionDefaut,
}: {
  photo: Photo;
  apiBase: string;
  fetcher: Fetcher;
  formatDefaut: FormatExport;
  resolutionDefaut: ResolutionExport;
}) {
  const { t } = useLocale();
  const [format, setFormat] = useState<FormatExport>(formatDefaut);
  const [resolution, setResolution] = useState<ResolutionExport>(resolutionDefaut);
  const [enCours, setEnCours] = useState<string | null>(null); // "photo" | conceptId | null
  const [message, setMessage] = useState<string | null>(null);
  const [erreurLocale, setErreurLocale] = useState<string | null>(null);
  const [historiques, setHistoriques] = useState<Record<string, ExportEnregistre[]>>({});

  async function exporterConcept(concept: Concept) {
    setEnCours(concept.id);
    setErreurLocale(null);
    setMessage(null);
    try {
      await fetcher.post<ExportEnregistre>(`${apiBase}/concepts/${concept.id}/exports`, { format, resolution });
      setMessage(t("studio_exportReussi").replace("{code}", concept.code));
      // Referme un historique déjà ouvert pour ce concept — le rouvrir le
      // rechargera avec ce nouvel export inclus (voir basculerHistorique).
      setHistoriques((precedent) => {
        if (!(concept.id in precedent)) return precedent;
        const copie = { ...precedent };
        delete copie[concept.id];
        return copie;
      });
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setEnCours(null);
    }
  }

  async function exporterTout() {
    setEnCours("photo");
    setErreurLocale(null);
    setMessage(null);
    try {
      const resultats = await fetcher.post<ExportEnregistre[]>(`${apiBase}/photos/${photo.id}/exporter-tout`, {
        format,
        resolution,
      });
      setMessage(t("studio_exportTousReussi").replace("{n}", String(resultats.length)));
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setEnCours(null);
    }
  }

  async function basculerHistorique(conceptId: string) {
    if (historiques[conceptId]) {
      setHistoriques((precedent) => {
        const copie = { ...precedent };
        delete copie[conceptId];
        return copie;
      });
      return;
    }
    try {
      const liste = await fetcher.get<ExportEnregistre[]>(`${apiBase}/concepts/${conceptId}/exports`);
      setHistoriques((precedent) => ({ ...precedent, [conceptId]: liste }));
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    }
  }

  return (
    <li className={styles.cartePhoto}>
      <div className={styles.entetePhoto}>
        <img src={photo.originalUrl} alt="" className={styles.vignettePhoto} />
        <div className={styles.controlesExport}>
          <select value={format} onChange={(e) => setFormat(e.target.value as FormatExport)}>
            {FORMATS.map((f) => (
              <option key={f} value={f}>
                {t(`studio_format_${f}`)}
              </option>
            ))}
          </select>
          <select value={resolution} onChange={(e) => setResolution(e.target.value as ResolutionExport)}>
            {RESOLUTIONS.map((r) => (
              <option key={r} value={r}>
                {t(`studio_resolution_${r}`)}
              </option>
            ))}
          </select>
          <button onClick={exporterTout} disabled={enCours !== null || photo.concepts.length === 0}>
            {enCours === "photo" ? t("studio_exportEnCours") : t("studio_exporterTout")}
          </button>
        </div>
      </div>

      {erreurLocale && <p className={styles.erreurExport}>{erreurLocale}</p>}
      {message && <p className={styles.messageExport}>{message}</p>}

      <ul className={styles.listeConcepts}>
        {photo.concepts.map((concept) => (
          <li key={concept.id} className={styles.ligneConcept}>
            <span className={styles.codeConcept}>{concept.code}</span>
            <span className={styles.nomConcept}>{concept.nom}</span>
            <button onClick={() => exporterConcept(concept)} disabled={enCours !== null || !concept.exportUrl}>
              {enCours === concept.id ? t("studio_exportEnCours") : t("studio_exporterCetteVariante")}
            </button>
            <button className={styles.boutonHistorique} onClick={() => basculerHistorique(concept.id)}>
              {historiques[concept.id] ? t("studio_masquerHistorique") : t("studio_voirHistorique")}
            </button>

            {historiques[concept.id] && (
              <ul className={styles.listeHistoriqueExports}>
                {historiques[concept.id].length === 0 ? (
                  <li className={styles.texteAttente}>{t("studio_aucunExport")}</li>
                ) : (
                  historiques[concept.id].map((exp) => (
                    <li key={exp.id}>
                      <a href={exp.url} target="_blank" rel="noreferrer">
                        {exp.format.toUpperCase()} · {exp.largeur}×{exp.hauteur} · {t(`studio_resolution_${exp.resolutionDemandee}`)}
                      </a>
                      <span className={styles.checksumExport}>{exp.checksum.slice(0, 12)}…</span>
                    </li>
                  ))
                )}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </li>
  );
}
