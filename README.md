<!-- coderabbit-ai-generated:v1 -->

# SAJO Pocket Studio

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f45be59c3b8cf46bc770377a99cc258759bc16cccffcf8c5d77c270f3b5ab866 -->

A browser beat maker with 16 playable pads, sample editing, and four patterns of up to four bars.


<!-- /coderabbit-ai-generated:v1 -->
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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f0dfa89a1343e85857bb1ee9230bc4c1fa51966acfcdf8e28dea3de7125e13a7 -->

## Make a beat

- On **Pads**, switch the active pattern with A–D beside the step lights. In **Sequence → Copy pattern**, choose a destination to make an independent variation with the same steps and Piano Roll notes across all banks. Copying over a pattern also changes what its Song clips play.
- Turn on **Note Repeat**, choose 1/4, 1/8, 1/8T (eighth-note triplet), or 1/16, and hold a pad or its key. With playback running, hits follow the transport, including swing and count-in. With playback stopped, the first pad starts a free clock at the project tempo. Repeat plays one-shots; turn it off to return to the pad’s live mode.
- Arm **Record** to write the repeated hits into the active pattern. If a repeat rate places hits between visible steps, they still play and export; switch between straight and triplet grids to edit them.

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated-section:v1:336da11ac944340e4afd71eb670d5cd996fad3db5ab3d79d3ad73ab1be2334c2 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ad2949955f6474fc6362c990297ecb9433e2d4e4538158556917216d6854f3dc -->

On **Pads**, open **Sample waveform** above the pads. Use **− / +** for up to 64× waveform zoom, **Fit trim** to frame the selected range, and **Full** to return to the entire sample. Drag the zoomed waveform or use **Scroll** to move across the sample. The IN and OUT fields accept milliseconds. Open **Edit / Chop** below the waveform for editing and marker tools; the waveform and editor can each be collapsed.

<!-- /coderabbit-ai-generated:v1 -->

**Crop to trim** keeps just the selected audio. **Normalize** and the fade tools work inside the selected range. **Undo edit** restores the most recent applied sample edit in the current studio session.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d88f6b016af8e1624cacf166c80c4d7895318a58c10530d0fcb8010100a048fa -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1addc3644173e3b069572524dc411a4c3d2a161b9b98ed55d2b394bb301a4b73 -->

**Pads** shows the selected sample’s full waveform above the pad bank. Pads show individual waveforms and a playhead during playback. Mic and Import are available in the waveform panel.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:dc9febbcfa4f4cc856a970022de3bba68968e0d7f6c1965fef9c37a740f27ffa -->

In **Chop**, use **Mark** to add, move or remove markers, **Listen** to preview by tapping a slice on the waveform or its numbered marker, or **To pad** to drag a slice onto another pad. Turn on **Loop preview** to repeat a slice. Tap the same slice again or press **Stop preview** to stop. To assign without dragging, tap a marker in **To pad**, then tap a destination pad. **Chop style** offers attacks, a beat grid (1/4 through 1/32), bars and loops, equal slices, tap along, and manual markers. The beat and bar options start at trim IN and follow the project tempo. For Tap along, play the trim and drop markers as you listen. **Send to pads** assigns up to 15 slices; larger chops can be assigned individually. Both assignment methods preserve the source, ask before replacing pad sounds, and leave sequencer steps intact.

On **Pads**, open **Pad FX** to adjust Pitch, Level, Pan, Drive, Echo, and Reverb for the selected pad. Drag up/down or use the arrow keys. Drive, Echo and Reverb share the settings on the Effects tab.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

If the sample has a regular pulse, the sample editor shows an estimated BPM. Tap it to apply the value to the project. Short hits or sounds without a reliable pulse may show no BPM.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0cc18844ecd1d64b87f3331368e89c2078b350d378ed1ed4538db98c587fbc47 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:9da2cbeb7d64ebd7ab1a83b0ae3bdb6b05f876b513f892f4e9295402e78a2014 -->

### Studio settings and tablet workflows

