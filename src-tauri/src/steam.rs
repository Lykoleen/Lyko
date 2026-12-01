//! Appels à la Steam Web API et à l'API store. La clé ne quitte jamais ce process.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use tokio::sync::Mutex;

const API: &str = "https://api.steampowered.com";
const STORE: &str = "https://store.steampowered.com/api";

pub struct Steam {
    http: reqwest::Client,
    key: String,
    steam_id: String,
    details_cache: Mutex<HashMap<u32, Value>>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Player {
    pub steamid: String,
    pub personaname: String,
    pub avatarfull: String,
    pub profileurl: String,
    /// 0 hors ligne, 1 en ligne, 2 occupé, 3 absent, 4 endormi...
    pub personastate: u8,
    /// Nom du jeu en cours, si le joueur joue.
    pub gameextrainfo: Option<String>,
    pub gameid: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct OwnedGame {
    pub appid: u32,
    #[serde(default)]
    pub name: String,
    /// Minutes de jeu au total.
    #[serde(default)]
    pub playtime_forever: u64,
    #[serde(default)]
    pub playtime_2weeks: Option<u64>,
    /// Timestamp Unix de la dernière session.
    #[serde(default)]
    pub rtime_last_played: u64,
    #[serde(default)]
    pub img_icon_url: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct SetupCheck {
    pub persona: String,
    pub avatar: String,
    pub profile_public: bool,
    pub games_visible: bool,
    pub games_count: u64,
    pub friends_visible: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct Achievement {
    pub apiname: String,
    pub name: String,
    pub description: String,
    pub achieved: bool,
    pub unlocktime: u64,
    pub icon: String,
    pub icongray: String,
    /// Part des joueurs du jeu ayant ce succès, en pourcentage.
    pub percent: Option<f64>,
}

/// Les erreurs techniques (réseau, format) sont en anglais : on affiche un message français.
fn err<E: std::fmt::Display>(_e: E) -> String {
    "Connexion à Steam impossible ou réponse illisible. Vérifie ta connexion internet et réessaie."
        .to_string()
}

impl Steam {
    pub fn new(key: String, steam_id: String) -> Self {
        Self {
            http: reqwest::Client::new(),
            key,
            steam_id,
            details_cache: Mutex::new(HashMap::new()),
        }
    }

    /// Repli pour le développement : identifiants lus dans le fichier .env.
    pub fn from_env() -> Option<Self> {
        let key = std::env::var("STEAM_API_KEY")
            .ok()
            .filter(|k| !k.is_empty())?;
        let steam_id = std::env::var("STEAM_ID").ok().filter(|k| !k.is_empty())?;
        Some(Self::new(key, steam_id))
    }

    /// Vérifie la clé, le SteamID et ce que le profil laisse voir.
    pub async fn check(&self) -> Result<SetupCheck, String> {
        let v = self
            .get(
                "ISteamUser/GetPlayerSummaries/v2/",
                &[("steamids", &self.steam_id)],
            )
            .await?;
        let me = &v["response"]["players"][0];
        if me.is_null() {
            return Err("Aucun compte Steam ne correspond à ce SteamID.".into());
        }
        let games = self
            .get(
                "IPlayerService/GetOwnedGames/v1/",
                &[
                    ("steamid", &self.steam_id),
                    ("include_played_free_games", "1"),
                ],
            )
            .await
            .unwrap_or(Value::Null);
        let friends = self
            .get(
                "ISteamUser/GetFriendList/v1/",
                &[("steamid", &self.steam_id), ("relationship", "friend")],
            )
            .await;
        Ok(SetupCheck {
            persona: me["personaname"].as_str().unwrap_or_default().to_string(),
            avatar: me["avatarfull"].as_str().unwrap_or_default().to_string(),
            profile_public: me["communityvisibilitystate"].as_u64() == Some(3),
            games_visible: games["response"]["games"].is_array(),
            games_count: games["response"]["game_count"].as_u64().unwrap_or(0),
            friends_visible: friends.is_ok(),
        })
    }

    async fn get(&self, path: &str, params: &[(&str, &str)]) -> Result<Value, String> {
        let mut q: Vec<(&str, &str)> = vec![("key", &self.key), ("format", "json")];
        q.extend_from_slice(params);
        let res = self
            .http
            .get(format!("{API}/{path}"))
            .query(&q)
            .send()
            .await
            .map_err(err)?;
        let status = res.status();
        if status.as_u16() == 403 {
            return Err("Steam refuse cette clé. Vérifie que tu l'as copiée en entier.".into());
        }
        if status.as_u16() == 401 {
            return Err("Cette information est privée sur ton profil Steam.".into());
        }
        if !status.is_success() {
            return Err(format!(
                "Steam a répondu avec une erreur (code {}).",
                status.as_u16()
            ));
        }
        res.json().await.map_err(err)
    }

    pub async fn players(&self, ids: &[String]) -> Result<Vec<Player>, String> {
        let mut out = Vec::new();
        for chunk in ids.chunks(100) {
            let joined = chunk.join(",");
            let v = self
                .get(
                    "ISteamUser/GetPlayerSummaries/v2/",
                    &[("steamids", &joined)],
                )
                .await?;
            let list: Vec<Player> =
                serde_json::from_value(v["response"]["players"].clone()).map_err(err)?;
            out.extend(list);
        }
        Ok(out)
    }

    pub async fn profile(&self) -> Result<Player, String> {
        self.players(&[self.steam_id.clone()])
            .await?
            .into_iter()
            .next()
            .ok_or_else(|| "Profil introuvable : vérifie STEAM_ID (SteamID64).".into())
    }

    pub async fn owned_games(&self) -> Result<Vec<OwnedGame>, String> {
        let v = self
            .get(
                "IPlayerService/GetOwnedGames/v1/",
                &[
                    ("steamid", &self.steam_id),
                    ("include_appinfo", "1"),
                    ("include_played_free_games", "1"),
                    ("language", "french"),
                ],
            )
            .await?;
        let games = &v["response"]["games"];
        if games.is_null() {
            return Err(
                "Bibliothèque vide : passe « Détails des jeux » en Public dans la confidentialité de ton profil Steam."
                    .into(),
            );
        }
        serde_json::from_value(games.clone()).map_err(err)
    }

    pub async fn recent_games(&self) -> Result<Vec<OwnedGame>, String> {
        let v = self
            .get(
                "IPlayerService/GetRecentlyPlayedGames/v1/",
                &[
                    ("steamid", &self.steam_id),
                    ("count", "10"),
                    ("language", "french"),
                ],
            )
            .await?;
        Ok(serde_json::from_value(v["response"]["games"].clone()).unwrap_or_default())
    }

    pub async fn friends(&self) -> Result<Vec<Player>, String> {
        let v = self
            .get(
                "ISteamUser/GetFriendList/v1/",
                &[("steamid", &self.steam_id), ("relationship", "friend")],
            )
            .await?;
        let ids: Vec<String> = v["friendslist"]["friends"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|f| f["steamid"].as_str().map(String::from))
                    .collect()
            })
            .unwrap_or_default();
        let mut players = self.players(&ids).await?;
        // En jeu d'abord, puis en ligne, puis hors ligne.
        players.sort_by_key(|p| {
            (
                p.gameextrainfo.is_none(),
                p.personastate == 0,
                p.personaname.to_lowercase(),
            )
        });
        Ok(players)
    }

    pub async fn achievements(&self, appid: u32) -> Result<Vec<Achievement>, String> {
        let id = appid.to_string();
        let schema = self
            .get(
                "ISteamUserStats/GetSchemaForGame/v2/",
                &[("appid", &id), ("l", "french")],
            )
            .await?;
        let mine = self
            .get(
                "ISteamUserStats/GetPlayerAchievements/v1/",
                &[("appid", &id), ("steamid", &self.steam_id)],
            )
            .await
            .unwrap_or(Value::Null);
        let unlocked: HashMap<String, u64> = mine["playerstats"]["achievements"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter(|x| x["achieved"].as_u64() == Some(1))
                    .filter_map(|x| {
                        Some((
                            x["apiname"].as_str()?.to_string(),
                            x["unlocktime"].as_u64().unwrap_or(0),
                        ))
                    })
                    .collect()
            })
            .unwrap_or_default();
        let global = self
            .get(
                "ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/",
                &[("gameid", &id)],
            )
            .await
            .unwrap_or(Value::Null);
        // Selon les jeux, Steam renvoie le pourcentage en nombre ou en texte.
        let rarity: HashMap<String, f64> = global["achievementpercentages"]["achievements"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|x| {
                        let p = &x["percent"];
                        let value = p.as_f64().or_else(|| p.as_str()?.parse().ok())?;
                        Some((x["name"].as_str()?.to_string(), value))
                    })
                    .collect()
            })
            .unwrap_or_default();
        let list = schema["game"]["availableGameStats"]["achievements"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        Ok(list
            .iter()
            .map(|a| {
                let apiname = a["name"].as_str().unwrap_or_default().to_string();
                let s = |k: &str| a[k].as_str().unwrap_or_default().to_string();
                Achievement {
                    achieved: unlocked.contains_key(&apiname),
                    unlocktime: unlocked.get(&apiname).copied().unwrap_or(0),
                    name: s("displayName"),
                    description: s("description"),
                    icon: s("icon"),
                    icongray: s("icongray"),
                    percent: rarity.get(&apiname).copied(),
                    apiname,
                }
            })
            .collect())
    }

    pub async fn news(&self, appid: u32) -> Result<Value, String> {
        let id = appid.to_string();
        let v = self
            .get(
                "ISteamNews/GetNewsForApp/v2/",
                &[("appid", &id), ("count", "5"), ("maxlength", "400")],
            )
            .await?;
        Ok(v["appnews"]["newsitems"].clone())
    }

    /// Fiche store (non officielle, ~200 req / 5 min) : mise en cache mémoire.
    pub async fn app_details(&self, appid: u32) -> Result<Value, String> {
        if let Some(v) = self.details_cache.lock().await.get(&appid) {
            return Ok(v.clone());
        }
        let id = appid.to_string();
        let v: Value = self
            .http
            .get(format!("{STORE}/appdetails"))
            .query(&[("appids", id.as_str()), ("l", "french"), ("cc", "fr")])
            .send()
            .await
            .map_err(err)?
            .json()
            .await
            .map_err(err)?;
        let data = v[&id]["data"].clone();
        if data.is_null() {
            return Err("Fiche store indisponible pour ce jeu.".into());
        }
        self.details_cache.lock().await.insert(appid, data.clone());
        Ok(data)
    }
}
