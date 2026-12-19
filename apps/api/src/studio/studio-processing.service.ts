import { Injectable, Logger } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import { analyserPhoto, genererTroisConcepts } from "./recettes";
import { construireGrilleInitiale, calculerSousScoresAutomatiques, calculerTotalEtVerdict } from "./qualite";

/**
 * Étape 6 "Industrialisation" (19 déc. 2026, cahier des charges §15 :
 * "10 photos × 3 variantes, reprise, sécurité, coûts, sauvegarde..."). Avant
 * ce service, StudioService.ajouterPhoto() faisait tout ce travail EN LIGNE
 * dans la requête HTTP — viable pour 1-3 photos (voir §15, étape 2, déjà
 * livrée) mais pas pour un vrai lot de dix : la requête resterait ouverte
 * des dizaines de secondes par photo, et une coupure réseau en cours de
 * route aurait perdu le travail déjà fait sans laisser de trace exploitable.
 *
 * Ce worker tourne en tâche de fond dans le même processus NestJS (pas de
 * nouvelle dépendance payante — ni Redis ni file de messages — conformément
 * à "pas d'abonnement/installation sensible supplémentaire sans accord" du
 * cahier des charges ; même convention que CronJobsService, voir
 * cron/cron-jobs.service.ts, déjà basé sur @nestjs/schedule). Toutes les
 * 5 secondes :
 *   1. Il "récupère" les photos bloquées en EN_PRODUCTION depuis plus de
 *      10 minutes (redémarrage ou crash du serveur en plein traitement —
 *      "reprise après coupure ou fermeture" du cahier des charges) en les
 *      remettant en IMPORTEE pour qu'elles soient reprises au tour suivant.
 *   2. Il réclame jusqu'à MAX_PHOTOS_SIMULTANEES photos IMPORTEE (la plus
 *      ancienne d'abord) via une transition conditionnelle IMPORTEE →
 *      EN_PRODUCTION (updateMany avec la même condition `statut: IMPORTEE`
 *      déjà vérifiée) : sur un seul processus (le cas de ce déploiement),
 *      cela évite tout retraitement en double ; avec plusieurs processus en
 *      parallèle, deux workers pourraient réclamer la même ligne entre le
 *      SELECT et l'UPDATE (fenêtre de course non verrouillée au niveau
 *      base) — acceptable ici (un seul service Railway), mais à revoir
 *      avec un verrou applicatif (SELECT ... FOR UPDATE SKIP LOCKED) avant
 *      toute mise à l'échelle horizontale.
 *   3. Il traite chaque photo réclamée EXACTEMENT comme le faisait
 *      l'ancienne version synchrone de ajouterPhoto() (diagnostic réel +
 *      3 recettes déterministes, voir recettes.ts), puis la fait passer à
 *      PRETE (avec ses 3 StudioConcept) ou ECHEC (avec le message réel,
 *      jamais un blocage invisible).
 *
 * Limite de concurrence volontaire (§12 du cahier des charges : "limiter la
 * concurrence GPU/CPU selon les mesures") — le moteur sharp/libvips est
 * CPU-bound, pas GPU, mais le principe reste : ne jamais lancer toutes les
 * photos d'un lot de front sur un service Railway à ressources limitées.
 */
const MAX_PHOTOS_SIMULTANEES = 2;
const DELAI_RECUPERATION_MS = 10 * 60 * 1000; // 10 minutes

@Injectable()
export class StudioProcessingService {
  private readonly logger = new Logger(StudioProcessingService.name);
  // Protection in-process contre un chevauchement de deux exécutions de ce
  // même tick si un lot particulièrement lent dépassait 5 secondes — la
  // seule garantie nécessaire avec un seul processus Node.
  private traitementEnCours = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  @Interval(5000)
  async tick() {
    if (this.traitementEnCours) return;
    this.traitementEnCours = true;
    try {
      await this.recupererPhotosBloquees();
      await this.traiterLotSuivant();
    } catch (erreur) {
      this.logger.error("STUDIO_WORKER_ERREUR_TICK", erreur as Error);
    } finally {
      this.traitementEnCours = false;
    }
  }

