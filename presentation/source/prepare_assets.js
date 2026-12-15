// Regenerates ./assets from the app's own SVGs (logo, pixel medals, flags) and presentation/screenshots.
const sharp = require("sharp");
const path = require("path");
const fs = require("fs");
const root = path.join(__dirname, "..", "..");
const pub = path.join(root, "src", "web_client", "public");
const shots = path.join(root, "presentation", "screenshots");
const out = path.join(__dirname, "assets");

const screenshots = [
  "01_home", "02_register_country", "03_game_retro_window", "04_result_xp",
  "05_profile", "06_leaderboards", "07_missions_achievements", "08_settings",
];
const medals = [
  "verified", "streak_flame_3", "streak_flame_7", "streak_flame_30", "streak_flame_100", "level_adept",
  "achievement_first_win_gold", "achievement_three_clicks_silver", "achievement_early_bird_bronze",
  "achievement_globetrotter_gold", "achievement_speedrunner_30_silver",
];
const flags = [
  ["countries/4x3/es.svg", "flag_es"], ["countries/4x3/fr.svg", "flag_fr"], ["countries/4x3/jp.svg", "flag_jp"],
  ["countries/4x3/ng.svg", "flag_ng"], ["regions/es/es-ce.svg", "flag_es_ce"], ["regions/es/es-an.svg", "flag_es_an"],
];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(out)) fs.unlinkSync(path.join(out, f));
  await sharp(path.join(pub, "images", "wikirun_logo.svg"), { density: 400 }).resize(540, 540).png().toFile(path.join(out, "wikirun_logo.png"));
  for (const f of screenshots)
    await sharp(path.join(shots, f + ".png")).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(out, f + ".jpg"));
  // 16x16 pixel art: rasterise at 16 px, then scale up with nearest neighbour so the pixels stay crisp
  for (const m of medals)
    await sharp(await sharp(path.join(pub, "medals", m + ".svg"), { density: 72 }).resize(16, 16).png().toBuffer())
      .resize(128, 128, { kernel: "nearest" }).png().toFile(path.join(out, "medal_" + m + ".png"));
  for (const [src, name] of flags)
    await sharp(path.join(pub, "flags", src), { density: 300 }).resize(160, 120, { fit: "fill" }).png().toFile(path.join(out, name + ".png"));
  console.log("assets written to", out);
})();
