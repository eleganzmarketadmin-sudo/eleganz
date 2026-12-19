import { Injectable, InternalServerErrorException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "crypto";

/**
 * Stockage objet des images produits (Cloudflare R2 — compatible API S3,
 * voir docs/MAINTENANCE.md). On ne fait jamais transiter le fichier par
 * notre propre serveur : le navigateur de la boutique envoie l'image
 * directement à R2 via une URL signée à durée limitée (upload direct,
 * pas de goulot d'étranglement côté API, fonctionne même avec de gros
 * fichiers sur une connexion lente).
 */
@Injectable()
export class StorageService {
  private readonly client: S3Client | null;
  private readonly bucket: string | undefined;
  private readonly publicBaseUrl: string | undefined;

  constructor(private readonly config: ConfigService) {
    const accountId = this.config.get<string>("R2_ACCOUNT_ID");
    const accessKeyId = this.config.get<string>("R2_ACCESS_KEY_ID");
    const secretAccessKey = this.config.get<string>("R2_SECRET_ACCESS_KEY");
    this.bucket = this.config.get<string>("R2_BUCKET");
    this.publicBaseUrl = this.config.get<string>("R2_PUBLIC_BASE_URL");

    // Configuration absente (hors production, ou pas encore branchée) :
    // le client reste `null` et toute tentative d'upload échoue avec un
    // message clair plutôt qu'un plantage obscur plus loin.
    this.client =
      accountId && accessKeyId && secretAccessKey
        ? new S3Client({
            region: "auto",
            endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
            credentials: { accessKeyId, secretAccessKey },
          })
        : null;
  }

  /**
   * Génère une URL signée valable 5 minutes pour un upload direct (PUT) vers
   * R2, et l'URL publique définitive sous laquelle le fichier sera ensuite
   * accessible. La clé objet est toujours préfixée par la boutique et
   * l'article (`shops/<shopId>/products/<productId>/...`) — jamais devinable
   * ni partagée entre boutiques.
   */
  async creerUrlUploadImage(
    shopId: string,
    productId: string,
    contentType: string,
  ): Promise<{ uploadUrl: string; publicUrl: string }> {
    if (!this.client || !this.bucket || !this.publicBaseUrl) {
      throw new InternalServerErrorException(
        "Le stockage d'images n'est pas encore configuré sur ce serveur (variables R2_* manquantes).",
      );
    }

    const extension = extensionPourType(contentType);
    const key = `shops/${shopId}/products/${productId}/${randomUUID()}${extension}`;

    const uploadUrl = await getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
      { expiresIn: 300 },
    );

    const publicUrl = `${this.publicBaseUrl.replace(/\/$/, "")}/${key}`;

    return { uploadUrl, publicUrl };
  }

  /**
   * Même principe que `creerUrlUploadImage`, généralisé à n'importe quel
   * préfixe de clé (module Experts, 16 oct. 2026, point 3 : photo de
   * profil, CV, diplômes, certifications). `prefix` est fourni par
   * l'appelant et doit déjà être sûr (jamais construit depuis une entrée
   * utilisateur non validée) — ex. `experts/<userId>/documents`.
   */
  async creerUrlUpload(prefix: string, contentType: string): Promise<{ uploadUrl: string; publicUrl: string; key: string }> {
    if (!this.client || !this.bucket || !this.publicBaseUrl) {
      throw new InternalServerErrorException(
        "Le stockage de fichiers n'est pas encore configuré sur ce serveur (variables R2_* manquantes).",
      );
    }

    const extension = extensionPourType(contentType);
    const key = `${prefix}/${randomUUID()}${extension}`;

    const uploadUrl = await getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
      { expiresIn: 300 },
    );

    const publicUrl = `${this.publicBaseUrl.replace(/\/$/, "")}/${key}`;

    // `key` ajouté le 19 déc. 2026 (Studio Créatif IA) — les appelants
    // existants (Experts…) déstructurent déjà cet objet et ignorent
    // simplement ce champ en plus ; seul le Studio en a besoin pour relire
    // l'original côté serveur via `telechargerObjet` (le traitement d'image
    // ne doit jamais dépendre d'un aller-retour HTTP public).
    return { uploadUrl, publicUrl, key };
  }

  /**
   * Lit un objet déjà stocké sur R2 (Studio Créatif IA, 19 déc. 2026) — tout
   * le pipeline de traitement (diagnostic, génération des 3 concepts) tourne
   * côté serveur sur l'original : on ne fait jamais confiance à un buffer
   * envoyé par le client pour la version "officielle" analysée/retouchée.
   * Utilise la clé R2 directement (jamais l'URL publique re-téléchargée en
   * HTTP), pour fonctionner même si `publicUrl`/CDN est temporairement
   * indisponible et pour rester insensible à la configuration DNS.
   */
  async telechargerObjet(key: string): Promise<Buffer> {
    if (!this.client || !this.bucket) {
      throw new InternalServerErrorException(
        "Le stockage de fichiers n'est pas encore configuré sur ce serveur (variables R2_* manquantes).",
      );
    }
    const reponse = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const morceaux: Buffer[] = [];
    // @ts-expect-error — Body est un Readable Node en environnement serveur
    // (pas un stream web), voir doc @aws-sdk/client-s3.
    for await (const morceau of reponse.Body) {
      morceaux.push(Buffer.isBuffer(morceau) ? morceau : Buffer.from(morceau));
    }
    return Buffer.concat(morceaux);
  }

  /**
   * Dépose directement un fichier généré côté serveur (recettes de retouche
   * du Studio Créatif IA : aperçus et exports — voir studio.service.ts).
   * Contrairement à `creerUrlUpload`/`creerUrlUploadImage` ci-dessus
   * (upload DIRECT depuis le navigateur, fichier fourni par l'utilisateur),
   * ici c'est le serveur lui-même qui écrit un fichier qu'il vient de
   * produire : pas besoin d'URL signée, nos propres identifiants suffisent.
   */
  async televerserBuffer(key: string, buffer: Buffer, contentType: string): Promise<{ key: string; publicUrl: string }> {
    if (!this.client || !this.bucket || !this.publicBaseUrl) {
      throw new InternalServerErrorException(
        "Le stockage de fichiers n'est pas encore configuré sur ce serveur (variables R2_* manquantes).",
      );
    }
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: buffer, ContentType: contentType }),
    );
    const publicUrl = `${this.publicBaseUrl.replace(/\/$/, "")}/${key}`;
    return { key, publicUrl };
  }

  /**
   * Vrai seulement si `url` pointe vers NOTRE bucket public (12 nov. 2026,
   * retour client — SSRF trouvé dans ExpertsService.extraireSuggestionCv,
   * qui faisait un `fetch()` serveur sur n'importe quelle URL déclarée par
   * un utilisateur). À appeler avant tout `fetch()` fait par le serveur sur
   * une URL fournie par un utilisateur (document, image…) — jamais
   * uniquement un `@IsUrl()` sur le DTO, qui ne restreint pas le domaine ni
   * n'empêche une adresse interne (ex. 169.254.169.254).
   */
  urlEstDansLeBucket(url: string): boolean {
    if (!this.publicBaseUrl) return false;
    return url.startsWith(this.publicBaseUrl.replace(/\/$/, "") + "/");
  }
}

function extensionPourType(contentType: string): string {
  switch (contentType) {
    case "image/png":
      return ".png";
    case "image/webp":
      return ".webp";
    case "image/gif":
      return ".gif";
    case "application/pdf":
      return ".pdf";
    case "image/jpeg":
    default:
      return ".jpg";
  }
}