- **Appearance** offers six palettes and a System mode. Customize colors with the picker or HEX values. The **Dark mode** shortcut selects brushed Graphite. **Settings** stores the accent, pad response, step audition and count-in preference on the device. Reopen the studio after changing pad response. Fast, Balanced and Stable are audio latency preferences; the platform may adjust them.
- **MIDI** plays notes 36–51 on the active pad bank or pitches the selected sample from a keyboard. **MIDI Learn** maps a controller CC to a pad control or Master. Follow incoming clock to update the project BPM. The Android app supports native MIDI devices and includes a Bluetooth LE MIDI scan. On the web, use a browser that exposes Web MIDI and grant access when prompted.
- **Mic** lists system recording inputs and can check their level before recording. The Android microphone recorder captures mono. **Device audio** is a separate source with its own Android consent.
- **Sound packs** can preview and load factory packs and keep imported audio packs locally. Imported packs only load into free pad slots. Project export includes installed sounds; it does not back up the device's entire pack library.
- **Edit / Chop → Separate stems** runs Demucs locally for trims between 0.15 and 30 seconds. The first run downloads about 181 MB plus the runtime. Select mono output or preserve stereo, preview the four stems, save them as WAVs in a ZIP, or load them on free pads. The original sample stays in place. Separation uses Demucs (Meta, MIT), demucs-web 1.0.2 (MIT, with a fix to skip redundant final inference) and ONNX Runtime Web 1.22.0 (MIT); notices are bundled in the repository.
- **Export audio** supports MIDI, AIFF 16/24 bit and WAV 32-bit float as well as the previous WAV and MP3 options. MIDI carries the arrangement, tempo and meter, without audio. For **Separate pad tracks (ZIP)**, select WAV or AIFF: all files share a start and length and include pad processing before Master. The archive is limited to 60 MB for tablet memory use.


## Android APK

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7bf69aa7867cc3cda245727379e5ba29db752b9e92e7a2f4c15d8fa16e223f5b -->

The APK requires Android 9 or newer and an up-to-date Android System WebView. Install it from Downloads. Android may ask for permission to install apps from the file manager or browser used to open it.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0fdc83408fc0a62032e41356cea0910f0f4ceb0fb8a1e02db5630928252af8e2 -->

### Arrangement and library

- For sharper harmonics, open **Effects → Saturation**, select **Wavefold**, and raise the amount. Use Mix to blend it with the original sound. Wavefold works on a pad or Master and is included in audio export. Opening a `.sajo` project that uses Wavefold requires a build with this shape.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:813721a04930d3bb17943fc6f1d70603aaf87b871f0a0d5fd33721693ced1375 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:21c5bf09f03fac0a6a41670f61b80a9230b5d68e5576d35c2ba68521d5c38823 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:78964feeb3321d9ebe771c07489755bde5931f4ed7a10c40711428ad4e05d27f -->

- **Pads** includes the sample waveform and Chop. The selected pad, transport and bank controls stay available across tabs.
- **Sound Studio** generates bass or keys sounds. Choose an oscillator, filter and envelope, then choose a key, scale, octave and progression. Preview the notes or chords, load the sound onto a pad, or add a chord to each bar of the active pattern. Writing chords extends it to four bars and keeps existing steps and notes; replacing an occupied pad asks for confirmation. Synth sounds and notes are saved in the project and included in exports.
- **Sequence → Song** lets you place, move or erase color blocks up to 32 bars. A pattern block uses the current length of that pattern (1, 2 or 4 bars); adjoining cells inside the block share borders. Select a different pattern to build another section of the song.
- **Mixer → Master spectrum & stereo** shows the frequency spectrum, L/R peaks and phase correlation (−1 opposite phase, +1 in phase). Close the panel or leave Mixer to stop analysis.
- **Scratch Desk** has two decks. Load the selected pad or a local audio file, drag the platter or use Position to find a cue, and use the crossfader, filter and echo to mix live. Enter the original BPM and enable Sync to match project tempo by changing playback speed and pitch. **Play both from cue** starts both on the same clock; set the cues on downbeats yourself. Decks are live only and are not saved in project exports.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
- Bank buttons **A–D** address 16 independent pads each. New projects start with the factory kit in A and empty banks B–D. The kit selector applies to the current bank only; imported pads are preserved when switching kits.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1c66c039c1ee68e0c22d9b054950898c451376aba2b0de4c18222be23bb691fd -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:18d3c749cfdc925ed996f2b02eb2b5eb1fc118ba887ef1f13d500005613baf6c -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:115aa86abd32d7d8f57dd1208df0ff51ead8c41189a2212e3754e21d73c3fe6f -->

