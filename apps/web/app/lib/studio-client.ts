"use client";

/**
 * Client HTTP dédié à l'accès INDÉPENDANT du Studio Créatif IA (19 déc.
 * 2026). Pourquoi pas le client partagé `api.ts` : celui-ci choisit la clé
 * de jeton UNIQUEMENT d'après le préfixe d'URL de la page courante
 * (espaceAuth()), pour que les espaces admin/livreur/comptable/
 * institution/partenaire ne se marchent pas dessus en navigation normale.
 * Le Studio indépendant (/studio) est volontairement accessible à N'IMPORTE
 * QUEL compte déjà connecté, quel que soit l'espace depuis lequel on y
 * arrive (voir ModulesMenu.tsx, présent dans chaque *Shell.tsx) — un
 * administrateur ou un comptable externe qui clique la carte "Studio" dans
 * son propre tableau de bord doit rester connecté, alors que son jeton vit
 * dans `eleganz_admin_token`/`eleganz_comptable_token`, jamais
 * `eleganz_token` (la clé que lirait espaceAuth() ici puisque "/studio"
 * n'appartient à aucun préfixe d'espace réservé). On cherche donc le jeton
 * déjà présent, quel qu'il soit — le serveur (JwtAuthGuard) ne distingue de
 * toute façon qu'UN SEUL compte `User`, jamais un "type" de jeton.
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

const CLES_JETON_CONNUES = [
  "eleganz_token",
  "eleganz_admin_token",
  "eleganz_livreur_token",
  "eleganz_comptable_token",
  "eleganz_institution_token",
  "eleganz_partenaire_token",
];

export class StudioApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function resoudreJetonStudio(): string | null {
  if (typeof window === "undefined") return null;
  for (const cle of CLES_JETON_CONNUES) {
    try {
      const valeur = window.localStorage.getItem(cle);
      if (valeur) return valeur;
    } catch {
      // stockage indisponible (navigation privée) — on essaie la clé suivante
    }
  }
  return null;
}

async function requeteStudio<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const { method = "GET", body } = options;
  const jeton = resoudreJetonStudio();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (jeton) headers["Authorization"] = `Bearer ${jeton}`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new StudioApiError(
      "Impossible de joindre le serveur ELEGANZ. Vérifiez votre connexion et réessayez.",
      0,
    );
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;

  if (!res.ok) {
    const message = Array.isArray(data?.message) ? data.message.join(", ") : (data?.message ?? "Une erreur est survenue.");
    throw new StudioApiError(message, res.status);
  }
  return data as T;
}

export const studioApi = {
  get: <T>(path: string) => requeteStudio<T>(path, { method: "GET" }),
  post: <T>(path: string, body?: unknown) => requeteStudio<T>(path, { method: "POST", body }),
  patch: <T>(path: string, body?: unknown) => requeteStudio<T>(path, { method: "PATCH", body }),
  // Retrait d'une photo (20 déc. 2026) — voir studio.service.ts::supprimerPhoto.
  delete: <T>(path: string) => requeteStudio<T>(path, { method: "DELETE" }),
};

/**
 * Upload direct du fichier vers R2 (jamais via notre API, voir
 * storage.service.ts côté serveur) — PUT brut avec le bon Content-Type,
 * exactement comme pour les photos de catalogue.
 */
export async function uploaderFichierDirect(uploadUrl: string, fichier: File): Promise<void> {
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": fichier.type },
    body: fichier,
  });
  if (!res.ok) {
    throw new StudioApiError("L'envoi du fichier vers le stockage a échoué. Réessayez.", res.status);
  }
}
