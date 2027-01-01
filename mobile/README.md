# MoodyBoards for iPhone

This Capacitor app uses the same library as the desktop app. Browse or search media, open nested boards, play video and audio, read poems and plain text email, and save work to a new or existing board. The app needs a network connection. Likes and saves update the live library.

<p>
  <a href="../docs/screenshots/mobile-library.webp"><img src="../docs/screenshots/mobile-library.webp" width="32%" alt="Library with search and media filters"></a>
  <a href="../docs/screenshots/mobile-board.webp"><img src="../docs/screenshots/mobile-board.webp" width="32%" alt="Light trails board in dark mode"></a>
  <a href="../docs/screenshots/mobile-save.webp"><img src="../docs/screenshots/mobile-save.webp" width="32%" alt="Save to board sheet with nested sections"></a>
</p>

These screenshots show the mobile web interface in a 390 × 844 browser viewport with a sample library.

## Run on a Mac

Install Node 22 or later, Python 3, Xcode and an iPhone simulator runtime. From the repository root, run

```sh
cd mobile
npm ci
bash simulator.sh
```

The script syncs the assets in `www`, builds the app and opens it in the simulator. Xcode resolves Capacitor through Swift Package Manager on the first build. The script prefers a booted iPhone. To choose a device, set `SIMULATOR_UDID` to its simulator ID.

To run from Xcode, first run `npm run sync`, then open `ios/App/App.xcodeproj`, choose the App scheme and an iPhone, and press Run. Sync again after changes in `www`. Physical devices require a signing team.

## Connect to your library

Use the sliders button in Library to test and save the server address. The default `http://moody.nightbrew` requires private DNS. On a Mac with SSH access to nightbrew, you can run `ssh -N -L 127.0.0.1:5230:127.0.0.1:5230 nightbrew` and enter `http://localhost:5230` in the simulator. On a phone, use a reachable private server and grant local network access. Keep the unauthenticated server off the public internet.

## Test in Chromium

Run `npx playwright install chromium` to install the test browser, or set `CHROME` to a Chromium executable.

- `npm run test:demo` runs the scripted search, like and save flow in a 390 × 844 touch viewport. It uses local sample images and checks that the page makes no external requests. This check covers the web interface only.
- For a live read and playback check, start MoodyBoards on loopback port 5230. Run `node dev.mjs` in another terminal in this directory. The preview at http://127.0.0.1:5276 proxies your library. Set `CHROME` to a full Chromium executable and run `npm test` to install and launch the web app in a separate profile. Set `PROFILE` to override its location. The live check expects the First Step artwork, Window Face board, poems, likes and audio.
- With the preview running and ffmpeg installed, `node guide.mjs` produces a silent, captioned guide at `/tmp/MoodyBoards.mp4`. It uses images from the live library and temporary names, boards and likes.

## Record the app in Simulator

Run `bash simulator.sh --record` on a Mac. This installs the regular app first and then a separate guide build with the bundle ID `com.cdxker.moodyboards.guide`. Its sample library resets on relaunch. The main app keeps its connection and preferences.

The guide uses six sample illustrations by default. To use your own images, set `MOODY_DEMO_IMAGES` to a directory with at least six `.jpg` files. The script copies the first six in filename order into the temporary guide build. Keep the simulator in portrait, then check the timestamped MP4 and final screenshot in this directory.
