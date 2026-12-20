"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { useLocale } from "../../lib/i18n/LocaleContext";
import type { Fetcher, ErreurApi, ProjetResume, ProjetDetail, Photo, Concept, VerdictQualite } from "./StudioWorkspace";
import { DirecteurArtistique } from "./DirecteurArtistique";
import { estEchecStructurelNonRecuperable } from "./erreurs-photo";
import styles from "./GalerieValidation.module.css";

/**
 * Espace de travail "Galerie / Validation" — §11 du cahier des charges
 * ELEGANZ Creative Studio AI (19 déc. 2026, suite à la "MISSION CORRECTIVE"
 * du propriétaire) : "Original, A/B/C nommés individuellement, avant-après,
 * zoom 100%, sélection, combinaison, corrections, régénération." Et, sur la
 * carte de chaque photographie (§11, "Carte de chaque photographie") :
 * "Les corrections ne doivent pas effacer les autres choix" — c'est
 * pourquoi régénérer ou restaurer archive TOUJOURS l'état précédent côté
 * API (voir studio.service.ts::archiverEtatActuel) avant de le remplacer.
 *
 * Honnêteté sur ce que "combiner" signifie réellement ici : ce moteur est
 * déterministe (sharp), pas un vrai moteur de montage de décor. "Combiner"
 * mélange les RÉGLAGES (exposition/contraste d'une variante, teinte/
 * saturation d'une autre) sur la MÊME photo source — jamais un montage de
 * pixels entre deux images. Un vrai changement de décor reste du ressort du
 * pont Affinity (voir le Centre Affinity, pour l'instant "bientôt
 * disponible" en tant qu'espace dédié — l'envoi de travaux Affinity reste
 * possible depuis Studio créatif).
 *
 * Limite connue et assumée : cet espace garde son PROPRE sélecteur de
 * projet, indépendant de celui de Studio créatif (pas d'état de projet
 * partagé entre menus pour cette étape) — voir StudioShell.tsx.
 */

interface Revision {
  id: string;
  numero: number;
  origine: string;
  recette: string | null;
  previewUrl: string | null;
  exportUrl: string | null;
  qualiteTotal: number | null;
  qualiteVerdict: VerdictQualite | null;
  createdAt: string;
}

const LIBELLES_VERDICT: Record<VerdictQualite, string> = {
  CANDIDAT_PREMIUM: "studio_qualiteVerdictCandidatPremium",
  CORRECTION_CIBLEE: "studio_qualiteVerdictCorrectionCiblee",
  REPRISE: "studio_qualiteVerdictReprise",
  REJET: "studio_qualiteVerdictRejet",
};

interface ParametresRegeneration {
  pente: number;
  liftExposition: number;
  rechauffement: number;
  saturation: number;
  sigmaNettete: number;
  noirEtBlanc: boolean;
}

function parametresInitiaux(concept: Concept): ParametresRegeneration {
  const p = (concept.parametres ?? {}) as Record<string, unknown>;
  const nombre = (cle: string, defaut: number) => (typeof p[cle] === "number" ? (p[cle] as number) : defaut);
  const noirEtBlancStocke = typeof p["noirEtBlanc"] === "boolean" ? (p["noirEtBlanc"] as boolean) : null;
  return {
    pente: nombre("pente", 1),
    liftExposition: nombre("liftExposition", 0),
    rechauffement: nombre("rechauffement", concept.recette === "cinema_editorial_v1" ? -nombre("froid", 6) : 0),
    saturation: nombre("saturation", 1),
    sigmaNettete: nombre("sigmaNettete", 0.8),
    noirEtBlanc: noirEtBlancStocke ?? concept.recette === "noir_et_blanc_masterpiece_v1",
  };
}

