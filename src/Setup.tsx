import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

type Detected = { steam_id: string; persona: string };
type Check = {
  persona: string;
  avatar: string;
  profile_public: boolean;
  games_visible: boolean;
  games_count: number;
  friends_visible: boolean;
};

const KEY_PAGE = "https://steamcommunity.com/dev/apikey";
const PRIVACY_PAGE = "https://steamcommunity.com/my/edit/settings";
const ACCOUNT_PAGE = "https://store.steampowered.com/account/";

/** Accepte un SteamID64 seul ou collé au milieu d'une adresse de profil. */
const extractId = (text: string) => text.match(/7656\d{13}/)?.[0] ?? "";
const looksLikeKey = (text: string) => /^[0-9A-Fa-f]{32}$/.test(text.trim());

function Line({ ok, optional, children }: { ok: boolean; optional?: boolean; children: React.ReactNode }) {
  return (
    <li className={ok ? "ok" : optional ? "optional" : "ko"}>
      <span aria-hidden="true">{ok ? "✓" : optional ? "–" : "✕"}</span>
      <div>{children}</div>
    </li>
  );
}

export default function Setup({ done, skip, canClose }: { done: () => void; skip: () => void; canClose: boolean }) {
  const [step, setStep] = useState(1);
  const [detected, setDetected] = useState<Detected | null>(null);
  const [manual, setManual] = useState(false);
  // Version compilée avec la clé de Tony : seule l'étape du compte reste.
  const [embedded, setEmbedded] = useState(false);
  const [idInput, setIdInput] = useState("");
  const [key, setKey] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    invoke<{ detected: Detected | null; embedded_key: boolean }>("get_setup_status").then((s) => {
      setDetected(s.detected);
      setEmbedded(s.embedded_key);
      if (!s.detected) setManual(true);
    });
  }, []);

  const steamId = manual ? extractId(idInput) : detected?.steam_id ?? "";

  const connect = async () => {
    setBusy(true); setError("");
    try {
      setCheck(await invoke<Check>("save_setup", { key: embedded ? "" : key, steamId }));
      setStep(3);
    } catch (e) { setError(String(e)); }
    setBusy(false);
  };

  const recheck = async () => {
    setBusy(true); setError("");
    try { setCheck(await invoke<Check>("check_setup")); } catch (e) { setError(String(e)); }
    setBusy(false);
  };

  const next = () => (embedded ? connect() : setStep(2));

  const ready = !!check && check.profile_public && check.games_visible;

  return (
    <div className="setup">
      <div className="setup-card">
        <div className="setup-head">
          <div className="logo">LYKO</div>
          <ol className="steps" aria-label="Étapes">
            {([[1, "Ton compte"], [2, "Ta clé Steam"], [3, "Tes jeux visibles"]] as const)
              .filter(([n]) => !embedded || n !== 2)
              .map(([n, label], i) => (
                <li key={label} className={step === n ? "current" : step > n ? "past" : ""}><b>{i + 1}</b>{label}</li>
              ))}
          </ol>
        </div>

        {step === 1 && (
          <section>
            <h1>Bienvenue dans Lyko</h1>
            <p className="lead">{embedded ? "Deux étapes, environ une minute," : "Trois étapes, environ trois minutes,"} pour relier Lyko à ton compte Steam. Tout reste sur ce PC.</p>
            {!manual && detected ? (
              <>
                <div className="found">
                  <span className="dot inline" />
                  <div><strong>{detected.persona || "Compte Steam"}</strong><small>Compte trouvé dans Steam sur ce PC</small></div>
                </div>
                <div className="row">
                  <button className="btn-primary" disabled={busy} onClick={next}>{busy ? "Vérification…" : "C'est bien moi"}</button>
                  <button className="btn-ghost" onClick={() => setManual(true)}>Utiliser un autre compte</button>
                </div>
              </>
            ) : (
              <>
                <h2>Indique ton identifiant Steam</h2>
                <ol className="howto">
                  <li>Ouvre la page de ton compte Steam avec le bouton ci-dessous.</li>
                  <li>Sous le titre « Compte de … », repère la ligne <b>ID Steam</b> : un nombre de 17 chiffres.</li>
                  <li>Copie ce nombre et colle-le ici.</li>
                </ol>
                <button className="btn-ghost" onClick={() => openUrl(ACCOUNT_PAGE)}>Ouvrir mon compte Steam</button>
                <label className="field">
                  <span>ID Steam (17 chiffres)</span>
                  <input value={idInput} onChange={(e) => setIdInput(e.target.value)} placeholder="7656…" inputMode="numeric" />
                  {idInput && !steamId && <small className="warn">Il faut un nombre de 17 chiffres qui commence par 7656.</small>}
                </label>
                <div className="row">
                  <button className="btn-primary" disabled={!steamId || busy} onClick={next}>{busy ? "Vérification…" : "Continuer"}</button>
                  {detected && <button className="btn-ghost" onClick={() => setManual(false)}>Revenir au compte détecté</button>}
                </div>
              </>
            )}
            {error && <p className="warn" role="alert">{error}</p>}
          </section>
        )}

        {step === 2 && (
          <section>
            <h1>Ta clé Steam</h1>
            <p className="lead">C'est un code gratuit, fourni par Steam, qui autorise Lyko à lire ta liste de jeux. Il ne permet ni d'acheter ni de modifier ton compte.</p>
            <ol className="howto">
              <li>Ouvre la page des clés Steam et connecte-toi si elle le demande.</li>
              <li>Dans « Nom de domaine », écris <b>localhost</b>.</li>
              <li>Coche la case, clique sur <b>Inscription</b> et confirme avec Steam Guard.</li>
              <li>Copie la <b>Clé</b> affichée et colle-la ci-dessous.</li>
            </ol>
            <button className="btn-ghost" onClick={() => openUrl(KEY_PAGE)}>Ouvrir la page des clés Steam</button>
            <label className="field">
              <span>Clé Steam</span>
              <input type="password" value={key} onChange={(e) => setKey(e.target.value.trim())} placeholder="Colle ta clé ici" autoComplete="off" spellCheck={false} />
              {key && !looksLikeKey(key) && <small className="warn">Une clé Steam fait 32 caractères (chiffres et lettres de A à F).</small>}
            </label>
            <p className="note">Steam réserve les clés aux comptes ayant dépensé au moins 5 $ sur le store. Si la page te le refuse, tu peux continuer sans clé : Lyko affichera seulement les jeux installés sur ce PC.</p>
            {error && <p className="warn" role="alert">{error}</p>}
            <div className="row">
              <button className="btn-primary" disabled={!looksLikeKey(key) || busy} onClick={connect}>{busy ? "Vérification…" : "Vérifier et continuer"}</button>
              <button className="btn-ghost" onClick={() => setStep(1)}>Retour</button>
              <button className="link" onClick={skip}>Continuer sans clé</button>
            </div>
          </section>
        )}

        {step === 3 && check && (
          <section>
            <h1>{ready ? `Tout est prêt, ${check.persona}` : "Rends tes jeux visibles"}</h1>
            <p className="lead">
              {ready
                ? "Lyko peut lire ta bibliothèque."
                : "Ta clé fonctionne. Il reste un réglage sur ton profil Steam, sinon Steam ne transmet pas ta liste de jeux."}
            </p>
            <ul className="checks">
              <Line ok>Clé acceptée par Steam</Line>
              <Line ok={check.profile_public}>Profil public<small>Réglage « Mon profil » sur Public</small></Line>
              <Line ok={check.games_visible}>
                {check.games_visible ? `Jeux visibles : ${check.games_count} trouvés` : "Jeux visibles"}
                <small>Réglage « Détails des jeux » sur Public</small>
              </Line>
              <Line ok={check.friends_visible} optional>Liste d'amis visible (facultatif)<small>Réglage « Liste d'amis » sur Public, pour voir qui est en ligne</small></Line>
            </ul>
            {!ready && (
              <>
                <ol className="howto">
                  <li>Ouvre tes paramètres de confidentialité Steam avec le bouton ci-dessous.</li>
                  <li>Passe <b>Mon profil</b> puis <b>Détails des jeux</b> sur <b>Public</b>. Steam enregistre tout seul.</li>
                  <li>Reviens ici et clique sur « Vérifier à nouveau ».</li>
                </ol>
                <p className="note">Si Steam te propose d'abord de créer ton profil, accepte : un pseudo suffit.</p>
              </>
            )}
            {error && <p className="warn" role="alert">{error}</p>}
            <div className="row">
              {ready
                ? <button className="btn-primary" onClick={done}>Ouvrir Lyko</button>
                : <button className="btn-primary" onClick={() => openUrl(PRIVACY_PAGE)}>Ouvrir mes paramètres Steam</button>}
              <button className="btn-ghost" disabled={busy} onClick={recheck}>{busy ? "Vérification…" : "Vérifier à nouveau"}</button>
              {!ready && <button className="link" onClick={done}>Continuer quand même</button>}
            </div>
          </section>
        )}

        {canClose && <button className="link setup-close" onClick={done}>Fermer</button>}
      </div>
    </div>
  );
}
