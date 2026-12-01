import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Achievement, Details, Game, Player, UpdateInfo, PHASES,
  ago, art, getAchievements, getDetails, getFriends, getProfile, getUpdates, gigabytes, hours, launch, loadLibrary, percent,
  progress, speed, startUpdate,
} from "./api";
import Setup from "./Setup";
import { check, Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { invoke } from "@tauri-apps/api/core";
import { DEFAULT_ACCENT, PRESETS, applyAccent, savePseudo, savedAccent, savedPseudo } from "./theme";
import "./App.css";

type View = { page: "home" } | { page: "library" } | { page: "game"; appid: number };
type Filter = "all" | "installed";
type Sort = "recent" | "playtime" | "name";

/** La description vient du store avec des entités HTML : on n'en garde que le texte. */
const plainText = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";

const PlayIcon = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z" /></svg>
);
const SearchIcon = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
  </svg>
);

/** Mises à jour des jeux (lues dans Steam toutes les 3 s) et débit mesuré par jeu. */
const Updates = createContext<{ updates: Record<number, UpdateInfo>; rates: Record<number, number> }>({ updates: {}, rates: {} });

const size = (bytes: number) =>
  bytes < 1024 ** 3 ? `${Math.round(bytes / 1024 ** 2)} Mo` : gigabytes(bytes);

/** Ligne de texte d'une mise à jour : phase, pourcentage, quantité, débit. */
function updateLabel(u: UpdateInfo, rate?: number): string {
  if (u.running && u.phase === "attente") return "Mise à jour à la fermeture du jeu";
  const parts = [PHASES[u.phase]];
  if (u.total) parts.push(`${Math.floor(progress(u))} %`, `${size(u.done)} / ${size(u.total)}`);
  if (u.phase === "telechargement" && rate) parts.push(speed(rate));
  return parts.join(" · ");
}

function UpdateProgress({ appid, withButton }: { appid: number; withButton?: boolean }) {
  const { updates, rates } = useContext(Updates);
  const [asked, setAsked] = useState(false);
  const u = updates[appid];
  if (!u) return null;
  const idle = u.phase === "attente" || u.phase === "pause";
  return (
    <div className="game-update">
      <div className="update-line">
        <span>{updateLabel(u, rates[appid])}</span>
        {withButton && idle && !u.running && (
          <button className="chip on" disabled={asked} onClick={() => { setAsked(true); startUpdate(appid).catch(() => setAsked(false)); }}>
            {asked ? "Demandé à Steam…" : u.phase === "pause" ? "Reprendre" : "Mettre à jour"}
          </button>
        )}
      </div>
      <div className={`bar ${idle ? "idle" : ""}`}><div style={{ width: `${progress(u)}%` }} /></div>
    </div>
  );
}

/** Image avec repli sur un aplat portant le nom du jeu si le visuel manque. */
function Cover({ game, kind, className }: { game: Game; kind: "capsule" | "hero" | "header"; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [game.appid]);
  if (failed) return <div className={`${className ?? ""} cover-fallback`}>{kind === "hero" ? "" : game.name}</div>;
  return <img className={className} src={art(game.appid, kind)} alt={kind === "capsule" ? game.name : ""} onError={() => setFailed(true)} />;
}

function PlayButton({ game, large }: { game: Game; large?: boolean }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { await launch(game); } finally { setTimeout(() => setBusy(false), 4000); }
  };
  return (
    <button className={`btn-primary ${large ? "large" : ""}`} onClick={run} disabled={busy}>
      <PlayIcon />{busy ? "Lancement…" : game.installed ? "Jouer" : "Installer"}
    </button>
  );
}