  private async recupererPhotosBloquees() {
    const seuil = new Date(Date.now() - DELAI_RECUPERATION_MS);
    const { count } = await this.prisma.studioPhoto.updateMany({
      where: { statut: "EN_PRODUCTION", updatedAt: { lt: seuil } },
      data: { statut: "IMPORTEE" },
    });
    if (count > 0) {
      this.logger.warn(`STUDIO_WORKER_RECUPERATION ${count} photo(s) remise(s) en file (EN_PRODUCTION bloqué > 10 min)`);
    }
  }

  private async traiterLotSuivant() {
    const candidates = await this.prisma.studioPhoto.findMany({
      where: { statut: "IMPORTEE" },
      orderBy: { createdAt: "asc" },
      take: MAX_PHOTOS_SIMULTANEES,
      select: { id: true },
    });
    if (candidates.length === 0) return;

    const ids: string[] = candidates.map((p: { id: string }) => p.id);
    const { count } = await this.prisma.studioPhoto.updateMany({
      where: { id: { in: ids }, statut: "IMPORTEE" },
      data: { statut: "EN_PRODUCTION" },
    });
    if (count === 0) return; // réclamées entre-temps par un autre tick/processus

    await Promise.all(ids.map((id: string) => this.traiterUnePhoto(id)));
  }

  private async traiterUnePhoto(photoId: string) {
    const photo = await this.prisma.studioPhoto.findUnique({ where: { id: photoId } });
    // Déjà repris ailleurs, ou supprimé entre-temps — rien à faire.
    if (!photo || photo.statut !== "EN_PRODUCTION") return;

    try {
      const originalBuffer = await this.storage.telechargerObjet(photo.originalKey);
      const { diagnostic, orienteeBuffer } = await analyserPhoto(originalBuffer);
      const concepts = await genererTroisConcepts(orienteeBuffer, diagnostic);

      const conceptsAvecFichiers = await Promise.all(
        concepts.map(async (concept) => {
          const prefixeConcept = `studio/${photo.projectId}/photos/${photoId}/${concept.code}`;
          const [preview, exportFichier] = await Promise.all([
            this.storage.televerserBuffer(`${prefixeConcept}/apercu.jpg`, concept.preview, "image/jpeg"),
            this.storage.televerserBuffer(`${prefixeConcept}/export.jpg`, concept.export, "image/jpeg"),
          ]);
          // Grille qualité à 100 points (§13 du cahier des charges, étape 5
          // "Qualité") — seuls les 2 critères "fichiers et signaux
          // mesurables" (nettete_details, export) sont remplis ici ; les
          // 8 critères artistiques restent à null (voir qualite.ts) pour
          // qu'un humain les complète ensuite depuis l'écran du Studio.
          const grille = construireGrilleInitiale();
          const automatiques = await calculerSousScoresAutomatiques(diagnostic, concept.export);
          for (const critere of grille) {
            const auto = automatiques[critere.cle as "nettete_details" | "export"];
            if (auto) {
              critere.pointsObtenus = auto.points;
              critere.commentaire = auto.commentaire;
            }
          }
          const { total, verdict } = calculerTotalEtVerdict(grille, false);
          return { concept, preview, exportFichier, grille, total, verdict };
        }),
      );

      await this.prisma.studioPhoto.update({
        where: { id: photoId },
        data: {
          largeurOriginale: diagnostic.largeur,
          hauteurOriginale: diagnostic.hauteur,
          formatOriginal: diagnostic.format,
          poidsOctets: originalBuffer.length,
          statut: "PRETE",
          diagnostic: diagnostic as unknown as object,
          concepts: {
            create: conceptsAvecFichiers.map(({ concept, preview, exportFichier, grille, total, verdict }) => ({
              code: concept.code,
              nom: concept.nom,
              intention: concept.intention,
              recette: concept.recette,
              parametres: concept.parametres as unknown as object,
              previewUrl: preview.publicUrl,
              previewKey: preview.key,
              exportUrl: exportFichier.publicUrl,
              exportKey: exportFichier.key,
              qualiteCriteres: grille as unknown as object,
              qualiteTotal: total,
              qualiteVerdict: verdict,
            })),
          },
        },
      });
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : "Échec du traitement de la photo.";
      this.logger.warn(`STUDIO_WORKER_ECHEC photo=${photoId} ${message}`);
      await this.prisma.studioPhoto.update({
        where: { id: photoId },
        data: { statut: "ECHEC", erreur: message },
      });
    }
  }
}