export function GalerieValidation({
  apiBase,
  fetcher,
}: {
  apiBase: string;
  fetcher: Fetcher;
  uploaderFichier: (uploadUrl: string, fichier: File) => Promise<void>;
  obtenirJeton: () => string | null;
}) {
  const { t } = useLocale();
  const [projets, setProjets] = useState<ProjetResume[] | null>(null);
  const [projetId, setProjetId] = useState("");
  const [projetActif, setProjetActif] = useState<ProjetDetail | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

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

  async function ouvrirProjet(id: string) {
    if (!id) {
      setProjetActif(null);
      return;
    }
    try {
      const detail = await fetcher.get<ProjetDetail>(`${apiBase}/projects/${id}`);
      setProjetActif(detail);
    } catch (e) {
      setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    }
  }

  useEffect(() => {
    ouvrirProjet(projetId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projetId]);

  // Même convention de polling que StudioWorkspace.tsx : uniquement tant
  // qu'il reste réellement quelque chose à attendre.
  useEffect(() => {
    if (!projetActif) return;
    const enCours = projetActif.photos.some(
      (p) => p.statut === "IMPORTEE" || p.statut === "EN_PRODUCTION" || p.statut === "ANALYSEE",
    );
    if (!enCours) return;
    const minuteur = setInterval(() => ouvrirProjet(projetActif.id), 4000);
    return () => clearInterval(minuteur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projetActif?.id, projetActif?.photos]);

  function rafraichir() {
    if (projetActif) ouvrirProjet(projetActif.id);
  }

  return (
    <div>
      <div className={styles.entete}>
        <h2>{t("studio_menuGalerieValidation")}</h2>
        <p className={styles.note}>{t("studio_galerieNote")}</p>
      </div>

      {erreur && <div className={styles.erreur}>{erreur}</div>}

      <div className={styles.selecteurProjet}>
        <label htmlFor="galerie-validation-projet">{t("studio_choisirProjet")}</label>
        <select id="galerie-validation-projet" value={projetId} onChange={(e) => setProjetId(e.target.value)}>
          <option value="">{t("studio_aucunProjetSelectionne")}</option>
          {projets?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nom} ({p._count?.photos ?? 0})
            </option>
          ))}
        </select>
      </div>

      {!projetActif && <p className={styles.texteAttente}>{t("studio_choisirOuCreerProjet")}</p>}
      {projetActif && projetActif.photos.length === 0 && (
        <p className={styles.texteAttente}>{t("studio_aucunePhoto")}</p>
      )}

      {projetActif?.photos.map((photo) => (
        <SectionPhotoGalerie key={photo.id} photo={photo} apiBase={apiBase} fetcher={fetcher} onChange={rafraichir} />
      ))}
    </div>
  );
}

