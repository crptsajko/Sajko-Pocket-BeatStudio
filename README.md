<!-- coderabbit-ai-generated:v1 -->

# SAJO Pocket Studio

A browser beat maker with 16 playable pads, a sample editor, and four one-bar patterns.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:38f0e30be8c04356ffbfe2783568fb4e23a2bcca199f23a772c1787a06034af1 -->

## Run on a PC

Open the downloaded **SAJO-PC.html** file in Chrome. Use **Full screen** or F11 to leave browser chrome behind. The pads, sequencer, local samples and export work offline. Windows 7 supports Chrome up to version 109; the portable build targets Chrome 109. Streaming and online library features depend on browser and website support.

Start with the **Dusty Break** template, then click a pad. **Test sound** plays two beeps independently of the mixer. Download a **.sajo** project file from an existing browser session to move the project and its samples between Preview, the portable version, and Android.

Build the portable HTML with Node.js 18 or newer: run `npm ci` then `npm run build:portable -- SAJO-PC.html`. The HTML contains all runtime assets.

## Run locally

For the web development server, run `npm start` and open [http://localhost:3000](http://localhost:3000). The static server uses Python 3. Run `npm test` for the unit suite.

## Project files and audio export

- **File → Save project file** downloads a **.sajo** file containing patterns, clips, mixer settings, effects and loaded samples, up to 64 MB. **Open project file** creates a local copy. Regular editing still autosaves to the current browser or Android app storage.
- **File → Project settings** saves defaults for output format, sample rate and WAV bit depth or MP3 bitrate.
- **Export audio** renders the current pattern or the Song arrangement. Click **Render audio**, then use the generated **Download** link or Android **Save** button. WAV supports 44.1, 48, and 96 kHz at 16 or 24 bit; MP3 supports 44.1 and 48 kHz at 128–320 kbps. Export is stereo and uses the project mix.
- MP3 encoding uses the unmodified LAME JavaScript module from [@breezystack/lamejs 1.2.7](https://github.com/shijinyu/lamejs/tree/1fb0ef5fa177413107e2e107d054a9b994e3f79c); notices and license texts are in `public/licenses/`.

<!-- /coderabbit-ai-generated:v1 -->

## Make a beat

- Start with Pattern A, or select B–D for an empty pattern. Toggle cells to add hits, or arm Record and play the pads. Record snaps hits to the nearest step.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f95a388182dac6943b89f0b16fa74d6c2730211dbafc55ec2b30b8f685a3647e -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b7f190d3cbca27ce85f7708e4ced079b939cdba27a431a4349993abf02dd99fc -->

- Tap the pads or play them with `1 2 3 4 / Q W E R / A S D F / Z X C V`. Press Space from the workspace to play or pause.
- Under the pads, select a live playback mode for the current pad. **One Shot** plays the trimmed sample once. **Hold** plays it until it ends or you release the pad or its key. **Toggle** loops the trimmed sample until you tap that pad again. Use transport **Stop** to stop all playback. Step and Piano Roll events keep their own lengths.
- The **Pitch** slider under the pads tunes the selected pad by up to 24 semitones in either direction. It shares the pitch setting with the Sample editor and mixer; the next hit uses the new tuning. Playback modes and pitch are saved with the project.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4e36083bac68c30b18587e3a7148703e0a354ee0ada3fe4b110f69c2c0c06ae0 -->

- Open a saved project, make a blank project, or start from a template on the **Projects** screen. The previous single project is migrated with its samples. Use **Projects** to return to the menu and **Quick guide** for a short tutorial.
- Tap **TAP** beside BPM at least three times in rhythm to set the project tempo. Pause briefly to start a fresh measurement. Tap a numeric control to type a value, or hold and drag up/down to change it step by step.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bd6ef61b19c4594ce9dcaa59dc47729a4a9b69e3150083d644d8da797c669966 -->

- Select a pad and choose **Import**. Pick a local file, paste a direct link to an audio file, or search Wikimedia Commons. Drag the waveform handles to trim the sample.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0bd140cafe45701e194f6f23042cf04ca157ed1a7aca9777b213a7de36be6dba -->

- **Export audio** renders the current pattern or Song arrangement. The browser also autosaves projects, including imported samples, in IndexedDB.

<!-- /coderabbit-ai-generated:v1 -->

## Import from the web

- Use a public URL to the audio file itself. The file host must allow cross-origin requests from the app. If it does not, use the host’s download option and import the resulting file from your device.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:54520371f5f70374018dc9080a13bc84438aa72baaaa6ec884a05c02fddcf5ef -->

- Search Wikimedia Commons and Openverse directly from the import dialog. Open a result’s source for its license details; the source link stays with the pad and with any slices made from it.
- YouTube and Spotify track or video pages are not direct audio file links and cannot be used as import URLs.
- The Android build can fetch public HTTPS audio files directly, including hosts that do not send the browser’s cross-origin headers. Search and direct web imports require an internet connection. The factory kit and existing project work offline.

Audio files must be at most 25 MB and 60 seconds. WAV is the recommended format; other formats depend on the system audio decoder. Clearing app or site data removes the local project.

## Cut samples and detect BPM

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:dbf327d92718d659960e59bdc105fefa3d8239ad03a75c8db7f33cd04957eedd -->

In **Sample**, use **− / +** for up to 64× waveform zoom, **Fit trim** to frame the selected range, and **Full** to return to the entire sample. Drag the zoomed waveform or use **Scroll** to move across the sample. The IN and OUT fields accept milliseconds.

**Crop to trim** keeps just the selected audio. **Normalize** and the fade tools work inside the selected range. **Undo edit** restores the most recent applied sample edit in the current studio session.

Select **Chop** and tap the waveform to place the first cut. After that, click between markers to preview a slice. Turn on **Loop preview** to repeat it until you click the same slice again or press **Stop preview**. Use **Add cuts**, enter a time in seconds, or choose **Auto Chop** to create more cuts. Drag markers to move them or tap to remove them. The numbered buttons also preview slices. **Send to pads** preserves the source pad and asks before replacing sounds on other pads. Sequencer steps remain intact.

<!-- /coderabbit-ai-generated:v1 -->

If the sample has a regular pulse, the sample editor shows an estimated BPM. Tap it to apply the value to the project. Short hits or sounds without a reliable pulse may show no BPM.

## Android APK

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7bf69aa7867cc3cda245727379e5ba29db752b9e92e7a2f4c15d8fa16e223f5b -->

The APK requires Android 9 or newer and an up-to-date Android System WebView. Install it from Downloads. Android may ask for permission to install apps from the file manager or browser used to open it.

### Arrangement and library

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:813721a04930d3bb17943fc6f1d70603aaf87b871f0a0d5fd33721693ced1375 -->

- The top tabs switch among the full-width **Pads** surface, **Sample** editing, and **Sequence**. The selected pad, transport and bank controls stay available.
- Bank buttons **A–D** address 16 independent pads each. New projects start with the factory kit in A and empty banks B–D. The kit selector applies to the current bank only; imported pads are preserved when switching kits.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1c66c039c1ee68e0c22d9b054950898c451376aba2b0de4c18222be23bb691fd -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:18d3c749cfdc925ed996f2b02eb2b5eb1fc118ba887ef1f13d500005613baf6c -->

- **Steps** shows the current bank. **Piano Roll** uses the selected pad as its instrument. **Song** arranges patterns A–D across four tracks per bank and eight bars. Playback and WAV export include the other banks even while editing the visible bank.
- Tap the time signature beside the metronome to choose **2/4, 3/4, 4/4, 5/4, 6/8** or **7/8**, straight sixteenths or a triplet grid, the click level, and a one- or two-bar count-in. Changing the grid keeps events at their original times. Shorter bars hide later events; lengthen the bar to restore them. Playback and WAV export use the selected meter.

<!-- /coderabbit-ai-generated:v1 -->
- **Sample** offers Pitch from −24 to +24 semitones, Reverse, note looping, four choke groups, and RePitch to 1 or 2 beats or 1 or 2 bars. RePitch changes speed and pitch together.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:be8ad57cf741a9bb33b0a0b9172b09941fa874ae65df7a2a19160c7e0f8f5f06 -->

- **Appearance** provides Porcelain light, brushed Graphite dark, Blue Slate, Smoked Pine, Dusty Plum and Warm Sand. Change each theme using color pickers or HEX codes; palettes are saved on the current device and can be reset.
- **Mixer** provides vertical faders, left/right pan sliders, pitch, mute/solo and individual FX shortcuts. Use the arrows or the channel scroll slider to see all 16 pads while the Master fader and output meter stay visible. **Mix / Master** provides the same controls in a table.
- **Effects** lists the inserts for the selected pad or Master. Open an insert to see its interactive graph, parameter sliders and numeric controls. WAV export uses the same effects.
- Click the pad display in any tab to pick a pad from any bank. In **Sample**, spread or pinch two fingers over the waveform to zoom around their midpoint, including in Chop mode.

<!-- /coderabbit-ai-generated:v1 -->
- **Resample to pad** renders a pattern or song using mix and effects settings. It can record before Master FX and level, and replaces the target pad’s previous sound and inserts.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

### Find and record

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3a1378b787dea4d44066d9b52c2cfaffd8da52c7c639ea397da3ca4054500052 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2bd61568b3e6bee9936211d4cdd38a11c5e6a5a522648b1b7c98919b464ceb6c -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8a0f552e400d99117a2a423c4dfd533754145c482ec5dea0c3b7a4bbf2dd60da -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a7e697ad976d510cd45ea95707655f3cc78dd90963b74c9896d4842d60adf735 -->

- In **Find Sample**, use a Commons or Openverse result’s **Preview** to listen, mark IN and OUT, and load only that clip into your pad. The loaded clip retains its source and license.
- On Android 10+, open **Find Sample → YouTube**, load a link with **Play**, and audition it in the small player. Set IN in whole seconds and OUT up to 59 seconds later. **Use preview position as IN** copies the current second and sets a default five-second take.
- Tap **Play & record to [pad]** and approve Android capture. SAJO opens the external player at IN; press Play there if autoplay is unavailable. The recorder listens for the first audible signal, then stops after OUT minus IN and queues the take for the original pad. The external player may keep playing. If it blocks capture, no silent take is saved. This mode uses device playback audio and excludes SAJO's own player.
- In desktop Chrome or Edge, set the range, choose **Open at IN** and pause the new video tab. Back in SAJO click **Share tab & record**, pick that tab, and enable **Share tab audio**. Press Play in the shared tab once SAJO is ready. SAJO measures the capture from audible playback, so the external player's seek precision, autoplay, and ads affect which audio is recorded. If an embedded Preview blocks screen sharing, open SAJO directly in the browser.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
- Without a YouTube Data API key, searches open YouTube results. A key enables search inside SAJO and is cleared when you close the dialog.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:25780fbea3ed5ff47032d1d7b0ce40a6d24068182875b9c3c066dcb7367b65c3 -->

- **Sample → Mic → Live Record** loads a microphone take directly to the selected pad. The APK records native PCM WAV after Android grants microphone access. On Android 10+, **Device audio** separately requests Android’s recording consent and captures eligible audio playing in other apps. It excludes SAJO’s built-in player and respects the other app’s capture restrictions. Choose **Stop & load** to finish, or wait for the recording to end automatically after up to a minute.
- The APK uses native HTTPS for library search and audio fetch. If WebView cannot decode a public remote audio file, the Android decoder can try converting it to WAV.

<!-- /coderabbit-ai-generated:v1 -->
- Projects from v0.2.0 open normally. Audio files are saved separately from the pattern data so editing clips and notes does not copy all the project audio to storage.

To build locally, use a JDK (verified with OpenJDK 17), Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME`, `SAJO_KEYSTORE`, `SAJO_KEY_PASSWORD`, and optionally `SAJO_KEY_ALIAS` (defaults to `sajo`). Run `bash android/build-apk.sh /path/to/sajo-pocket-studio.apk`. Use the same signing key to install updates over a previous build.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
