mod local;
mod steam;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use steam::{Achievement, OwnedGame, Player, SetupCheck, Steam};
use tauri::Manager;
use tauri_plugin_opener::OpenerExt;

include!(concat!(env!("OUT_DIR"), "/embedded_key.rs"));

/// Clé intégrée à cette version de Lyko, si elle a été compilée avec.
fn embedded_key() -> Option<String> {
    let key: String = EMBEDDED_KEY
        .iter()
        .enumerate()
        .map(|(i, b)| (b ^ (i as u8).wrapping_mul(73).wrapping_add(151)) as char)
        .collect();
    (!key.is_empty()).then_some(key)
}

static STEAM: RwLock<Option<Arc<Steam>>> = RwLock::new(None);

#[derive(Serialize, Deserialize)]
struct Config {
    /// Vide quand Lyko utilise la clé intégrée.
    #[serde(default)]
    steam_api_key: String,
    steam_id: String,
}

#[derive(Serialize)]
struct SetupStatus {
    configured: bool,
    /// Compte détecté dans le client Steam du PC, pour préremplir l'assistant.
    detected: Option<local::LocalAccount>,
    /// Lyko a une clé intégrée : l'assistant ne demande que le SteamID.
    embedded_key: bool,
}

fn client() -> Result<Arc<Steam>, String> {
    STEAM
        .read()
        .unwrap()
        .clone()
        .ok_or_else(|| "Lyko n'est pas encore relié à ton compte Steam.".to_string())
}

fn config_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|d| d.join("config.json"))
        .map_err(|_| "Dossier de configuration introuvable.".to_string())
}

#[tauri::command]
fn get_setup_status() -> SetupStatus {
    SetupStatus {
        configured: STEAM.read().unwrap().is_some(),
        detected: local::local_account(),
        embedded_key: embedded_key().is_some(),
    }
}

/// Vérifie la clé et le SteamID auprès de Steam, puis les enregistre sur ce PC.
#[tauri::command]
async fn save_setup(
    app: tauri::AppHandle,
    key: String,
    steam_id: String,
) -> Result<SetupCheck, String> {
    let config = Config {
        steam_api_key: key.trim().to_string(),
        steam_id: steam_id.trim().to_string(),
    };
    let key = if config.steam_api_key.is_empty() {
        embedded_key().ok_or_else(|| "Indique une clé Steam.".to_string())?
    } else {
        config.steam_api_key.clone()
    };
    let candidate = Steam::new(key, config.steam_id.clone());
    let check = candidate.check().await?;
    let path = config_path(&app)?;
    let write = || -> std::io::Result<()> {
        std::fs::create_dir_all(path.parent().unwrap())?;
        std::fs::write(&path, serde_json::to_vec_pretty(&config)?)
    };
    write().map_err(|_| "Impossible d'enregistrer la configuration sur ce PC.".to_string())?;
    *STEAM.write().unwrap() = Some(Arc::new(candidate));
    Ok(check)
}

/// Revérifie ce que le profil laisse voir (après un changement de confidentialité).
#[tauri::command]
async fn check_setup() -> Result<SetupCheck, String> {
    client()?.check().await
}

#[tauri::command]
async fn get_profile() -> Result<Player, String> {
    client()?.profile().await
}

#[tauri::command]
async fn get_library() -> Result<Vec<OwnedGame>, String> {
    client()?.owned_games().await
}

#[tauri::command]
async fn get_recent() -> Result<Vec<OwnedGame>, String> {
    client()?.recent_games().await
}

#[tauri::command]
async fn get_friends() -> Result<Vec<Player>, String> {
    client()?.friends().await
}

#[tauri::command]
async fn get_achievements(appid: u32) -> Result<Vec<Achievement>, String> {
    client()?.achievements(appid).await
}

#[tauri::command]
async fn get_news(appid: u32) -> Result<Value, String> {
    client()?.news(appid).await
}

#[tauri::command]
async fn get_app_details(appid: u32) -> Result<Value, String> {
    client()?.app_details(appid).await
}

#[tauri::command]
fn get_installed() -> Vec<local::InstalledGame> {
    local::installed_games()
}

/// Jeux installés dont Steam prépare ou télécharge une mise à jour (interrogé toutes les quelques secondes).
#[tauri::command]
fn get_updates() -> Vec<local::InstalledGame> {
    local::installed_games().into_iter().filter(|g| g.update.is_some()).collect()
}

/// Force Steam à mettre le jeu à jour : la vérification des fichiers télécharge la dernière version.
#[tauri::command]
fn start_update(app: tauri::AppHandle, appid: u32) -> Result<(), String> {
    app.opener()
        .open_url(format!("steam://validate/{appid}"), None::<&str>)
        .map_err(|_| "Impossible d'ouvrir Steam. Vérifie qu'il est bien installé.".to_string())
}

#[tauri::command]
fn get_art() -> std::collections::HashMap<u32, local::Art> {
    local::all_art()
}

/// Lance (ou installe si absent) un jeu via le client Steam.
#[tauri::command]
fn launch_game(app: tauri::AppHandle, appid: u32, install: bool) -> Result<(), String> {
    // Steam démarre en silence (-silent) s'il est fermé, puis lance le jeu sans afficher sa fenêtre.
    if !install {
        if let Some(exe) = local::steam_exe() {
            let launched = std::process::Command::new(exe)
                .args(["-silent", "-applaunch", &appid.to_string()])
                .spawn();
            if launched.is_ok() {
                return Ok(());
            }
        }
    }
    let url = if install {
        format!("steam://install/{appid}")
    } else {
        format!("steam://rungameid/{appid}")
    };
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|_| "Impossible d'ouvrir Steam. Vérifie qu'il est bien installé.".to_string())
}

/// Identifiants : ceux saisis dans l'assistant en priorité, sinon le fichier .env.
fn load_client(app: &tauri::AppHandle) -> Option<Steam> {
    let saved = config_path(app)
        .ok()
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|bytes| serde_json::from_slice::<Config>(&bytes).ok());
    if let Some(c) = saved {
        let key = Some(c.steam_api_key).filter(|k| !k.is_empty()).or_else(embedded_key)?;
        return Some(Steam::new(key, c.steam_id));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let _ = dotenvy::from_path(dir.join(".env"));
        }
    }
    let _ = dotenvy::dotenv();
    let _ = dotenvy::from_path("../.env");
    Steam::from_env()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            *STEAM.write().unwrap() = load_client(app.handle()).map(Arc::new);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_setup_status,
            save_setup,
            check_setup,
            get_profile,
            get_library,
            get_recent,
            get_friends,
            get_achievements,
            get_news,
            get_app_details,
            get_installed,
            get_art,
            get_updates,
            start_update,
            launch_game
        ])
        .run(tauri::generate_context!())
        .expect("Impossible de démarrer Lyko");
}