function SectionPhotoGalerie({
  photo,
  apiBase,
  fetcher,
  onChange,
}: {
  photo: Photo;
  apiBase: string;
  fetcher: Fetcher;
  onChange: () => void;
}) {
  const { t } = useLocale();
  const [reessaiEnCours, setReessaiEnCours] = useState(false);
  const [erreurReessai, setErreurReessai] = useState<string | null>(null);
  // Retrait d'une photo (20 déc. 2026, signalement "aucune option pour le
  // retrait... des images chargées ou dans galerie") — révélation en deux
  // temps (bouton discret → confirmation), même convention que
  // SupprimerCompte.tsx, jamais un `confirm()` natif.
  const [suppressionDemandee, setSuppressionDemandee] = useState(false);
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);
  const [erreurSuppression, setErreurSuppression] = useState<string | null>(null);

  async function reessayer() {
    setReessaiEnCours(true);
    setErreurReessai(null);
    try {
      await fetcher.post(`${apiBase}/photos/${photo.id}/reessayer`);
      onChange();
    } catch (e) {
      setErreurReessai((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setReessaiEnCours(false);
    }
  }

  async function supprimer() {
    setSuppressionEnCours(true);
    setErreurSuppression(null);
    try {
      await fetcher.delete(`${apiBase}/photos/${photo.id}`);
      onChange();
    } catch (e) {
      setErreurSuppression((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      setSuppressionEnCours(false);
    }
  }

  return (
    <section className={styles.sectionPhoto}>
      <div className={styles.enteteSectionPhoto}>
        <img src={photo.originalUrl} alt="" className={styles.vignetteOriginale} />
        <div>
          <p className={styles.idPhoto}>
            {t("studio_photoId")} {photo.id.slice(0, 8)}
          </p>
          {!suppressionDemandee ? (
            <button type="button" className={styles.lienSuppression} onClick={() => setSuppressionDemandee(true)}>
              {t("studio_supprimerPhoto")}
            </button>
          ) : (
            <p className={styles.confirmationSuppression}>
              {t("studio_confirmerSuppressionPhoto")}{" "}
              <button type="button" className={styles.lienSuppression} disabled={suppressionEnCours} onClick={supprimer}>
                {suppressionEnCours ? t("studio_suppressionEnCours") : t("studio_confirmerOui")}
              </button>{" "}
              <button type="button" className={styles.lienAnnuler} onClick={() => setSuppressionDemandee(false)}>
                {t("studio_annuler")}
              </button>
            </p>
          )}
          {erreurSuppression && <p className={styles.erreurPhoto}>{erreurSuppression}</p>}
          {photo.statut === "ECHEC" && (
            <>
              <p className={styles.erreurPhoto}>
                <strong>{t("studio_echecTraitement")}</strong> — {photo.erreur}
              </p>
              {estEchecStructurelNonRecuperable(photo.erreur) ? (
                <p className={styles.erreurPhoto}>{t("studio_echecNonRecuperable")}</p>
              ) : (
                <>
                  {erreurReessai && <p className={styles.erreurPhoto}>{erreurReessai}</p>}
                  <button
                    type="button"
                    className={styles.boutonReessayer}
                    disabled={reessaiEnCours}
                    onClick={reessayer}
                  >
                    {reessaiEnCours ? t("studio_reessaiEnCours") : t("studio_actionReessayer")}
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {photo.statut !== "ECHEC" &&
        (photo.concepts.length === 0 ? (
          <p className={styles.texteAttente}>
            {photo.statut === "IMPORTEE" ? t("studio_enFileAttente") : t("studio_traitementEnCours")}
          </p>
        ) : (
          <div className={styles.grilleConceptsGalerie}>
            {photo.concepts.map((concept) => (
              <CarteConceptGalerie
                key={concept.id}
                photo={photo}
                concept={concept}
                siblings={photo.concepts.filter((c) => c.id !== concept.id)}
                apiBase={apiBase}
                fetcher={fetcher}
                onChange={onChange}
              />
            ))}
          </div>
        ))}

      <DirecteurArtistique photo={photo} apiBase={apiBase} fetcher={fetcher} onChange={onChange} />
    </section>
  );
}

function CarteConceptGalerie({
  photo,
  concept,
  siblings,
  apiBase,
  fetcher,
  onChange,
}: {
  photo: Photo;
  concept: Concept;
  siblings: Concept[];
  apiBase: string;
  fetcher: Fetcher;
  onChange: () => void;
}) {
  const { t } = useLocale();
  const [modal, setModal] = useState<null | "zoom" | "avantApres" | "historique" | "combiner" | "regenerer" | "zone">(
    null,
  );
  const [envoi, setEnvoi] = useState(false);
  const [erreurLocale, setErreurLocale] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<Revision[] | null>(null);
  const [curseurAvantApres, setCurseurAvantApres] = useState(50);
  const [parametres, setParametres] = useState<ParametresRegeneration>(() => parametresInitiaux(concept));

  // Correction par zone masquée (19 déc. 2026, §11) — met en file un travail
  // du pont Affinity avec un rectangle précis, voir affinity-scripts.ts
  // (recette "edition-generative-ia-canva-v1", paramètre facultatif
  // "zoneSelectionnee"). N'applique RIEN ici : la correction réelle attend
  // un agent-pont connecté à Affinity (voir le Centre Affinity, "bientôt
  // disponible") — jamais un résultat instantané simulé localement.
  const [zoneSelection, setZoneSelection] = useState<{ x: number; y: number; largeur: number; hauteur: number } | null>(
    null,
  );
  const [glissementActif, setGlissementActif] = useState<{ x0: number; y0: number } | null>(null);
  const [consigneZone, setConsigneZone] = useState("");
  const [zoneEnvoyee, setZoneEnvoyee] = useState(false);

  function demarrerGlissement(e: MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setGlissementActif({ x0: x, y0: y });
    setZoneSelection({ x, y, largeur: 0, hauteur: 0 });
  }

  function deplacerGlissement(e: MouseEvent<HTMLDivElement>) {
    if (!glissementActif) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    setZoneSelection({
      x: Math.min(glissementActif.x0, x),
      y: Math.min(glissementActif.y0, y),
      largeur: Math.abs(x - glissementActif.x0),
      hauteur: Math.abs(y - glissementActif.y0),
    });
  }

  function terminerGlissement() {
    setGlissementActif(null);
  }

  async function envoyerCorrectionZone() {
    if (!zoneSelection || zoneSelection.largeur <= 0 || zoneSelection.hauteur <= 0 || !consigneZone.trim()) return;
    setEnvoi(true);
    setErreurLocale(null);
    const arrondi = (n: number) => Math.round(n * 1000) / 1000;
    try {
      await fetcher.post(`${apiBase}/photos/${photo.id}/affinity-jobs`, {
        scriptId: "edition-generative-ia-canva-v1",
        conceptId: concept.id,
        parametres: {
          consigne: consigneZone.trim(),
          zoneSelectionnee: [zoneSelection.x, zoneSelection.y, zoneSelection.largeur, zoneSelection.hauteur]
            .map(arrondi)
            .join(","),
        },
      });
      setZoneEnvoyee(true);
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setEnvoi(false);
    }
  }

  async function basculerSelection() {
    setEnvoi(true);
    setErreurLocale(null);
    try {
      await fetcher.post(`${apiBase}/concepts/${concept.id}/selection`, { selectionnee: !concept.selectionnee });
      onChange();
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setEnvoi(false);
    }
  }

  async function ouvrirHistorique() {
    setModal("historique");
    setRevisions(null);
    try {
      const liste = await fetcher.get<Revision[]>(`${apiBase}/concepts/${concept.id}/revisions`);
      setRevisions(liste);
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    }
  }

  async function restaurer(revisionId: string) {
    setEnvoi(true);
    setErreurLocale(null);
    try {
      await fetcher.post(`${apiBase}/concepts/${concept.id}/revisions/${revisionId}/restaurer`);
      setModal(null);
      onChange();
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setEnvoi(false);
    }
  }

  async function appliquerRegeneration() {
    setEnvoi(true);
    setErreurLocale(null);
    try {
      await fetcher.post(`${apiBase}/concepts/${concept.id}/regenerer`, parametres);
      setModal(null);
      onChange();
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setEnvoi(false);
    }
  }

  async function combinerAvec(autreId: string) {
    setEnvoi(true);
    setErreurLocale(null);
    try {
      await fetcher.post(`${apiBase}/photos/${photo.id}/combiner`, {
        conceptLumiereId: concept.id,
        conceptCouleurId: autreId,
      });
      setModal(null);
      onChange();
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className={styles.carteConceptGalerie}>
      <div className={styles.imageConceptEnveloppe}>
        {concept.previewUrl ? (
          <img src={concept.previewUrl} alt={concept.nom} className={styles.imageConceptGalerie} />
        ) : (
          <div className={styles.imagePlaceholder} />
        )}
        {concept.selectionnee && <span className={styles.badgeSelectionnee}>{t("studio_selectionnee")}</span>}
      </div>

      <div className={styles.infosConceptGalerie}>
        <p className={styles.nomConceptGalerie}>
          <span className={styles.codeConceptGalerie}>{concept.code}</span> {concept.nom}
        </p>
        <p className={styles.intentionConcept}>{concept.intention}</p>
        {concept.qualiteVerdict && (
          <p className={styles[`verdict${concept.qualiteVerdict}`]}>
            {t(LIBELLES_VERDICT[concept.qualiteVerdict])} — {concept.qualiteTotal}/100
          </p>
        )}

        {erreurLocale && <p className={styles.erreurPhoto}>{erreurLocale}</p>}

        <div className={styles.actionsConceptGalerie}>
          <button type="button" onClick={() => setModal("zoom")}>
            {t("studio_actionZoom")}
          </button>
          <button type="button" onClick={() => setModal("avantApres")}>
            {t("studio_actionAvantApres")}
          </button>
          <button type="button" onClick={ouvrirHistorique}>
            {t("studio_actionHistorique")}
          </button>
          <button type="button" onClick={() => setModal("regenerer")}>
            {t("studio_actionRegenerer")}
          </button>
          <button
            type="button"
            onClick={() => {
              setZoneSelection(null);
              setConsigneZone("");
              setZoneEnvoyee(false);
              setModal("zone");
            }}
          >
            {t("studio_actionCorrigerZone")}
          </button>
          {siblings.length > 0 && (
            <button type="button" onClick={() => setModal("combiner")}>
              {t("studio_actionCombiner")}
            </button>
          )}
          <button type="button" onClick={basculerSelection} disabled={envoi}>
            {concept.selectionnee ? t("studio_actionDeselectionner") : t("studio_actionSelectionner")}
          </button>
          {concept.exportUrl && (
            <a href={concept.exportUrl} download target="_blank" rel="noreferrer" className={styles.lienExportGalerie}>
              {t("studio_actionExporterHD")}
            </a>
          )}
        </div>
      </div>

      {modal === "zoom" && (
        <Superposition onFermer={() => setModal(null)} titre={concept.nom}>
          <img src={concept.previewUrl ?? photo.originalUrl} alt={concept.nom} className={styles.imageZoom} />
        </Superposition>
      )}

      {modal === "avantApres" && (
        <Superposition onFermer={() => setModal(null)} titre={t("studio_actionAvantApres")}>
          <div className={styles.conteneurAvantApres}>
            <img src={photo.originalUrl} alt="" className={styles.imageAvantApresBase} />
            <div
              className={styles.imageAvantApresDessus}
              style={{ clipPath: `inset(0 ${100 - curseurAvantApres}% 0 0)` }}
            >
              <img src={concept.previewUrl ?? photo.originalUrl} alt="" className={styles.imageAvantApresBase} />
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={curseurAvantApres}
              onChange={(e) => setCurseurAvantApres(Number(e.target.value))}
              className={styles.curseurAvantApres}
            />
          </div>
          <p className={styles.legendeAvantApres}>{t("studio_legendeAvantApres")}</p>
        </Superposition>
      )}

      {modal === "historique" && (
        <Superposition onFermer={() => setModal(null)} titre={t("studio_actionHistorique")}>
          {revisions === null && <p>{t("studio_chargement")}</p>}
          {revisions !== null && revisions.length === 0 && <p>{t("studio_historiqueVide")}</p>}
          <ul className={styles.listeRevisions}>
            {revisions?.map((r) => (
              <li key={r.id} className={styles.ligneRevision}>
                {r.previewUrl && <img src={r.previewUrl} alt="" className={styles.vignetteRevision} />}
                <div>
                  <p>
                    {t("studio_revisionNumero").replace("{n}", String(r.numero))} —{" "}
                    {t(`studio_revisionOrigine_${r.origine}`)}
                  </p>
                  <p className={styles.dateRevision}>{new Date(r.createdAt).toLocaleString()}</p>
                </div>
                <button type="button" disabled={envoi} onClick={() => restaurer(r.id)}>
                  {t("studio_actionRestaurer")}
                </button>
              </li>
            ))}
          </ul>
        </Superposition>
      )}

      {modal === "regenerer" && (
        <Superposition onFermer={() => setModal(null)} titre={t("studio_actionRegenerer")}>
          <p className={styles.noteModal}>{t("studio_noteRegeneration")}</p>
          <div className={styles.formulaireRegeneration}>
            <label>
              {t("studio_parametreContraste")}
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.01}
                value={parametres.pente}
                onChange={(e) => setParametres((p) => ({ ...p, pente: Number(e.target.value) }))}
              />
            </label>
            <label>
              {t("studio_parametreExposition")}
              <input
                type="range"
                min={-60}
                max={60}
                step={1}
                value={parametres.liftExposition}
                onChange={(e) => setParametres((p) => ({ ...p, liftExposition: Number(e.target.value) }))}
              />
            </label>
            <label>
              {t("studio_parametreChaleur")}
              <input
                type="range"
                min={-30}
                max={30}
                step={1}
                value={parametres.rechauffement}
                disabled={parametres.noirEtBlanc}
                onChange={(e) => setParametres((p) => ({ ...p, rechauffement: Number(e.target.value) }))}
              />
            </label>
            <label>
              {t("studio_parametreSaturation")}
              <input
                type="range"
                min={0}
                max={2.5}
                step={0.01}
                value={parametres.saturation}
                disabled={parametres.noirEtBlanc}
                onChange={(e) => setParametres((p) => ({ ...p, saturation: Number(e.target.value) }))}
              />
            </label>
            <label>
              {t("studio_parametreNettete")}
              <input
                type="range"
                min={0.1}
                max={3}
                step={0.1}
                value={parametres.sigmaNettete}
                onChange={(e) => setParametres((p) => ({ ...p, sigmaNettete: Number(e.target.value) }))}
              />
            </label>
            <label className={styles.caseNoirEtBlanc}>
              <input
                type="checkbox"
                checked={parametres.noirEtBlanc}
                onChange={(e) => setParametres((p) => ({ ...p, noirEtBlanc: e.target.checked }))}
              />
              {t("studio_parametreNoirEtBlanc")}
            </label>
          </div>
          <button type="button" className={styles.boutonAppliquer} disabled={envoi} onClick={appliquerRegeneration}>
            {envoi ? t("studio_qualiteEnvoiEnCours") : t("studio_actionAppliquerRegeneration")}
          </button>
        </Superposition>
      )}

      {modal === "zone" && (
        <Superposition onFermer={() => setModal(null)} titre={t("studio_actionCorrigerZone")}>
          <p className={styles.noteModal}>{t("studio_noteCorrectionZone")}</p>
          {zoneEnvoyee ? (
            <p className={styles.confirmationZone}>{t("studio_zoneEnvoyeeConfirmation")}</p>
          ) : (
            <>
              <div
                className={styles.conteneurZone}
                onMouseDown={demarrerGlissement}
                onMouseMove={deplacerGlissement}
                onMouseUp={terminerGlissement}
                onMouseLeave={terminerGlissement}
              >
                <img
                  src={concept.previewUrl ?? photo.originalUrl}
                  alt=""
                  className={styles.imageZoneBase}
                  draggable={false}
                />
                {zoneSelection && zoneSelection.largeur > 0 && zoneSelection.hauteur > 0 && (
                  <div
                    className={styles.rectangleZone}
                    style={{
                      left: `${zoneSelection.x * 100}%`,
                      top: `${zoneSelection.y * 100}%`,
                      width: `${zoneSelection.largeur * 100}%`,
                      height: `${zoneSelection.hauteur * 100}%`,
                    }}
                  />
                )}
              </div>
              <label className={styles.champConsigneZone}>
                {t("studio_consigneZone")}
                <input
                  type="text"
                  value={consigneZone}
                  maxLength={300}
                  onChange={(e) => setConsigneZone(e.target.value)}
                  placeholder={t("studio_consigneZonePlaceholder")}
                />
              </label>
              <button
                type="button"
                className={styles.boutonAppliquer}
                disabled={envoi || !zoneSelection || zoneSelection.largeur <= 0 || !consigneZone.trim()}
                onClick={envoyerCorrectionZone}
              >
                {envoi ? t("studio_qualiteEnvoiEnCours") : t("studio_actionEnvoyerCorrectionZone")}
              </button>
            </>
          )}
        </Superposition>
      )}

      {modal === "combiner" && (
        <Superposition onFermer={() => setModal(null)} titre={t("studio_actionCombiner")}>
          <p className={styles.noteModal}>{t("studio_noteCombinaison")}</p>
          <ul className={styles.listeCombiner}>
            {siblings.map((s) => (
              <li key={s.id}>
                <button type="button" disabled={envoi} onClick={() => combinerAvec(s.id)} className={styles.optionCombiner}>
                  {s.previewUrl && <img src={s.previewUrl} alt="" className={styles.vignetteCombiner} />}
                  <span>{s.nom}</span>
                </button>
              </li>
            ))}
          </ul>
        </Superposition>
      )}
    </div>
  );
}

function Superposition({ titre, onFermer, children }: { titre: string; onFermer: () => void; children: ReactNode }) {
  return (
    <div className={styles.superposition} role="dialog" aria-modal="true" aria-label={titre}>
      <div className={styles.boiteSuperposition}>
        <div className={styles.enteteSuperposition}>
          <h3>{titre}</h3>
          <button type="button" onClick={onFermer} className={styles.boutonFermer} aria-label="Fermer">
            ×
          </button>
        </div>
        <div className={styles.corpsSuperposition}>{children}</div>
      </div>
    </div>
  );
}
