"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/LocaleContext";
import { estEchecStructurelNonRecuperable } from "./erreurs-photo";
import styles from "./StudioWorkspace.module.css";

/**
 * Interface commune du Studio Créatif IA — premier incrément (19 déc. 2026).
 * Partagée entre l'accès indépendant (/studio, voir studio-client.ts) et
 * l'accès intégré boutique (/studio-gestion, panneau Gestion) : même
 * composant, seul le client HTTP (`fetcher`/`uploaderFichier`) change, pour
 * que les deux accès restent IDENTIQUEMENT à jour sans dupliquer la logique
 * (voir studio.service.ts côté API pour la raison des deux accès).
 */

// Types exportés (19 déc. 2026) : réutilisés tels quels par
// GalerieValidation.tsx (espace de travail "Galerie / Validation", §11 du
// cahier des charges) pour éviter deux définitions qui pourraient diverger
// de ce que renvoie réellement l'API.
export interface ErreurApi extends Error {
  statusCode?: number;
}

export interface ProjetResume {
  id: string;
  nom: string;
  createdAt: string;
  _count?: { photos: number };
}

export interface Diagnostic {
  largeur: number;
  hauteur: number;
  format: string;
  luminanceMoyenne: number;
  ecartTypeContraste: number;
  nettete: number;
  entropie: number;
  dominante: { r: number; g: number; b: number };
}

// Grille qualité à 100 points (19 déc. 2026, §13 du cahier des charges,
// étape 5 "Qualité") — voir qualite.ts côté API pour la liste fermée des
// 10 critères (CRITERES_QUALITE) ; ce type miroir ne redéfinit rien, il
// reflète seulement ce que le serveur renvoie.
export interface CritereQualite {
  cle: string;
  libelle: string;
  pointsMax: number;
  pointsObtenus: number | null;
  automatique: boolean;
  commentaire: string | null;
}

export type VerdictQualite = "CANDIDAT_PREMIUM" | "CORRECTION_CIBLEE" | "REPRISE" | "REJET";

export interface Concept {
  id: string;
  // "EXTRA" ajouté le 19 déc. 2026 (§11 : "combiner") — variante combinée
  // ou régénérée librement, voir studio.service.ts::combinerConcepts côté
  // API ; jamais garantie unique par photo contrairement à A/B/C.
  code: "A" | "B" | "C" | "EXTRA";
  nom: string;
  intention: string;
  recette: string;
  parametres?: Record<string, unknown>;
  previewUrl: string | null;
  exportUrl: string | null;
  qualiteCriteres: CritereQualite[] | null;
  qualiteTotal: number | null;
  qualiteVerdict: VerdictQualite | null;
  qualiteDefautCritique: boolean;
  // "Sélection" (19 déc. 2026, §11) — purement déclaratif côté serveur, voir
  // studio.service.ts::definirSelectionConcept.
  selectionnee?: boolean;
}

export interface Photo {
  id: string;
  originalUrl: string;
  statut: "IMPORTEE" | "ANALYSEE" | "EN_PRODUCTION" | "PRETE" | "ECHEC";
  diagnostic: Diagnostic | null;
  erreur: string | null;
  concepts: Concept[];
}

// Pont Affinity (19 déc. 2026) — voir AffinityBridgeJob côté API
// (studio.service.ts, affinity-scripts.ts). Le travail réel se fait sur
// l'ordinateur relié à ce compte (Affinity + IA Canva) ; cette interface ne
// fait que demander un travail et afficher son statut/résultat.
export type AffinityJobType =
  | "RETOUCHE_PRO"
  | "GENERATION_IA_CANVA"
  | "EDITION_GENERATIVE_IA_CANVA"
  | "SUPPRESSION_ARRIERE_PLAN"
  | "SELECTION_SUJET";

export type AffinityJobStatut = "EN_ATTENTE" | "EN_COURS" | "TERMINE" | "ECHEC" | "ANNULE";

