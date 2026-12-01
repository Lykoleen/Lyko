/// Clé Steam fournie au build (secret GitHub LYKO_STEAM_KEY), jamais écrite dans le dépôt.
/// Elle est masquée dans l'exécutable pour ne pas apparaître en clair, ce qui n'empêche pas
/// quelqu'un de motivé de l'extraire : elle reste révocable sur steamcommunity.com/dev/apikey.
fn main() {
    println!("cargo:rerun-if-env-changed=LYKO_STEAM_KEY");
    let key = std::env::var("LYKO_STEAM_KEY").unwrap_or_default();
    let masked: Vec<u8> = key
        .trim()
        .bytes()
        .enumerate()
        .map(|(i, b)| b ^ (i as u8).wrapping_mul(73).wrapping_add(151))
        .collect();
    let out = std::path::Path::new(&std::env::var("OUT_DIR").unwrap()).join("embedded_key.rs");
    std::fs::write(out, format!("const EMBEDDED_KEY: &[u8] = &{masked:?};")).unwrap();
    tauri_build::build()
}
