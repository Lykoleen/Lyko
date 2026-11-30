mod local;
mod steam;

use serde_json::Value;
use std::sync::OnceLock;
use steam::{Achievement, OwnedGame, Player, Steam};
use tauri_plugin_opener::OpenerExt;

static STEAM: OnceLock<Result<Steam, String>> = OnceLock::new();

fn client() -> Result<&'static Steam, String> {
    STEAM
        .get_or_init(Steam::from_env)
        .as_ref()
        .map_err(Clone::clone)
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

#[tauri::command]
fn get_art() -> std::collections::HashMap<u32, local::Art> {
    local::all_art()
}

/// Lance (ou installe si absent) un jeu via le client Steam.
#[tauri::command]
fn launch_game(app: tauri::AppHandle, appid: u32, install: bool) -> Result<(), String> {
    let url = if install {
        format!("steam://install/{appid}")
    } else {
        format!("steam://rungameid/{appid}")
    };
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|_| "Impossible d'ouvrir Steam. Vérifie qu'il est bien installé.".to_string())
}

fn load_env() {
    // .env à côté du binaire (build), sinon dans le dossier courant ou parent (dev).
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let _ = dotenvy::from_path(dir.join(".env"));
        }
    }
    let _ = dotenvy::dotenv();
    let _ = dotenvy::from_path("../.env");
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    load_env();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            get_profile,
            get_library,
            get_recent,
            get_friends,
            get_achievements,
            get_news,
            get_app_details,
            get_installed,
            get_art,
            launch_game
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
