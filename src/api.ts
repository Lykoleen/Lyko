import { invoke, convertFileSrc } from "@tauri-apps/api/core";

export type Player = {
  steamid: string;
  personaname: string;
  avatarfull: string;
  personastate: number;
  gameextrainfo?: string | null;
  gameid?: string | null;
};

export type Game = {
  appid: number;
  name: string;
  playtime_forever: number;
  rtime_last_played: number;
  installed: boolean;
  sizeOnDisk?: number;
  installDir?: string;
};

export type Achievement = {
  apiname: string;
  name: string;
  description: string;
  achieved: boolean;
  unlocktime: number;
  icon: string;
  icongray: string;
  percent?: number | null;
};

export type Screenshot = { id: number; path_thumbnail: string; path_full: string };
export type Details = { short_description?: string; screenshots?: Screenshot[] };

type Art = { capsule?: string | null; hero?: string | null; header?: string | null; logo?: string | null };
export type UpdateInfo = {
  phase: "attente" | "telechargement" | "installation" | "pause" | "verification";
  done: number;
  total: number;
  running: boolean;
};
type Installed = { appid: number; name: string; install_dir: string; size_on_disk: number; update?: UpdateInfo | null };
type Owned = { appid: number; name: string; playtime_forever: number; rtime_last_played: number };

let artCache: Record<number, Art> = {};

const CDN = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps";

/** Visuel d'un jeu : cache local de Steam en priorité, CDN en secours. */
export function art(appid: number, kind: "capsule" | "hero" | "header"): string {
  const local = artCache[appid]?.[kind];
  if (local) return convertFileSrc(local);
  const file = { capsule: "library_600x900.jpg", hero: "library_hero.jpg", header: "header.jpg" }[kind];
  return `${CDN}/${appid}/${file}`;
}

/** Bibliothèque complète, fusionnée avec les jeux installés localement. */
export async function loadLibrary(): Promise<{ games: Game[]; warning?: string }> {
  let warning: string | undefined;
  const [owned, installed, arts] = await Promise.all([
    // Sans clé ou avec un profil privé, on affiche quand même les jeux installés.
    invoke<Owned[]>("get_library").catch((e) => { warning = String(e); return [] as Owned[]; }),
    invoke<Installed[]>("get_installed"),
    invoke<Record<number, Art>>("get_art"),
  ]);
  artCache = arts;
  const local = new Map(installed.map((i) => [i.appid, i]));
  const games: Game[] = owned.map((g) => {
    const i = local.get(g.appid);
    return { ...g, installed: !!i, sizeOnDisk: i?.size_on_disk, installDir: i?.install_dir };
  });
  // Jeux installés absents de l'API (partage familial, par exemple).
  const known = new Set(owned.map((g) => g.appid));
  for (const i of installed) {
    // 228980 = redistribuables Steamworks, pas un jeu.
    if (!known.has(i.appid) && i.appid !== 228980) {
      games.push({
        appid: i.appid, name: i.name, playtime_forever: 0, rtime_last_played: 0,
        installed: true, sizeOnDisk: i.size_on_disk, installDir: i.install_dir,
      });
    }
  }
  return { games, warning };
}

export const getProfile = () => invoke<Player>("get_profile");
export const getFriends = () => invoke<Player[]>("get_friends");
export const getAchievements = (appid: number) => invoke<Achievement[]>("get_achievements", { appid });
export const getDetails = (appid: number) => invoke<Details>("get_app_details", { appid });
/** Mises à jour en attente ou en cours, par appid. */
export async function getUpdates(): Promise<Record<number, UpdateInfo>> {
  const list = await invoke<Installed[]>("get_updates");
  return Object.fromEntries(list.filter((i) => i.update).map((i) => [i.appid, i.update!]));
}
export const startUpdate = (appid: number) => invoke<void>("start_update", { appid });
export const launch = (g: Game) => invoke<void>("launch_game", { appid: g.appid, install: !g.installed });

export function hours(minutes: number): string {
  if (!minutes) return "Jamais joué";
  const h = minutes / 60;
  return h < 1 ? `${minutes} min` : `${h >= 10 ? Math.round(h) : h.toFixed(1).replace(".", ",")} h`;
}

export function ago(ts: number): string {
  if (!ts) return "Jamais";
  const days = Math.floor((Date.now() / 1000 - ts) / 86400);
  if (days <= 0) return "Aujourd'hui";
  if (days === 1) return "Hier";
  if (days < 30) return `Il y a ${days} jours`;
  return new Date(ts * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

export function gigabytes(bytes?: number): string {
  return bytes ? `${(bytes / 1024 ** 3).toFixed(1).replace(".", ",")} Go` : "";
}

export const PHASES: Record<UpdateInfo["phase"], string> = {
  attente: "Mise à jour en attente",
  telechargement: "Téléchargement",
  installation: "Installation",
  pause: "En pause",
  verification: "Vérification des fichiers",
};

/** Avancement en pourcentage (0 si Steam n'a pas encore donné la taille). */
export const progress = (u: UpdateInfo) => (u.total ? (u.done / u.total) * 100 : 0);

export function speed(bytesPerSecond: number): string {
  if (bytesPerSecond < 1024 ** 2) return `${Math.round(bytesPerSecond / 1024)} Ko/s`;
  return `${(bytesPerSecond / 1024 ** 2).toFixed(1).replace(".", ",")} Mo/s`;
}

export function percent(value: number): string {
  return `${value < 10 ? value.toFixed(1).replace(".", ",") : Math.round(value)} %`;
}