- **Steps** shows the current bank. Choose a pattern length of 1, 2, or 4 bars and use **Bar 1–4** to edit each bar in Steps or Piano Roll. Shortening a pattern hides later bars without erasing them; extending it restores them. Playback, recording, Note Repeat, copy, resampling, and export use the full pattern.
- **Song** has 32 bars and four tracks per bank. Select A–D and tap an empty bar to place the full pattern. Choose **Move** and tap a block and destination; **Erase** removes a single bar. Adjacent bars using the same pattern play through its bars in order. Swipe sideways to reach later bars. Song playback and export include every bank.
- **16 Levels** on Pads plays the selected pad across all 16 pads. Choose **Velocity** for 10–100% or **Pitch** for −8 to +7 semitones; arm Record to capture these one-shot variations in Piano Roll. Choose the source using the green pad display. Note Repeat and 16 Levels are separate performance modes.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:26fd4309882b379ea20c2ca9c5788db80258ea9d06646ce2d409017044b2e8fd -->

- Projects saved by this version use the newer .sajo format. SAJO opens older projects; earlier releases cannot open the new format.


<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

- Tap the time signature beside the metronome to choose **2/4, 3/4, 4/4, 5/4, 6/8** or **7/8**, straight sixteenths or a triplet grid, the click level, and a one- or two-bar count-in. Changing the grid keeps events at their original times. Shorter bars hide later events; lengthen the bar to restore them. Playback and WAV export use the selected meter.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:cc5642e065dc57fb7d81ea66acc33b63f66e2290dd03e9234acbb2cbbd492dae -->

- **Pads → Sample waveform → Edit / Chop** offers Pitch from −24 to +24 semitones, Reverse, note looping, four choke groups, and RePitch to 1 or 2 beats or 1 or 2 bars. RePitch changes speed and pitch together.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2a66d6e4159acdf9ba9ec494b6ac8b161ea0cdbfeff0b654619a17e847ed5da0 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ac5e056065191fb3e084a50017e85faf5b9314e7907c889a2255bb7c51846d91 -->

- **Mixer** provides vertical faders, left/right pan sliders, pitch, mute/solo and individual FX shortcuts. Use the arrows or horizontal slider to see the remaining channels. The fixed Master strip has a fader, a numeric level control, and a peak meter with a dBFS readout.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a3789e86902d1079fbb890485e6c548f2e38670c22be21b7be0e553ef780ae5d -->

- **Effects** lists compressor, saturation (including Wavefold), delay and reverb for the selected pad or Master. Open an effect to see its interactive graph, sliders and numeric controls. WAV export uses the same effects.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:545062f2e1bb1a4c6ee31c20e66bb4a1e3fb148b359df3de5b540bff46bd0f76 -->

- Click the green pad display in any tab to pick a pad from any bank. On **Pads**, spread or pinch two fingers over the waveform to zoom around their midpoint, including in Chop mode.

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:13fee65486e77af1e1d53bef0b88c2afba70daebb7b286ee290518135f73009d -->

- **Pads → Sample waveform → Mic → Live Record** loads a microphone take directly to the selected pad.

<!-- /coderabbit-ai-generated:v1 -->

The APK records native PCM WAV after Android grants microphone access. On Android 10+, **Device audio** separately requests Android’s recording consent and captures eligible audio playing in other apps. It excludes SAJO’s built-in player and respects the other app’s capture restrictions. Choose **Stop & load** to finish, or wait for the recording to end automatically after up to a minute.
- The APK uses native HTTPS for library search and audio fetch. If WebView cannot decode a public remote audio file, the Android decoder can try converting it to WAV.

<!-- /coderabbit-ai-generated:v1 -->
- Projects from v0.2.0 open normally. Audio files are saved separately from the pattern data so editing clips and notes does not copy all the project audio to storage.

To build locally, use a JDK (verified with OpenJDK 17), Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME`, `SAJO_KEYSTORE`, `SAJO_KEY_PASSWORD`, and optionally `SAJO_KEY_ALIAS` (defaults to `sajo`). Run `bash android/build-apk.sh /path/to/sajo-pocket-studio.apk`. Use the same signing key to install updates over a previous build.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