function Grid({ games, open }: { games: Game[]; open: (g: Game) => void }) {
  const { updates } = useContext(Updates);
  return (
    <div className="grid">
      {games.map((g) => (
        <button key={g.appid} className="tile" onClick={() => open(g)} title={g.name}>
          <Cover game={g} kind="capsule" />
          {g.installed && !updates[g.appid] && <span className="dot" aria-label="Installé" />}
          {updates[g.appid] && (
            <span className="tile-progress" aria-label={`Mise à jour ${Math.floor(progress(updates[g.appid]))} %`}>
              <i style={{ width: `${progress(updates[g.appid])}%` }} />
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

function Home({ games, open }: { games: Game[]; open: (g: Game) => void }) {
  const recent = useMemo(
    () => [...games].sort((a, b) => b.rtime_last_played - a.rtime_last_played || Number(b.installed) - Number(a.installed)),
    [games],
  );
  const hero = recent[0];
  if (!hero) return <p className="empty">Aucun jeu trouvé.</p>;
  return (
    <>
      <section className="hero card">
        <Cover game={hero} kind="hero" className="hero-img" />
        <div className="hero-shade" />
        <div className="hero-body">
          <div className="eyebrow">Continuer à jouer</div>
          <h1>{hero.name}</h1>
          <div className="muted-light">{hours(hero.playtime_forever)} · Dernière session : {ago(hero.rtime_last_played).toLowerCase()}</div>
          <div className="row">
            <PlayButton game={hero} />
            <button className="btn-ghost" onClick={() => open(hero)}>Détails</button>
          </div>
        </div>
      </section>

      <section className="block">
        <h2>Récemment joués</h2>
        <div className="recents">
          {recent.slice(1, 4).map((g) => (
            <button key={g.appid} className="recent" onClick={() => open(g)}>
              <Cover game={g} kind="header" />
              <span>
                <strong>{g.name}</strong>
                <small>{ago(g.rtime_last_played)} · {hours(g.playtime_forever)}</small>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="block">
        <h2>Bibliothèque</h2>
        <Grid games={recent.slice(0, 18)} open={open} />
      </section>
    </>
  );
}

function Library({ games, open }: { games: Game[]; open: (g: Game) => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const installedCount = games.filter((g) => g.installed).length;
  const shown = useMemo(() => {
    const list = filter === "installed" ? games.filter((g) => g.installed) : [...games];
    if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    else if (sort === "playtime") list.sort((a, b) => b.playtime_forever - a.playtime_forever);
    else list.sort((a, b) => b.rtime_last_played - a.rtime_last_played);
    return list;
  }, [games, filter, sort]);
  const sorts: [Sort, string][] = [["recent", "Récents"], ["playtime", "Temps de jeu"], ["name", "A → Z"]];
  return (
    <section className="block">
      <div className="block-head">
        <h2>Bibliothèque</h2>
        <div className="row wrap">
          <button className={`chip ${filter === "all" ? "on" : ""}`} onClick={() => setFilter("all")}>Tous · {games.length}</button>
          <button className={`chip ${filter === "installed" ? "on" : ""}`} onClick={() => setFilter("installed")}>Installés · {installedCount}</button>
          <span className="sep" />
          {sorts.map(([key, label]) => (
            <button key={key} className={`chip ${sort === key ? "on" : ""}`} onClick={() => setSort(key)}>{label}</button>
          ))}
        </div>
      </div>
      <Grid games={shown} open={open} />
    </section>
  );
}

function GamePage({ game, friends, back }: { game: Game; friends: Player[]; back: () => void }) {
  const [achievements, setAchievements] = useState<Achievement[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [details, setDetails] = useState<Details | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  useEffect(() => {
    setAchievements(null); setShowAll(false); setDetails(null); setZoom(null);
    getDetails(game.appid).then(setDetails).catch(() => setDetails(null));
    getAchievements(game.appid).then(setAchievements).catch(() => setAchievements([]));
  }, [game.appid]);

  const done = achievements?.filter((a) => a.achieved).length ?? 0;
  const total = achievements?.length ?? 0;
  const sorted = useMemo(
    () => [...(achievements ?? [])].sort((a, b) => Number(b.achieved) - Number(a.achieved) || b.unlocktime - a.unlocktime),
    [achievements],
  );
  // Les trois succès obtenus que le moins de joueurs possèdent.
  const rare = useMemo(
    () => (achievements ?? [])
      .filter((a) => a.achieved && a.percent != null)
      .sort((a, b) => a.percent! - b.percent!)
      .slice(0, 3),
    [achievements],
  );
  const shots = details?.screenshots ?? [];
  useEffect(() => {
    if (zoom === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoom(null);
      if (e.key === "ArrowRight") setZoom((z) => (z === null ? z : (z + 1) % shots.length));
      if (e.key === "ArrowLeft") setZoom((z) => (z === null ? z : (z - 1 + shots.length) % shots.length));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom, shots.length]);
  const playing = friends.filter((f) => f.gameid === String(game.appid));

  return (
    <>
      <section className="hero game-hero">
        <Cover game={game} kind="hero" className="hero-img" />
        <div className="hero-shade" />
        <button className="back" onClick={back}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
          Retour
        </button>
        <div className="game-foot">
          <div className="hero-body static">
            <div className={`eyebrow ${game.installed ? "" : "off"}`}>
              {game.installed && <span className="dot inline" />}{game.installed ? "Installé" : "Non installé"}
            </div>
            <h1>{game.name}</h1>
            {details?.short_description && <p className="pitch">{plainText(details.short_description)}</p>}
            <div className="row"><PlayButton game={game} large /></div>
            <UpdateProgress appid={game.appid} withButton />
          </div>
          <div className="stats">
            <div><b>{game.playtime_forever ? hours(game.playtime_forever) : "0 h"}</b><span>Temps de jeu</span></div>
            <div><b>{ago(game.rtime_last_played)}</b><span>Dernière session</span></div>
            {total > 0 && <div><b>{done} / {total}</b><span>Succès</span></div>}
          </div>
        </div>
      </section>

      <div className="columns">
        <section className="main-col">
          {shots.length > 0 && (
            <>
              <h2>Captures</h2>
              <div className="shots">
                {shots.map((shot, i) => (
                  <button key={shot.id} onClick={() => setZoom(i)} aria-label={`Agrandir la capture ${i + 1}`}>
                    <img src={shot.path_thumbnail} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            </>
          )}
          {total > 0 && (
            <>
              <div className="block-head">
                <h2>Succès</h2>
                {total > 4 && <button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? "Réduire" : "Tout voir"}</button>}
              </div>
              <div className="bar"><div style={{ width: `${(done / total) * 100}%` }} /></div>
              {rare.length > 0 && (
                <>
                  <h3>Tes succès les plus rares</h3>
                  <div className="rare">
                    {rare.map((a) => (
                      <div key={a.apiname} title={a.description}>
                        <img src={a.icon} alt="" />
                        <strong>{a.name}</strong>
                        <small><b>{percent(a.percent!)}</b> des joueurs l'ont</small>
                      </div>
                    ))}
                  </div>
                  <h3>Tous les succès</h3>
                </>
              )}
              <div className="achievements">
                {(showAll ? sorted : sorted.slice(0, 4)).map((a) => (
                  <div key={a.apiname} className={`achievement ${a.achieved ? "" : "locked"}`}>
                    <img src={a.achieved ? a.icon : a.icongray} alt="" />
                    <span>
                      <strong>{a.name}</strong>
                      <small>{a.achieved ? `Débloqué · ${ago(a.unlocktime).toLowerCase()}` : a.description || "Verrouillé"}{a.percent != null && ` · ${percent(a.percent)} des joueurs`}</small>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <aside>
          {playing.length > 0 && (
            <>
              <h2>Amis qui y jouent</h2>
              {playing.map((f) => <FriendRow key={f.steamid} friend={f} />)}
            </>
          )}
          <div className="info card">
            {game.installed && <div><span>Taille sur le disque</span><b>{gigabytes(game.sizeOnDisk)}</b></div>}
            {game.installDir && <div><span>Emplacement</span><b title={game.installDir}>{game.installDir.split(/[\\/]steamapps/)[0]}</b></div>}
            <button className="link" onClick={() => openUrl(`https://store.steampowered.com/app/${game.appid}`)}>Ouvrir la page du store</button>
          </div>
        </aside>
      </div>

      {zoom !== null && shots[zoom] && (
        <div className="overlay lightbox" onClick={() => setZoom(null)}>
          <button className="nav" aria-label="Capture précédente" onClick={(e) => { e.stopPropagation(); setZoom((zoom - 1 + shots.length) % shots.length); }}>‹</button>
          <img src={shots[zoom].path_full} alt={`Capture ${zoom + 1} sur ${shots.length}`} onClick={(e) => e.stopPropagation()} />
          <button className="nav" aria-label="Capture suivante" onClick={(e) => { e.stopPropagation(); setZoom((zoom + 1) % shots.length); }}>›</button>
        </div>
      )}
    </>
  );
}

/** Bandeau en haut de page tant qu'au moins un jeu se met à jour. */
function UpdatesCard({ games, open }: { games: Game[]; open: (g: Game) => void }) {
  const { updates } = useContext(Updates);
  const list = games.filter((g) => updates[g.appid]);
  if (list.length === 0) return null;
  return (
    <div className="update card updates" role="status">
      <strong>{list.length > 1 ? `${list.length} jeux en cours de mise à jour` : "Mise à jour en cours"}</strong>
      {list.map((g) => (
        <button key={g.appid} className="update-row" onClick={() => open(g)}>
          <Cover game={g} kind="header" />
          <span><b>{g.name}</b><UpdateProgress appid={g.appid} /></span>
        </button>
      ))}
    </div>
  );
}

function FriendRow({ friend }: { friend: Player }) {
  const inGame = !!friend.gameextrainfo;
  const online = friend.personastate !== 0;
  return (
    <div className="friend">
      <span className="avatar">
        <img src={friend.avatarfull} alt="" />
        <i className={inGame ? "in-game" : online ? "online" : ""} />
      </span>
      <span>
        <strong>{friend.personaname}</strong>
        <small className={inGame ? "accent" : ""}>{inGame ? friend.gameextrainfo : online ? "En ligne" : "Hors ligne"}</small>
      </span>
    </div>
  );
}

function FriendsPanel({ friends, close }: { friends: Player[]; close: () => void }) {
  return (
    <div className="overlay" onClick={close}>
      <aside className="panel" onClick={(e) => e.stopPropagation()} aria-label="Amis">
        <h2>Amis</h2>
        {friends.length === 0 && <p className="muted">Aucun ami visible. La liste d'amis doit être publique sur ton profil Steam.</p>}
        {friends.map((f) => <FriendRow key={f.steamid} friend={f} />)}
      </aside>
    </div>
  );
}

function SettingsPanel({ profile, pseudo, setPseudo, close, relink }: {
  profile: Player | null; pseudo: string; setPseudo: (v: string) => void; close: () => void; relink: () => void;
}) {
  const [accent, setAccent] = useState(savedAccent);
  const pick = (hex: string) => { setAccent(hex); applyAccent(hex, true); };
  return (
    <div className="overlay" onClick={close}>
      <aside className="panel" onClick={(e) => e.stopPropagation()} aria-label="Paramètres">
        <h2>Paramètres</h2>
        <div className="me-card">
          <span className="avatar">{profile && <img src={profile.avatarfull} alt="" />}</span>
          <span>
            <strong>{pseudo || profile?.personaname || "Joueur"}</strong>
            {profile && pseudo && <small>Steam : {profile.personaname}</small>}
          </span>
        </div>

        <label className="field">
          <span>Pseudo</span>
          <input value={pseudo} maxLength={24} placeholder="Affiché en haut à gauche" onChange={(e) => { setPseudo(e.target.value); savePseudo(e.target.value); }} />
        </label>

        <h3>Couleur néon</h3>
        <div className="swatches">
          {PRESETS.map((c) => (
            <button key={c} className={accent === c ? "on" : ""} style={{ "--c": c } as React.CSSProperties} aria-label={`Couleur ${c}`} onClick={() => pick(c)} />
          ))}
          <label title="Couleur personnalisée" style={PRESETS.includes(accent) ? undefined : { background: accent, borderStyle: "solid" }}>
            {PRESETS.includes(accent) ? "+" : ""}
            {/* onInput : la couleur change en direct pendant qu'on déplace le curseur. */}
            <input type="color" value={accent} onInput={(e) => pick((e.target as HTMLInputElement).value)} onChange={(e) => pick(e.target.value)} aria-label="Couleur personnalisée" />
          </label>
        </div>
        {accent !== DEFAULT_ACCENT && <button className="link" onClick={() => pick(DEFAULT_ACCENT)}>Revenir au cyan d'origine</button>}

        <h3>Compte Steam</h3>
        <button className="btn-ghost" onClick={relink}>Relier un autre compte Steam</button>
      </aside>
    </div>
  );
}

function Search({ games, open, close }: { games: Game[]; open: (g: Game) => void; close: () => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? games.filter((g) => g.name.toLowerCase().includes(q)) : games.filter((g) => g.installed);
    return list.sort((a, b) => Number(b.installed) - Number(a.installed) || b.rtime_last_played - a.rtime_last_played).slice(0, 7);
  }, [query, games]);
  useEffect(() => setIndex(0), [query]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
    if (e.key === "Escape") close();
    if (e.key === "Enter" && results[index]) {
      // Entrée lance le jeu, Maj+Entrée ouvre sa page.
      if (e.shiftKey) open(results[index]); else launch(results[index]);
      close();
    }
  };
  return (
    <div className="overlay center" onClick={close}>
      <div className="search" onClick={(e) => e.stopPropagation()}>
        <label><SearchIcon /><input ref={input} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey} placeholder="Rechercher un jeu" aria-label="Rechercher un jeu" /></label>
        {results.map((g, i) => (
          <button key={g.appid} className={i === index ? "on" : ""} onMouseEnter={() => setIndex(i)} onClick={() => { open(g); close(); }}>
            <Cover game={g} kind="header" />
            <span>{g.name}</span>
            <small>{g.installed ? "Entrée pour jouer" : "Non installé"}</small>
          </button>
        ))}
        {query && results.length === 0 && <p className="muted">Aucun jeu ne correspond.</p>}
      </div>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<View>({ page: "home" });
  const [games, setGames] = useState<Game[] | null>(null);
  const [profile, setProfile] = useState<Player | null>(null);
  const [friends, setFriends] = useState<Player[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [showFriends, setShowFriends] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [pseudo, setPseudo] = useState(savedPseudo);

  const [setup, setSetup] = useState<"hidden" | "first" | "again">("hidden");

  const [gameUpdates, setGameUpdates] = useState<{ updates: Record<number, UpdateInfo>; rates: Record<number, number> }>({ updates: {}, rates: {} });
  const sample = useRef<{ at: number; done: Record<number, number> }>({ at: 0, done: {} });
  const pendingSince = useRef<Record<number, number>>({});
  const forced = useRef(new Set<number>());

  const [update, setUpdate] = useState<Update | null>(null);
  const [updating, setUpdating] = useState(false);
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateFailed, setUpdateFailed] = useState(false);

  /** Télécharge et installe la nouvelle version de Lyko, puis redémarre. */
  const installUpdate = async (u: Update) => {
    setUpdating(true); setUpdateFailed(false); setUpdateProgress(0);
    let total = 0, done = 0;
    try {
      await u.downloadAndInstall((e) => {
        if (e.event === "Started") total = e.data.contentLength ?? 0;
        if (e.event === "Progress" && total) { done += e.data.chunkLength; setUpdateProgress(Math.min(100, (done / total) * 100)); }
      });
      await relaunch();
    } catch { setUpdating(false); setUpdateFailed(true); }
  };

  const refreshFriends = () => getFriends().then(setFriends).catch(() => setFriends([]));
  const loadAll = () => {
    loadLibrary().then((r) => { setGames(r.games); setError(r.warning ?? null); }).catch((e) => setError(String(e)));
    getProfile().then(setProfile).catch(() => setProfile(null));
    refreshFriends();
  };

  /**
   * Suit les mises à jour des jeux. Steam télécharge seul la plupart d'entre elles ;
   * si l'une reste en attente plus de 45 s (Steam fermé, file bloquée), Lyko la force une fois.
   */
  const pollUpdates = async () => {
    let updates: Record<number, UpdateInfo>;
    try { updates = await getUpdates(); } catch { return; }
    const now = Date.now();
    const prev = sample.current;
    const rates: Record<number, number> = {};
    for (const [id, u] of Object.entries(updates)) {
      const before = prev.done[+id];
      if (before !== undefined && u.done > before && prev.at) rates[+id] = ((u.done - before) * 1000) / (now - prev.at);
      if (u.phase === "attente" && !u.running) {
        const since = (pendingSince.current[+id] ??= now);
        if (now - since > 45_000 && !forced.current.has(+id)) {
          forced.current.add(+id);
          startUpdate(+id).catch(() => {});
        }
      } else {
        delete pendingSince.current[+id];
      }
    }
    // Une mise à jour vient de se terminer : on relit la bibliothèque (taille sur le disque).
    const finished = Object.keys(prev.done).some((id) => !updates[+id]);
    sample.current = { at: now, done: Object.fromEntries(Object.entries(updates).map(([id, u]) => [id, u.done])) };
    setGameUpdates((old) => ({ updates, rates: { ...old.rates, ...rates } }));
    if (finished) {
      for (const id of Object.keys(pendingSince.current)) if (!updates[+id]) delete pendingSince.current[+id];
      loadLibrary().then((r) => setGames(r.games)).catch(() => {});
    }
  };

  useEffect(() => {
    applyAccent(savedAccent());
    invoke<{ configured: boolean }>("get_setup_status").then((s) => {
      // Premier lancement : l'assistant, sauf si la personne a choisi de s'en passer.
      if (!s.configured && localStorage.getItem("lyko.sansCle") !== "1") setSetup("first");
      else loadAll();
    });
    // Nouvelle version de Lyko : installée d'office au lancement, puis redémarrage.
    check().then((u) => { if (u) { setUpdate(u); installUpdate(u); } }).catch(() => {});
    const timer = setInterval(refreshFriends, 60_000);
    const updateTimer = setInterval(pollUpdates, 3000);
    pollUpdates();
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearching(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => { clearInterval(timer); clearInterval(updateTimer); window.removeEventListener("keydown", onKey); };
  }, []);

  const closeSetup = (withoutKey: boolean) => {
    if (withoutKey) localStorage.setItem("lyko.sansCle", "1"); else localStorage.removeItem("lyko.sansCle");
    setSetup("hidden");
    loadAll();
  };

  const open = (g: Game) => { setView({ page: "game", appid: g.appid }); window.scrollTo(0, 0); };
  const current = view.page === "game" ? games?.find((g) => g.appid === view.appid) : undefined;
  const onlineCount = friends.filter((f) => f.personastate !== 0).length;

  if (setup !== "hidden") {
    return <Setup done={() => closeSetup(false)} skip={() => closeSetup(true)} canClose={setup === "again"} />;
  }

  return (
    <Updates.Provider value={gameUpdates}>
    <div className="app">
      <header className="topbar">
        <div className="logo" title={pseudo || "Lyko"}>{pseudo.trim() || "Lyko"}</div>
        <nav>
          <button className={view.page === "home" ? "on" : ""} onClick={() => setView({ page: "home" })}>Accueil</button>
          <button className={view.page !== "home" ? "on" : ""} onClick={() => setView({ page: "library" })}>Bibliothèque</button>
          <button onClick={() => setShowFriends(true)}>Amis{onlineCount > 0 && <em>{onlineCount}</em>}</button>
        </nav>
        <div className="row">
          <button className="icon-btn" aria-label="Rechercher (Ctrl+K)" title="Rechercher (Ctrl+K)" onClick={() => setSearching(true)}><SearchIcon /></button>
          <button className="avatar me" aria-label="Paramètres" title="Paramètres" onClick={() => setShowSettings(true)}>
            {profile ? <img src={profile.avatarfull} alt="" /> : null}
            <i className="in-game" />
          </button>
        </div>
      </header>

      <main>
        {update && (
          <div className="update card" role="status">
            <span>
              {updateFailed
                ? `La mise à jour vers la version ${update.version} a échoué.`
                : `Mise à jour de Lyko vers la version ${update.version}… Lyko redémarrera tout seul.`}
            </span>
            {updating && <div className="bar app-update-bar"><div style={{ width: `${updateProgress}%` }} /></div>}
            {updateFailed && <button className="chip on" onClick={() => installUpdate(update)}>Réessayer</button>}
            {updateFailed && <button className="link" onClick={() => setUpdate(null)}>Plus tard</button>}
          </div>
        )}
        {games && <UpdatesCard games={games} open={open} />}
        {error && (
          <div className="error card">
            <h2>Bibliothèque Steam incomplète</h2>
            <p>{error}</p>
            <p className="muted">Seuls les jeux installés sur ce PC sont affichés.</p>
            <button className="link" onClick={() => setSetup("again")}>Relier mon compte Steam</button>
          </div>
        )}
        {!games && !error && <p className="empty">Chargement…</p>}
        {games && view.page === "home" && <Home games={games} open={open} />}
        {games && view.page === "library" && <Library games={games} open={open} />}
        {games && current && <GamePage game={current} friends={friends} back={() => setView({ page: "library" })} />}
      </main>

      {searching && games && <Search games={games} open={open} close={() => setSearching(false)} />}
      {showSettings && (
        <SettingsPanel profile={profile} pseudo={pseudo} setPseudo={setPseudo} close={() => setShowSettings(false)}
          relink={() => { setShowSettings(false); setSetup("again"); }} />
      )}
      {showFriends && <FriendsPanel friends={friends} close={() => setShowFriends(false)} />}
    </div>
    </Updates.Provider>
  );
}
