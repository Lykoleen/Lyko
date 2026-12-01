/** Préférences d'affichage gardées sur ce PC : couleur néon et pseudo. */
export const DEFAULT_ACCENT = "#22e5ff";
export const PRESETS = ["#22e5ff", "#a855f7", "#ff3df2", "#ff4d6d", "#ff9f1c", "#ffe14d", "#39ff88", "#4d7cff"];

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* stockage indisponible */ } };

export const savedAccent = () => read("lyko.couleur") ?? DEFAULT_ACCENT;
export const savedPseudo = () => read("lyko.pseudo") ?? "";
export const savePseudo = (v: string) => write("lyko.pseudo", v);

/** Applique la couleur partout (aperçu en direct) ; save=true la garde pour les prochains lancements. */
export function applyAccent(hex: string, save = false) {
  const root = document.documentElement.style;
  root.setProperty("--accent", hex);
  // Texte des boutons pleins : noir sur couleur claire, blanc sur couleur sombre.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  root.setProperty("--on-accent", luminance > 0.45 ? "#05080b" : "#ffffff");
  if (save) write("lyko.couleur", hex);
}