export interface AffinityJob {
  id: string;
  type: AffinityJobType;
  statut: AffinityJobStatut;
  scriptId: string;
  conceptId: string | null;
  parametres: Record<string, string> | null;
  resultatUrl: string | null;
  erreur: string | null;
  createdAt: string;
}

// Doit rester synchronisé avec RECETTES_AFFINITY (affinity-scripts.ts côté
// API) — scriptId fermé, jamais inventé côté client.
const RECETTES_AFFINITY_UI: { scriptId: string; labelKey: string; besoinConsigne: boolean }[] = [
  { scriptId: "retouche-pro-v1", labelKey: "studio_affinityRetouchePro", besoinConsigne: false },
  { scriptId: "generation-ia-canva-v1", labelKey: "studio_affinityGeneration", besoinConsigne: true },
  { scriptId: "edition-generative-ia-canva-v1", labelKey: "studio_affinityEdition", besoinConsigne: true },
  { scriptId: "suppression-arriere-plan-v1", labelKey: "studio_affinitySuppressionFond", besoinConsigne: false },
  { scriptId: "selection-sujet-v1", labelKey: "studio_affinitySelectionSujet", besoinConsigne: false },
];

export interface ProjetDetail extends ProjetResume {
  photos: Photo[];
}

export interface Fetcher {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  // Export / Paramètres (§11) — mise à jour des réglages d'un projet
  // (voir ExportParametres.tsx). Les deux clients concrets (studio-client.ts
  // pour l'accès indépendant, api.ts pour l'accès boutique) l'exposent déjà.
  patch<T>(path: string, body?: unknown): Promise<T>;
  // Retrait d'une photo (20 déc. 2026) — les deux clients concrets
  // l'exposent déjà (studioApi.delete, api.delete).
  delete<T>(path: string): Promise<T>;
}

