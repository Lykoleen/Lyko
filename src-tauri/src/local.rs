//! Lecture de l'installation Steam locale : dossiers de bibliothèque et jeux installés.
use regex::Regex;
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone, Debug)]
pub struct InstalledGame {
    pub appid: u32,
    pub name: String,
    pub install_dir: String,
    pub size_on_disk: u64,
    /// true si une mise à jour est en attente ou en cours.
    pub needs_update: bool,
    pub update: Option<UpdateInfo>,
}

/// État d'une mise à jour, lu dans l'appmanifest que Steam réécrit pendant le téléchargement.
#[derive(Serialize, Clone, Debug)]
pub struct UpdateInfo {
    /// "attente" | "telechargement" | "installation" | "pause" | "verification"
    pub phase: &'static str,
    pub done: u64,
    pub total: u64,
    /// Le jeu tourne : Steam ne le mettra pas à jour avant sa fermeture.
    pub running: bool,
}

// Bits de StateFlags (EAppState de Steam).
const UPDATE_REQUIRED: u32 = 2;
const APP_RUNNING: u32 = 64;
const UPDATE_RUNNING: u32 = 256;
const UPDATE_PAUSED: u32 = 512;
const UPDATE_STARTED: u32 = 1024;
const VALIDATING: u32 = 1 << 17;
const PREALLOCATING: u32 = 1 << 19;
const DOWNLOADING: u32 = 1 << 20;
const STAGING: u32 = 1 << 21;
const COMMITTING: u32 = 1 << 22;

fn update_info(txt: &str, flags: u32) -> Option<UpdateInfo> {
    let num = |k: &str| field(txt, k).and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    let busy = UPDATE_REQUIRED | UPDATE_RUNNING | UPDATE_PAUSED | UPDATE_STARTED | VALIDATING
        | PREALLOCATING | DOWNLOADING | STAGING | COMMITTING;
    if flags & busy == 0 {
        return None;
    }
    let (dl_done, dl_total) = (num("BytesDownloaded"), num("BytesToDownload"));
    let (st_done, st_total) = (num("BytesStaged"), num("BytesToStage"));
    let phase = if flags & UPDATE_PAUSED != 0 {
        "pause"
    } else if flags & VALIDATING != 0 {
        "verification"
    } else if flags & (STAGING | COMMITTING) != 0 {
        "installation"
    } else if flags & (DOWNLOADING | PREALLOCATING | UPDATE_RUNNING) != 0 {
        "telechargement"
    } else {
        "attente"
    };
    let (done, total) = if phase == "installation" && st_total > 0 {
        (st_done, st_total)
    } else {
        (dl_done, dl_total)
    };
    Some(UpdateInfo { phase, done: done.min(total), total, running: flags & APP_RUNNING != 0 })
}

/// Dossier racine de Steam (registre Windows, sinon emplacements par défaut).
pub fn steam_root() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        use winreg::RegKey;
        use winreg::enums::HKEY_CURRENT_USER;
        if let Ok(k) = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Valve\\Steam") {
            if let Ok(p) = k.get_value::<String, _>("SteamPath") {
                let p = PathBuf::from(p.replace('/', "\\"));
                if p.exists() {
                    return Some(p);
                }
            }
        }
    }
    let home = std::env::var("HOME").unwrap_or_default();
    [
        "C:\\Program Files (x86)\\Steam".to_string(),
        format!("{home}/.local/share/Steam"),
        format!("{home}/Library/Application Support/Steam"),
    ]
    .into_iter()
    .map(PathBuf::from)
    .find(|p| p.exists())
}

/// Exécutable de Steam (registre Windows, sinon dans le dossier racine).
pub fn steam_exe() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        use winreg::RegKey;
        use winreg::enums::HKEY_CURRENT_USER;
        if let Ok(k) = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Valve\\Steam") {
            if let Ok(p) = k.get_value::<String, _>("SteamExe") {
                let p = PathBuf::from(p.replace('/', "\\"));
                if p.exists() {
                    return Some(p);
                }
            }
        }
    }
    let exe = steam_root()?.join(if cfg!(windows) { "steam.exe" } else { "steam" });
    exe.exists().then_some(exe)
}

