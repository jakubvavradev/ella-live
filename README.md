# 🏎️ Ella Live

Unofficial fan app for following Ella Häkkinen in F1 ACADEMY 2027. Android (phone, tablet, widget) and Mac (app, desktop panel, widget). The app is in Czech.

![3D track, demo race](docs/track.jpg)

- 🔴 Live position, gap and lap times, with cars on a 3D model of the real circuit
- 📅 Calendar, countdown and reminders
- 📰 Racing news and her results
- 🖼️ Wallpapers for phone, tablet and desktop

## Install
**Android:** download `ella-live.apk` from [Releases](../../releases/latest) and open it. Later versions are offered inside the app.

**Mac:** download `ella-live-mac.zip` and move the app to Applications. It is not notarised by Apple, so the first start has to be allowed in System Settings → Privacy & Security.

## Good to know
- The live timing has no GPS. Car positions between timing points are estimated from sector times.
- Formula Winter Series dates are tentative and have no live data.
- No account and no tracking. The app reads public pages of f1academy.com and Google News, and asks GitHub for new versions.

## Development
`web/` is the shared Three.js part, `android/` the Kotlin app, `mac/` the Swift app. `tools/build.sh` builds everything, `tools/release.sh 2.4.0 "What is new"` publishes a version. Add `#demo` to the page address for an invented race.

`tools/test-data.mjs` needs saved pages of f1academy.com in `tools/vzorky/`, which are not part of the repository.

## Credits and licences
- Code: [MIT](LICENSE)
- Photo: CrashmasterSOAD, Wikimedia Commons, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The cropped and edited wallpapers are under the same licence.
- Car model: [Formula F222 Ultimate](https://sketchfab.com/3d-models/formula-f222-ultimate-de780743451748d6b5567b1e190c7908) by CarlosCG31, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), repainted and simplified
- Circuits: © OpenStreetMap contributors, ODbL
- Font: Saira Condensed, SIL OFL

Not affiliated with Ella Häkkinen, McLaren, Rodin Motorsport, F1 ACADEMY or Formula 1. Names and trademarks belong to their owners.

Made by a student, [@jakubvavradev](https://github.com/jakubvavradev) on YouTube · Instagram · X · TikTok · Threads · GitHub, with Claude Code.
