"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

export interface ProfilPartenaire {
  id: string;
  companyName: string | null;
  active: boolean;
  paymentTermsDays: number | null;
  user: { id: string; fullName: string; email: string | null };
  shop: { id: string; name: string; slug: string };
}

interface PartenaireProfilContextValue {
  profils: ProfilPartenaire[];
  profilActif: ProfilPartenaire | null;
  loading: boolean;
  error: string | null;
  setProfilActifId: (shopId: string) => void;
  reload: () => void;
}

const PartenaireProfilContext = createContext<PartenaireProfilContextValue | null>(null);
const STORAGE_KEY = "eleganz_partenaire_shop_id";

/**
 * Contexte "quelle boutique partenaire est active" (7 déc. 2026, 6ᵉ volet —
 * multi-boutiques : "il faut prevoir la possibilité qu'un acheteur soit
 * partenaire à différentes boutique de la plateforme"). Même motif que
 * ShopProvider/useShop côté Gestion (lib/shop-context.tsx), adapté au
 * portail partenaire : un seul appel à GET /partner-portal/me (désormais un
 * TABLEAU de profils, voir PartnersService.mesProfils — un compte peut être
 * partenaire de plusieurs boutiques à la fois), choix de la boutique
 * courante persisté en localStorage, repli sur le premier profil de la
 * liste si rien de sauvegardé ou si la boutique sauvegardée n'y figure plus
 * (ex. partenariat retiré entre-temps). Posé une seule fois dans
 * PartenaireShell (qui l'utilise aussi pour le sélecteur de boutique dans
 * l'en-tête), consommé par toute page qui a besoin de savoir "pour quelle
 * boutique" (tableau de bord, catalogue) — Mes commandes/panier/messagerie
 * restent volontairement hors de ce contexte : ils couvrent déjà TOUTES les
 * boutiques du partenaire à la fois via des routes génériques par buyerId.
 *
 * `profils` inclut aussi les boutiques où ce partenariat est SUSPENDU
 * (`active: false`, voir PartnersService.mesProfils qui ne filtre plus sur
 * active) — pour que le sélecteur puisse signaler une suspension propre à
 * UNE boutique sans masquer les autres, toujours accessibles. 404 (aucun
 * profil partenaire nulle part) reste géré par PartenaireShell via `error`,
 * jamais ici.
 */
export function PartenaireProfilProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [profils, setProfils] = useState<ProfilPartenaire[]>([]);
  const [profilActifId, setProfilActifIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!user) {
      setProfils([]);
      setLoading(false);
      return;
    }
    let annule = false;
    setLoading(true);
    setError(null);
    api
      .get<ProfilPartenaire[]>("/partner-portal/me")
      .then((data) => {
        if (annule) return;
        setProfils(data);
        const sauvegardee = window.localStorage.getItem(STORAGE_KEY);
        const valide = data.find((p) => p.shop.id === sauvegardee);
        setProfilActifIdState(valide ? valide.shop.id : (data[0]?.shop.id ?? null));
      })
      .catch((err) => {
        if (!annule) setError(err instanceof Error ? err.message : "Erreur inconnue.");
      })
      .finally(() => {
        if (!annule) setLoading(false);
      });
    return () => {
      annule = true;
    };
  }, [user, reloadKey]);

  const setProfilActifId = useCallback((shopId: string) => {
    setProfilActifIdState(shopId);
    try {
      window.localStorage.setItem(STORAGE_KEY, shopId);
    } catch {
      // ignoré — simple confort de navigation
    }
  }, []);

  const value = useMemo<PartenaireProfilContextValue>(
    () => ({
      profils,
      profilActif: profils.find((p) => p.shop.id === profilActifId) ?? null,
      loading,
      error,
      setProfilActifId,
      reload: () => setReloadKey((k) => k + 1),
    }),
    [profils, profilActifId, loading, error, setProfilActifId],
  );

  return <PartenaireProfilContext.Provider value={value}>{children}</PartenaireProfilContext.Provider>;
}

export function usePartenaireProfil(): PartenaireProfilContextValue {
  const ctx = useContext(PartenaireProfilContext);
  if (!ctx) throw new Error("usePartenaireProfil doit être utilisé à l'intérieur de <PartenaireProfilProvider>.");
  return ctx;
}
