"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/LocaleContext";
import styles from "./StudioWorkspace.module.css";

/**
 * Interface commune du Studio Créatif IA — premier incrément (19 déc. 2026).
 * Partagée entre l'accès indépendant (/studio, voir studio-client.ts) et
 * l'accès intégré boutique (/studio-gestion, panneau Gestion) : même
 * composant, seul le client HTTP (`fetcher`/`uploaderFichier`) change, pour
 * que les deux accès restent IDENTIQUEMENT à jour sans dupliquer la logique
 * (voir studio.service.ts côté API pour la raison des deux accès).
 */

interface ErreurApi extends Error {
  statusCode?: number;
}

interface ProjetResume {
  id: string;
  nom: string;
  createdAt: string;
  _count?: { photos: number };
}

interface Diagnostic {
  largeur: number;
  hauteur: number;
  format: string;
  luminanceMoyenne: number;
  ecartTypeContraste: number;
  nettete: number;
  entropie: number;
  dominante: { r: number; g: number; b: number };
}

interface Concept {
  id: string;
  code: "A" | "B" | "C";
  nom: string;
  intention: string;
  recette: string;
  previewUrl: string | null;
  exportUrl: string | null;
}

interface Photo {
  id: string;
  originalUrl: string;
  statut: "IMPORTEE" | "ANALYSEE" | "EN_PRODUCTION" | "PRETE" | "ECHEC";
  diagnostic: Diagnostic | null;
  erreur: string | null;
  concepts: Concept[];
}

interface ProjetDetail extends ProjetResume {
  photos: Photo[];
}

interface Fetcher {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
}

export function StudioWorkspace({
  apiBase,
  fetcher,
  uploaderFichier,
}: {
  apiBase: string;
  fetcher: Fetcher;
  uploaderFichier: (uploadUrl: string, fichier: File) => Promise<void>;
}) {
  const { t } = useLocale();
  const [projets, setProjets] = useState<ProjetResume[] | null>(null);
  const [projetActif, setProjetActif] = useState<ProjetDetail | null>(null);
  const [nomNouveauProjet, setNomNouveauProjet] = useState("");
  const [creation, setCreation] = useState(false);
  const [envoiEnCours, setEnvoiEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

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

  async function importerPhotos(fichiers: FileList | null) {
    if (!fichiers || fichiers.length === 0 || !projetActif) return;
    // §15 du cahier des charges : "priorise une chaîne verticale complète
    // sur TROIS photos" — ce premier incrément reste volontairement limité
    // à un petit lot à la fois (traitement synchrone, voir studio.service.ts).
    const lot = Array.from(fichiers).slice(0, 3);
    setEnvoiEnCours(true);
    setErreur(null);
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
                <PhotoCard key={photo.id} photo={photo} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function PhotoCard({ photo }: { photo: Photo }) {
  const { t } = useLocale();

  if (photo.statut === "ECHEC") {
    return (
      <div className={styles.cartePhoto}>
        <img src={photo.originalUrl} alt="" className={styles.vignetteOriginale} />
        <div className={styles.blocEchec}>
          <strong>{t("studio_echecTraitement")}</strong>
          <p>{photo.erreur}</p>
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
            </div>
          </div>
        ))}
        {photo.concepts.length === 0 && <p className={styles.texteAttente}>{t("studio_traitementEnCours")}</p>}
      </div>
    </div>
  );
}