export function StudioWorkspace({
  apiBase,
  fetcher,
  uploaderFichier,
  obtenirJeton,
}: {
  apiBase: string;
  fetcher: Fetcher;
  uploaderFichier: (uploadUrl: string, fichier: File) => Promise<void>;
  // Pont Affinity (19 déc. 2026) : permet de copier le jeton de CE compte
  // (déjà présent en mémoire/localStorage pour les appels normaux) afin de
  // l'utiliser dans une tâche planifiée externe (agent-pont) — jamais
  // affiché en clair à l'écran, uniquement copié dans le presse-papiers.
  obtenirJeton: () => string | null;
}) {
  const { t } = useLocale();
  const [projets, setProjets] = useState<ProjetResume[] | null>(null);
  const [projetActif, setProjetActif] = useState<ProjetDetail | null>(null);
  const [nomNouveauProjet, setNomNouveauProjet] = useState("");
  const [creation, setCreation] = useState(false);
  const [envoiEnCours, setEnvoiEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [jetonCopie, setJetonCopie] = useState(false);

  async function copierJetonPontAffinity() {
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

  async function chargerProjets() {
    try {
      const liste = await fetcher.get<ProjetResume[]>(`${apiBase}/projects`);
      setProjets(liste);
    } catch (e) {
      setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    }
  }

  useEffect(() => {
    chargerProjets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  async function ouvrirProjet(id: string) {
    setErreur(null);
    try {
      const detail = await fetcher.get<ProjetDetail>(`${apiBase}/projects/${id}`);
      setProjetActif(detail);
    } catch (e) {
      setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    }
  }

  // Étape 6 "Industrialisation" (19 déc. 2026) — depuis que ajouterPhoto()
  // ne traite plus les photos en ligne (voir studio-processing.service.ts
  // côté API), une photo fraîchement importée reste IMPORTEE puis
  // EN_PRODUCTION pendant que le worker en tâche de fond s'en occupe ;
  // sans ce polling l'écran resterait figé sur "en file d'attente" jusqu'au
  // prochain rechargement manuel de la page. Même convention que le
  // polling des jobs Affinity plus bas (PontAffinity) : on ne scrute que
  // tant qu'il reste vraiment quelque chose à attendre, jamais en continu.
  useEffect(() => {
    if (!projetActif) return;
    const aDesPhotosEnTraitement = projetActif.photos.some(
      (p) => p.statut === "IMPORTEE" || p.statut === "EN_PRODUCTION" || p.statut === "ANALYSEE",
    );
    if (!aDesPhotosEnTraitement) return;
    const minuteur = setInterval(() => ouvrirProjet(projetActif.id), 4000);
    return () => clearInterval(minuteur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projetActif?.id, projetActif?.photos]);

  async function creerProjet(e: React.FormEvent) {
    e.preventDefault();
    if (!nomNouveauProjet.trim()) return;
    setCreation(true);
    setErreur(null);
    try {
      const projet = await fetcher.post<ProjetResume>(`${apiBase}/projects`, { nom: nomNouveauProjet.trim() });
      setNomNouveauProjet("");
      await chargerProjets();
      await ouvrirProjet(projet.id);
    } catch (e) {
      setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setCreation(false);
    }
  }

  // Étape 6 "Industrialisation" (cahier des charges §15 : "10 photos ×
  // 3 variantes"). Le lot précédent était plafonné à 3 parce que le
  // traitement était synchrone (voir studio.service.ts avant le 19 déc.
  // 2026) : chaque photo coûtait plusieurs secondes DANS la requête HTTP,
  // donc au-delà de 3 fichiers le navigateur risquait le timeout. Le
  // traitement tourne maintenant en tâche de fond (StudioProcessingService
  // côté API, voir studio.module.ts) : l'étape coûteuse — diagnostic +
  // 3 recettes sharp — ne bloque plus la requête d'import. La limite ici
  // n'est donc plus un palier technique mais une marge de confort pour
  // l'étape 6 (10 photos visées) : on borne à 15 pour éviter qu'un import
  // par dossier entier (ex. centaines de fichiers) ne sature la file.
  const MAX_PHOTOS_PAR_IMPORT = 15;

  async function importerPhotos(fichiers: FileList | null) {
    if (!fichiers || fichiers.length === 0 || !projetActif) return;
    const tousLesFichiers = Array.from(fichiers);
    const lot = tousLesFichiers.slice(0, MAX_PHOTOS_PAR_IMPORT);
    setErreur(
      tousLesFichiers.length > MAX_PHOTOS_PAR_IMPORT
        ? t("studio_lotTropGrand").replace("{n}", String(MAX_PHOTOS_PAR_IMPORT))
        : null,
    );
    setEnvoiEnCours(true);
    try {
      for (const fichier of lot) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(fichier.type)) {
          setErreur(t("studio_formatNonSupporte"));
          continue;
        }
        const { uploadUrl, publicUrl, key } = await fetcher.post<{
          uploadUrl: string;
          publicUrl: string;
          key: string;
        }>(`${apiBase}/projects/${projetActif.id}/photos/upload-url`, { contentType: fichier.type });
        await uploaderFichier(uploadUrl, fichier);
        // Chaque création renvoie IMMÉDIATEMENT (statut IMPORTEE) — le
        // traitement réel (diagnostic + 3 concepts) est repris en tâche de
        // fond par StudioProcessingService ; voir le polling ci-dessus
        // (useEffect sur projetActif.photos) qui rafraîchit l'écran au fur
        // et à mesure que chaque photo du lot devient PRETE/ECHEC.
        await fetcher.post(`${apiBase}/projects/${projetActif.id}/photos`, {
          key,
          publicUrl,
          contentType: fichier.type,
        });
      }
      await ouvrirProjet(projetActif.id);
      await chargerProjets();
    } catch (e) {
      setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setEnvoiEnCours(false);
    }
  }

  return (
    <>
      <div className={styles.bandeauJetonPont}>
        <p>{t("studio_affinityJetonIntro")}</p>
        <button type="button" className={styles.boutonJetonPont} onClick={copierJetonPontAffinity}>
          {jetonCopie ? t("studio_affinityJetonCopie") : t("studio_affinityCopierJeton")}
        </button>
      </div>
      <div className={styles.cadre}>
        <div className={styles.colonneProjets}>
        <h2 className={styles.titreColonne}>{t("studio_mesProjets")}</h2>
        <form className={styles.formulaireProjet} onSubmit={creerProjet}>
          <input
            type="text"
            value={nomNouveauProjet}
            onChange={(e) => setNomNouveauProjet(e.target.value)}
            placeholder={t("studio_nomNouveauProjet")}
            maxLength={120}
          />
          <button type="submit" disabled={creation || !nomNouveauProjet.trim()} className={styles.boutonPrimaire}>
            {creation ? t("studio_creationEnCours") : t("studio_creerProjet")}
          </button>
        </form>

        {projets === null && <p className={styles.texteAttente}>{t("studio_chargement")}</p>}
        {projets !== null && projets.length === 0 && <p className={styles.texteAttente}>{t("studio_aucunProjet")}</p>}
        <ul className={styles.listeProjets}>
          {projets?.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className={`${styles.ligneProjet} ${projetActif?.id === p.id ? styles.ligneProjetActive : ""}`}
                onClick={() => ouvrirProjet(p.id)}
              >
                <span>{p.nom}</span>
                <span className={styles.compteurPhotos}>{p._count?.photos ?? 0}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.colonneAtelier}>
        {erreur && <div className={styles.erreur}>{erreur}</div>}

        {!projetActif && <p className={styles.texteAttente}>{t("studio_choisirOuCreerProjet")}</p>}

        {projetActif && (
          <>
            <div className={styles.enteteAtelier}>
              <h2>{projetActif.nom}</h2>
              <label className={styles.boutonPrimaire}>
                {envoiEnCours ? t("studio_traitementEnCours") : t("studio_importerPhotos")}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  hidden
                  disabled={envoiEnCours}
                  onChange={(e) => importerPhotos(e.target.files)}
                />
              </label>
            </div>
            <p className={styles.note}>{t("studio_noteIncrement")}</p>

            {projetActif.photos.length === 0 && <p className={styles.texteAttente}>{t("studio_aucunePhoto")}</p>}

            <div className={styles.listePhotos}>
              {projetActif.photos.map((photo) => (
                <PhotoCard
                  key={photo.id}
                  photo={photo}
                  apiBase={apiBase}
                  fetcher={fetcher}
                  uploaderFichier={uploaderFichier}
                  onChange={() => ouvrirProjet(projetActif.id)}
                />
              ))}
            </div>
          </>
        )}
      </div>
      </div>
    </>
  );
}

function PhotoCard({
  photo,
  apiBase,
  fetcher,
  uploaderFichier,
  onChange,
}: {
  photo: Photo;
  apiBase: string;
  fetcher: Fetcher;
  uploaderFichier: (uploadUrl: string, fichier: File) => Promise<void>;
  onChange: () => void;
}) {
  const { t } = useLocale();
  const [reessaiEnCours, setReessaiEnCours] = useState(false);
  const [erreurReessai, setErreurReessai] = useState<string | null>(null);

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

  if (photo.statut === "ECHEC") {
    return (
      <div className={styles.cartePhoto}>
        <img src={photo.originalUrl} alt="" className={styles.vignetteOriginale} />
        <div className={styles.blocEchec}>
          <strong>{t("studio_echecTraitement")}</strong>
          <p>{photo.erreur}</p>
          {estEchecStructurelNonRecuperable(photo.erreur) ? (
            <p>{t("studio_echecNonRecuperable")}</p>
          ) : (
            <>
              {erreurReessai && <p>{erreurReessai}</p>}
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
          <BlocSuppressionPhoto photo={photo} apiBase={apiBase} fetcher={fetcher} onChange={onChange} />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.cartePhoto}>
      <div className={styles.ligneOriginalDiagnostic}>
        <img src={photo.originalUrl} alt="" className={styles.vignetteOriginale} />
        {photo.diagnostic && (
          <dl className={styles.diagnostic}>
            <div>
              <dt>{t("studio_diagDimensions")}</dt>
              <dd>
                {photo.diagnostic.largeur}×{photo.diagnostic.hauteur}px · {photo.diagnostic.format.toUpperCase()}
              </dd>
            </div>
            <div>
              <dt>{t("studio_diagExposition")}</dt>
              <dd>{Math.round(photo.diagnostic.luminanceMoyenne)}/255</dd>
            </div>
            <div>
              <dt>{t("studio_diagContraste")}</dt>
              <dd>{Math.round(photo.diagnostic.ecartTypeContraste)}/255</dd>
            </div>
            <div>
              <dt>{t("studio_diagNettete")}</dt>
              <dd>{photo.diagnostic.nettete}</dd>
            </div>
          </dl>
        )}
      </div>

      <div className={styles.grilleConcepts}>
        {photo.concepts.map((concept) => (
          <div key={concept.id} className={styles.carteConcept}>
            {concept.previewUrl && <img src={concept.previewUrl} alt={concept.nom} className={styles.imageConcept} />}
            <div className={styles.infosConcept}>
              <span className={styles.codeConcept}>{concept.code}</span>
              <strong>{concept.nom}</strong>
              <p>{concept.intention}</p>
              {concept.exportUrl && (
                <a href={concept.exportUrl} download target="_blank" rel="noreferrer" className={styles.lienExport}>
                  {t("studio_exporter")}
                </a>
              )}
              <GrilleQualiteConcept concept={concept} apiBase={apiBase} fetcher={fetcher} />
            </div>
          </div>
        ))}
        {photo.concepts.length === 0 && (
          <p className={styles.texteAttente}>
            {photo.statut === "IMPORTEE" ? t("studio_enFileAttente") : t("studio_traitementEnCours")}
          </p>
        )}
      </div>

      <PontAffinity photo={photo} apiBase={apiBase} fetcher={fetcher} uploaderFichier={uploaderFichier} />
      <BlocSuppressionPhoto photo={photo} apiBase={apiBase} fetcher={fetcher} onChange={onChange} />
    </div>
  );
}

/**
 * Retrait d'une photo (20 déc. 2026, signalement "aucune option pour le
 * retrait... des images chargées ou dans galerie") — partagé entre les deux
 * branches de PhotoCard (ECHEC et normale) puisqu'une photo doit pouvoir
 * être retirée quel que soit son statut. Révélation en deux temps (bouton
 * discret → confirmation), même convention que SupprimerCompte.tsx/
 * GalerieValidation.tsx, jamais un `confirm()` natif.
 */
function BlocSuppressionPhoto({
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
  const [suppressionDemandee, setSuppressionDemandee] = useState(false);
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);
  const [erreurSuppression, setErreurSuppression] = useState<string | null>(null);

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

  if (!suppressionDemandee) {
    return (
      <button type="button" className={styles.lienSuppression} onClick={() => setSuppressionDemandee(true)}>
        {t("studio_supprimerPhoto")}
      </button>
    );
  }

  return (
    <p className={styles.confirmationSuppression}>
      {t("studio_confirmerSuppressionPhoto")}{" "}
      <button type="button" className={styles.lienSuppression} disabled={suppressionEnCours} onClick={supprimer}>
        {suppressionEnCours ? t("studio_suppressionEnCours") : t("studio_confirmerOui")}
      </button>{" "}
      <button type="button" className={styles.lienAnnuler} onClick={() => setSuppressionDemandee(false)}>
        {t("studio_annuler")}
      </button>
      {erreurSuppression && <span className={styles.erreurSuppressionInline}> — {erreurSuppression}</span>}
    </p>
  );
}

function PontAffinity({
  photo,
  apiBase,
  fetcher,
  uploaderFichier,
}: {
  photo: Photo;
  apiBase: string;
  fetcher: Fetcher;
  uploaderFichier: (uploadUrl: string, fichier: File) => Promise<void>;
}) {
  const { t } = useLocale();
  const [jobs, setJobs] = useState<AffinityJob[] | null>(null);
  const [scriptIdChoisi, setScriptIdChoisi] = useState(RECETTES_AFFINITY_UI[0].scriptId);
  const [conceptChoisi, setConceptChoisi] = useState("");
  const [consigne, setConsigne] = useState("");
  const [demandeEnCours, setDemandeEnCours] = useState(false);
  const [jobEnImport, setJobEnImport] = useState<string | null>(null);
  const [jobEnEchec, setJobEnEchec] = useState<string | null>(null);
  const [motifEchec, setMotifEchec] = useState("");
  const [erreurLocale, setErreurLocale] = useState<string | null>(null);

  const recette = RECETTES_AFFINITY_UI.find((r) => r.scriptId === scriptIdChoisi) ?? RECETTES_AFFINITY_UI[0];

  async function chargerJobs() {
    try {
      const liste = await fetcher.get<AffinityJob[]>(`${apiBase}/photos/${photo.id}/affinity-jobs`);
      setJobs(liste);
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    }
  }

  useEffect(() => {
    chargerJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo.id]);

  // Tant qu'un travail est en attente/en cours, on réinterroge périodiquement
  // — c'est l'agent planifié (ou une intervention manuelle) qui le fait
  // avancer depuis l'ordinateur relié, jamais ce navigateur lui-même.
  useEffect(() => {
    const aUnTravailActif = jobs?.some((j) => j.statut === "EN_ATTENTE" || j.statut === "EN_COURS");
    if (!aUnTravailActif) return;
    const minuteur = setInterval(chargerJobs, 5000);
    return () => clearInterval(minuteur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs]);

  async function demanderTravail(e: React.FormEvent) {
    e.preventDefault();
    if (recette.besoinConsigne && !consigne.trim()) return;
    setDemandeEnCours(true);
    setErreurLocale(null);
    try {
      await fetcher.post(`${apiBase}/photos/${photo.id}/affinity-jobs`, {
        scriptId: recette.scriptId,
        conceptId: conceptChoisi || undefined,
        parametres: recette.besoinConsigne ? { consigne: consigne.trim() } : undefined,
      });
      setConsigne("");
      await chargerJobs();
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setDemandeEnCours(false);
    }
  }

  // Appelable aussi bien par le propriétaire (dépôt manuel du fichier
  // retouché) que par l'agent planifié piloté par contrôle d'ordinateur —
  // un seul chemin de clôture, jamais deux implémentations à maintenir.
  async function importerResultat(jobId: string, fichier: File) {
    setJobEnImport(jobId);
    setErreurLocale(null);
    try {
      const { uploadUrl, publicUrl, key } = await fetcher.post<{
        uploadUrl: string;
        publicUrl: string;
        key: string;
      }>(`/studio/affinity-jobs/${jobId}/resultat-url`, { contentType: fichier.type });
      await uploaderFichier(uploadUrl, fichier);
      await fetcher.post(`/studio/affinity-jobs/${jobId}/terminer`, { resultatKey: key, resultatUrl: publicUrl });
      await chargerJobs();
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setJobEnImport(null);
    }
  }

  async function envoyerEchec(jobId: string) {
    if (!motifEchec.trim()) return;
    setErreurLocale(null);
    try {
      await fetcher.post(`/studio/affinity-jobs/${jobId}/echouer`, { erreur: motifEchec.trim() });
      setMotifEchec("");
      setJobEnEchec(null);
      await chargerJobs();
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    }
  }

  return (
    <div className={styles.pontAffinity}>
      <h3 className={styles.titrePontAffinity}>{t("studio_affinityTitre")}</h3>
      <p className={styles.notePontAffinity}>{t("studio_affinityIntro")}</p>

      <form className={styles.formulairePontAffinity} onSubmit={demanderTravail}>
        <select value={scriptIdChoisi} onChange={(e) => setScriptIdChoisi(e.target.value)}>
          {RECETTES_AFFINITY_UI.map((r) => (
            <option key={r.scriptId} value={r.scriptId}>
              {t(r.labelKey)}
            </option>
          ))}
        </select>

        {photo.concepts.length > 0 && (
          <select
            value={conceptChoisi}
            onChange={(e) => setConceptChoisi(e.target.value)}
            aria-label={t("studio_affinityConceptOptionnel")}
          >
            <option value="">{t("studio_affinityConceptAucun")}</option>
            {photo.concepts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.nom}
              </option>
            ))}
          </select>
        )}

        {recette.besoinConsigne && (
          <input
            type="text"
            value={consigne}
            onChange={(e) => setConsigne(e.target.value)}
            placeholder={t("studio_affinityConsignePlaceholder")}
            maxLength={500}
          />
        )}

        <button
          type="submit"
          className={styles.boutonPrimaire}
          disabled={demandeEnCours || (recette.besoinConsigne && !consigne.trim())}
        >
          {demandeEnCours ? t("studio_affinityDemandeEnCours") : t("studio_affinityDemander")}
        </button>
      </form>

      {erreurLocale && <div className={styles.erreur}>{erreurLocale}</div>}

      {jobs !== null && jobs.length === 0 && <p className={styles.texteAttente}>{t("studio_affinityAucunTravail")}</p>}

      {jobs !== null && jobs.length > 0 && (
        <ul className={styles.listeTravauxAffinity}>
          {jobs.map((job) => (
            <li key={job.id} className={styles.ligneTravailAffinity}>
              <span className={`${styles.statutTravailAffinity} ${styles[`statut${job.statut}`]}`}>
                {t(`studio_affinityStatut${libellecleStatut(job.statut)}`)}
              </span>
              <span>{t(RECETTES_AFFINITY_UI.find((r) => r.scriptId === job.scriptId)?.labelKey ?? "")}</span>

              {job.statut === "TERMINE" && job.resultatUrl && (
                <a href={job.resultatUrl} download target="_blank" rel="noreferrer" className={styles.lienExport}>
                  {t("studio_affinityVoirResultat")}
                </a>
              )}

              {job.statut === "ECHEC" && job.erreur && <p className={styles.erreurTravailAffinity}>{job.erreur}</p>}

              {(job.statut === "EN_ATTENTE" || job.statut === "EN_COURS") && (
                <div className={styles.actionsTravailAffinity}>
                  <label className={styles.lienExport}>
                    {jobEnImport === job.id ? t("studio_affinityImportEnCours") : t("studio_affinityImporterResultat")}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      hidden
                      disabled={jobEnImport === job.id}
                      onChange={(e) => {
                        const fichier = e.target.files?.[0];
                        if (fichier) importerResultat(job.id, fichier);
                      }}
                    />
                  </label>

                  {jobEnEchec === job.id ? (
                    <span className={styles.formulaireEchecAffinity}>
                      <input
                        type="text"
                        value={motifEchec}
                        onChange={(e) => setMotifEchec(e.target.value)}
                        placeholder={t("studio_affinityMotifEchecPlaceholder")}
                      />
                      <button type="button" onClick={() => envoyerEchec(job.id)} disabled={!motifEchec.trim()}>
                        {t("studio_affinityEnvoyer")}
                      </button>
                    </span>
                  ) : (
                    <button type="button" className={styles.lienExport} onClick={() => setJobEnEchec(job.id)}>
                      {t("studio_affinitySignalerEchec")}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function libellecleStatut(statut: AffinityJobStatut): string {
  // EN_ATTENTE -> "EnAttente", EN_COURS -> "EnCours", etc. (clés i18n
  // studio_affinityStatutEnAttente...) — évite cinq clés dupliquées en dur.
  return statut
    .toLowerCase()
    .split("_")
    .map((mot) => mot.charAt(0).toUpperCase() + mot.slice(1))
    .join("");
}

const LIBELLES_VERDICT_QUALITE: Record<VerdictQualite, string> = {
  CANDIDAT_PREMIUM: "studio_qualiteVerdictCandidatPremium",
  CORRECTION_CIBLEE: "studio_qualiteVerdictCorrectionCiblee",
  REPRISE: "studio_qualiteVerdictReprise",
  REJET: "studio_qualiteVerdictRejet",
};

/**
 * Grille qualité à 100 points (19 déc. 2026, §13 du cahier des charges,
 * étape 5 "Qualité") — affiche les 10 critères d'un concept (2 remplis
 * automatiquement par le serveur, 8 à remplir par un humain — voir
 * qualite.ts côté API) et permet de soumettre/ajuster les notes. Repliée
 * par défaut pour ne pas alourdir chaque carte concept ; le badge
 * (total/verdict, ou "à compléter") reste toujours visible.
 */
function GrilleQualiteConcept({
  concept,
  apiBase,
  fetcher,
}: {
  concept: Concept;
  apiBase: string;
  fetcher: Fetcher;
}) {
  const { t } = useLocale();
  const [ouvert, setOuvert] = useState(false);
  const [notes, setNotes] = useState<Record<string, number>>({});
  const [defautCritique, setDefautCritique] = useState(concept.qualiteDefautCritique);
  const [envoiEnCours, setEnvoiEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const criteres = concept.qualiteCriteres ?? [];
  const grilleComplete = criteres.length > 0 && criteres.every((c) => typeof c.pointsObtenus === "number");

  function valeurActuelle(critere: CritereQualite): number {
    if (critere.cle in notes) return notes[critere.cle];
    return critere.pointsObtenus ?? 0;
  }

  async function soumettre() {
    setEnvoiEnCours(true);
    setErreur(null);
    try {
      const criteresSoumis = criteres
        .filter((c) => !c.automatique || c.cle in notes)
        .map((c) => ({ cle: c.cle, pointsObtenus: valeurActuelle(c) }));
      await fetcher.post(`${apiBase}/concepts/${concept.id}/qualite`, {
        criteres: criteresSoumis,
        defautCritique,
      });
      setNotes({});
    } catch (e) {
      setErreur((e as { message?: string }).message ?? t("studio_erreurGenerique"));
    } finally {
      setEnvoiEnCours(false);
    }
  }

  return (
    <div className={styles.grilleQualite}>
      <button type="button" className={styles.boutonGrilleQualite} onClick={() => setOuvert((v) => !v)}>
        {grilleComplete ? (
          <span className={styles[`verdict${concept.qualiteVerdict}`]}>
            {concept.qualiteTotal}/100 · {t(LIBELLES_VERDICT_QUALITE[concept.qualiteVerdict as VerdictQualite])}
          </span>
        ) : (
          <span>{t("studio_qualiteACompleter")}</span>
        )}
      </button>

      {ouvert && (
        <div className={styles.detailGrilleQualite}>
          {erreur && <p className={styles.erreur}>{erreur}</p>}
          {criteres.map((critere) => (
            <div key={critere.cle} className={styles.ligneCritereQualite}>
              <span className={styles.libelleCritereQualite}>
                {critere.libelle} <small>/{critere.pointsMax}</small>
              </span>
              {critere.automatique ? (
                <span className={styles.valeurCritereAutomatique} title={critere.commentaire ?? ""}>
                  {critere.pointsObtenus ?? "—"}
                </span>
              ) : (
                <input
                  type="number"
                  min={0}
                  max={critere.pointsMax}
                  value={valeurActuelle(critere)}
                  onChange={(e) =>
                    setNotes((n) => ({
                      ...n,
                      [critere.cle]: Math.max(0, Math.min(critere.pointsMax, Number(e.target.value))),
                    }))
                  }
                />
              )}
            </div>
          ))}
          <label className={styles.ligneDefautCritique}>
            <input
              type="checkbox"
              checked={defautCritique}
              onChange={(e) => setDefautCritique(e.target.checked)}
            />
            {t("studio_qualiteDefautCritique")}
          </label>
          <button type="button" className={styles.boutonPrimaire} onClick={soumettre} disabled={envoiEnCours}>
            {envoiEnCours ? t("studio_qualiteEnvoiEnCours") : t("studio_qualiteEnregistrer")}
          </button>
        </div>
      )}
    </div>
  );
}