fn library_folders(root: &Path) -> Vec<PathBuf> {
    let mut out = vec![root.to_path_buf()];
    let vdf = root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(txt) = std::fs::read_to_string(vdf) {
        let re = Regex::new(r#""path"\s+"([^"]+)""#).unwrap();
        for c in re.captures_iter(&txt) {
            let p = PathBuf::from(c[1].replace("\\\\", "\\"));
            if !out.contains(&p) {
                out.push(p);
            }
        }
    }
    out
}

fn field<'a>(txt: &'a str, key: &str) -> Option<&'a str> {
    let pat = format!("\"{key}\"");
    let start = txt.find(&pat)? + pat.len();
    let rest = &txt[start..];
    let a = rest.find('"')? + 1;
    let b = rest[a..].find('"')? + a;
    Some(&rest[a..b])
}

pub fn installed_games() -> Vec<InstalledGame> {
    let Some(root) = steam_root() else {
        return vec![];
    };
    let mut games = Vec::new();
    for lib in library_folders(&root) {
        let Ok(entries) = std::fs::read_dir(lib.join("steamapps")) else {
            continue;
        };
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if !(name.starts_with("appmanifest_") && name.ends_with(".acf")) {
                continue;
            }
            let Ok(txt) = std::fs::read_to_string(e.path()) else {
                continue;
            };
            let Some(appid) = field(&txt, "appid").and_then(|s| s.parse().ok()) else {
                continue;
            };
            // StateFlags 4 = entièrement installé ; autre valeur = MAJ / téléchargement.
            let flags: u32 = field(&txt, "StateFlags")
                .and_then(|s| s.parse().ok())
                .unwrap_or(4);
            games.push(InstalledGame {
                appid,
                name: field(&txt, "name").unwrap_or_default().to_string(),
                install_dir: lib
                    .join("steamapps")
                    .join("common")
                    .join(field(&txt, "installdir").unwrap_or_default())
                    .to_string_lossy()
                    .to_string(),
                size_on_disk: field(&txt, "SizeOnDisk")
                    .and_then(|s| s.parse().ok())
                    .unwrap_or(0),
                needs_update: flags != 4,
                update: update_info(&txt, flags),
            });
        }
    }
    games
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Art {
    pub capsule: Option<String>,
    pub hero: Option<String>,
    pub header: Option<String>,
    pub logo: Option<String>,
}

fn scan_art(dir: &Path, depth: u8, art: &mut Art) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for e in entries.flatten() {
        let p = e.path();
        if p.is_dir() {
            if depth < 2 {
                scan_art(&p, depth + 1, art);
            }
            continue;
        }
        // Steam laisse parfois des images vides de quelques centaines d'octets.
        if e.metadata().map(|m| m.len() < 2000).unwrap_or(true) {
            continue;
        }
        let s = Some(p.to_string_lossy().to_string());
        match e.file_name().to_string_lossy().as_ref() {
            "library_capsule.jpg" | "library_600x900.jpg" => art.capsule = s,
            "library_hero.jpg" => art.hero = s,
            "library_header.jpg" | "header.jpg" => art.header = s,
            "logo.png" => art.logo = s,
            _ => {}
        }
    }
}

/// Visuels déjà en cache dans le client Steam, par appid.
pub fn all_art() -> std::collections::HashMap<u32, Art> {
    let mut out = std::collections::HashMap::new();
    let Some(root) = steam_root() else {
        return out;
    };
    let Ok(entries) = std::fs::read_dir(root.join("appcache").join("librarycache")) else {
        return out;
    };
    for e in entries.flatten() {
        if let Ok(appid) = e.file_name().to_string_lossy().parse::<u32>() {
            let mut art = Art::default();
            scan_art(&e.path(), 0, &mut art);
            out.insert(appid, art);
        }
    }
    out
}

#[derive(Serialize, Clone, Debug)]
pub struct LocalAccount {
    pub steam_id: String,
    pub persona: String,
}

/// Compte connecté en dernier dans le client Steam de ce PC (config/loginusers.vdf).
pub fn local_account() -> Option<LocalAccount> {
    let txt = std::fs::read_to_string(steam_root()?.join("config").join("loginusers.vdf")).ok()?;
    let re = Regex::new(r#""(7656\d{13})"\s*\{([^}]*)\}"#).unwrap();
    let mut first = None;
    for c in re.captures_iter(&txt) {
        let account = LocalAccount {
            steam_id: c[1].to_string(),
            persona: field(&c[2], "PersonaName").unwrap_or_default().to_string(),
        };
        if field(&c[2], "MostRecent") == Some("1") {
            return Some(account);
        }
        first.get_or_insert(account);
    }
    first
}
