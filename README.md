<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0c4667b387b4d0057e2361deb5b6772cc47a4473fde8e8d6d36d6ef48413f6f2 -->

# SAJKO Pocket BeatStudio

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f45be59c3b8cf46bc770377a99cc258759bc16cccffcf8c5d77c270f3b5ab866 -->

A browser beat maker with 16 playable pads, sample editing, and four patterns of up to four bars.


<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:38f0e30be8c04356ffbfe2783568fb4e23a2bcca199f23a772c1787a06034af1 -->

## Run on a PC

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:48fc6d8394c101f8fc1d265c0fd055aa9193f4e574700a92d115efe2568b6a2e -->

Open the downloaded **SAJKO-PC.html** file in Chrome. Use **Full screen** or F11 to leave browser chrome behind. The pads, sequencer, local samples and export work offline. Windows 7 supports Chrome up to version 109; the portable build targets Chrome 109. Streaming and online library features depend on browser and website support.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1b446510e0001599a372cb5cbe2e454af912219aeb3c01306b02d922c85c8ac3 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e47b1bb8f1e97e001235c34807184f935c13096b5366c0fd71640fa97a03c2fb -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:68890d8024078e8a728efe42d6bbfce3ddfb63286bd553c78cbc706c1d2cfec3 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:83c0894bdd20bd7721960c300507d1981ffcd2c6dffc4564623e62ee13fcf12f -->

On the Projects screen, **Midnight Blocks** is a 16-bar boom bap demo. Choose **Preview beat** to listen without creating a project, or **Open demo project** to save an editable copy and open its Song arrangement. Pads A09–A12 contain four cropped, filtered and faded excerpts from [Nostalgia Lofi Piano 2 [E Minor]](https://freesound.org/people/deadrobotmusic/sounds/572574/) by deadrobotmusic, shared under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The bass is synthesized and drums come from the built-in Dust Tape kit.

<!-- /coderabbit-ai-generated:v1 -->

Start with the **Dusty Break** template, then click a pad. Use **Guide** for the first beat tutorial and feature reference. Download a **.spbm** project file from an existing browser session to move the project and its samples between Preview, the portable version, and Android.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:9261a34d2c4d6e01935f6266544bb6b6ef991dbb70a6e6771da17d29e44dbc18 -->

Build the portable HTML with Node.js 18 or newer: run `npm ci` then `npm run build:portable -- SAJKO-PC.html`. The HTML contains all runtime assets.

<!-- /coderabbit-ai-generated:v1 -->

## Run locally

For the web development server, run `npm start` and open [http://localhost:3000](http://localhost:3000). The static server uses Python 3. Run `npm test` for the unit suite.

## Project files and audio export

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0b48346305f9382128a708eae0b77218df94dc3a0e992ea86f6b67fd4955e1fa -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:50ec6d57014cda5c0dc7f1ee7671aa9dba1270773d5fae20c53dda28e0488194 -->

- **File → Save project file** downloads a **.spbm** file containing patterns, clips, mixer settings, effects and loaded samples, up to 64 MB. **Open project file** creates a local copy. Regular editing still autosaves to the current browser or Android app storage.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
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
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:636513808d51007d71cf15878654d09d3269581dd839e3e62e9f10679b46c52d -->

- Under the pads, select a live playback mode. **One Shot** plays the trim after release; tapping the same pad again restarts it. **Gate** (previously Hold) plays until the pad or key is released or the sample ends. **Toggle** starts or stops a loop on the same pad. Pads in the same **Choke group** cut each other. Play modes control live presses; Step and Piano Roll events keep their own lengths.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bd74699f9fe868e74ab409456ce85add8c34f0243d58244dd51ea5c66134282f -->

- **Pitch** in Pad FX tunes the selected pad by up to 24 semitones in either direction. It shares the pitch setting with the Sample Editor and mixer; the next hit uses the new tuning. Playback modes and pitch are saved with the project.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4e36083bac68c30b18587e3a7148703e0a354ee0ada3fe4b110f69c2c0c06ae0 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:9279dd02a5b8d6a646275e6fce88a7553af505aed11a46e77b0a37a6f7b5cc55 -->

- Open a saved project, make a blank project, or start from a template on the **Projects** screen. The previous single project is migrated with its samples. Use **File → Projects** to return to the menu and **Guide** for tutorials and the feature reference.

<!-- /coderabbit-ai-generated:v1 -->
- Tap **TAP** beside BPM at least three times in rhythm to set the project tempo. Pause briefly to start a fresh measurement. Tap a numeric control to type a value, or hold and drag up/down to change it step by step.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bd6ef61b19c4594ce9dcaa59dc47729a4a9b69e3150083d644d8da797c669966 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7f389ba0f3bc3ac7439404f0462996f297f496af01effd9ae13091093b4a91da -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3397a0d5b60edfb4ed2cd9f4b4d1ab11bae0ea4e1ee4520bfda45bd94a97a61b -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:386e0c8c2ce9a46add64e2d9b84ee4984eaba0a873e0a08bd313c40b36c1018a -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:08cc4aa8fea68f2a17ed5c544ca6db2feedf659b8781cdc1fedaef639602ea08 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c0c73f1af2fa247564bb1343a6e2826a99ad5f5a41241d8314cfdc17ef7beb02 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bb4ceec8cfdadcfe45333123b2b3f104e5debd9ae3debb506fd467086bbb4493 -->

- In **Pads**, **Import to pad** loads a sound directly on the selected pad. In **Sample Editor**, Import and Mic open a working sample. In **Find Sample**, Commons and Openverse results offer **Preview** and **Send to editor**; from the preview you can also send the sound to the selected pad. Built-in sounds retain their Load destination. In the editor, play the working sample, use **Assign to pad** for the current trim (Gate), or use **Chop options** to slice it. Each project keeps one working sample and its edit settings, including in a portable `.spbm` file. Loading a new working sample replaces the previous one; Undo restores it. New files with a working sample need a build that supports project format 5.
- The Sample Editor transport plays, pauses, stops or loops the current waveform trim. Its Record button opens microphone recording into the editor. BPM and Swing guide the preview metronome; BPM also controls the rate of samples already set to RePitch. Tap at least three times to estimate BPM, then use **Apply BPM to project** if you want to transfer that tempo. The trash button beside the waveform zoom discards the working sample; Undo restores it.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

- In Pads, select **Erase** and tap a pad to remove its sound. The confirmation can be disabled for that project. Patterns and mixer settings remain; use Undo to restore the sound.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ff3236d76274481b9e2d180623d429c8ccba0cc5f6fb2eabc1f25dcedc73d47c -->

- Tap **More** under the pads to open the selected pad’s menu. Use it to open Sample Editor, Mixer, Effects, or clear the pad. Holding a pad plays it according to its selected mode.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0bd140cafe45701e194f6f23042cf04ca157ed1a7aca9777b213a7de36be6dba -->

- **Export audio** renders the current pattern or Song arrangement. The browser also autosaves projects, including imported samples, in IndexedDB.

<!-- /coderabbit-ai-generated:v1 -->

## Import from the web

- Use a public URL to the audio file itself. The file host must allow cross-origin requests from the app. If it does not, use the host’s download option and import the resulting file from your device.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:54520371f5f70374018dc9080a13bc84438aa72baaaa6ec884a05c02fddcf5ef -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fe015cd822d06d8663b9185612206ef8229b0c588553e58521a792004e0ecc4f -->

- Search Wikimedia Commons and Openverse directly from the import dialog. Results and the sample editor show the creator when supplied, license and source link. User imports and older samples without source metadata show that it was not provided. The source stays with slices and project exports. Older builds keep the source URL and license but may discard the creator field when resaving a project.

<!-- /coderabbit-ai-generated:v1 -->
- YouTube and Spotify track or video pages are not direct audio file links and cannot be used as import URLs.
- The Android build can fetch public HTTPS audio files directly, including hosts that do not send the browser’s cross-origin headers. Search and direct web imports require an internet connection. The factory kit and existing project work offline.

Audio files must be at most 25 MB and 60 seconds. WAV is the recommended format; other formats depend on the system audio decoder. Clearing app or site data removes the local project.

## Cut samples and detect BPM

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:336da11ac944340e4afd71eb670d5cd996fad3db5ab3d79d3ad73ab1be2334c2 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ad2949955f6474fc6362c990297ecb9433e2d4e4538158556917216d6854f3dc -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bf8e0c764f0dbff48158fdf62113662e65fbfce60a667688d3c50cfc3eb32904 -->

On **Pads**, open **Sample waveform** above the pads. The **Sample** tab opens the dedicated Sample Editor with the same waveform and the editing and Chop controls. Use **− / +** for up to 64× waveform zoom, **Fit trim** to frame the selected range, and **Full** for the entire sample. Drag the zoomed waveform or use **Scroll** to move across it. The IN and OUT fields accept milliseconds.

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ab23a44fe0491cf6391e7d125d6339fe9306d21dbb2450fa815435f65fe1c915 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0cdc7e0496811015fc549b063d3cc9199dd31aca4ddf1c35f8511c0e7243f087 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e7d5c6acfc0e9aa428518e340c266c471648c81e65e1ad35a98f5d1b5b7c72b1 -->

In **Sample Editor**, the waveform tools sit above the waveform. Open **Edit options** for actions like Normalize and Reverse, or **Chop options** for slicing and preview settings. Use **Mark** to edit markers and **Listen** to hear slices. Select **Select & drag**, choose a destination bank, and tap a numbered slice on the waveform or in the slice list, then tap a pad. You can also drag a waveform marker onto a pad.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f6753bd48d8f2463cc1a04b791cd29967dfd58098fa709f3cde9145015a9ad32 -->

To send all slices in order, choose a destination bank and the first pad under **Start**, then tap **Send all**. Working samples can fill any bank. When chopping a pad, assignment wraps within the chosen bank and skips the source pad. Slices use **One Shot**. **Choke → Auto** assigns batches to a group not used by the other pads; if all groups are in use, it sends the slices with Choke off. Choose an explicit group or Off to override Auto. Replacing occupied pads requires confirmation. The original sample, markers and sequencer steps stay in place.

<!-- /coderabbit-ai-generated:v1 -->

Chop styles include attacks, beat grid (1/4 through 1/32), bars and loops, equal slices, tap along and manual markers. Beat and bar cuts start at trim IN and follow the project tempo. Tap along adds markers during playback. Use **Loop preview** to repeat a slice until stopped.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:71d660e3a53bcd56f757921e584e034a1953434c33d48e94918bc1cf69f8c79a -->

On **Pads**, open **Pad FX** to adjust Pitch, Level, Pan, Drive, Echo, and Reverb for the selected pad. Drag up/down, use the arrow keys, or type a value in the field below each knob and confirm with Enter or by leaving the field. Negative Pan values move left; positive values move right. Values are rounded to whole numbers and limited to each control’s range. Drive, Echo and Reverb share the settings on the Effects tab.

<!-- /coderabbit-ai-generated:v1 -->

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
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6237fdca06cf793feac78fec993fb45bb3739de8b8b2de1aa407835f91bf715e -->

- **Sound packs** can preview and load factory packs and keep imported audio packs locally. Imported packs only load into free pad slots. Project export includes installed sounds; it does not back up the device's entire pack library.
- **Find Sample → Built-in samples → Curated packs** organizes bundled Freesound clips by sound type and original pack. Each clip shows its author, license and source. In **Sound packs**, collections over 16 clips are split into bank-sized parts; loading uses only empty pads. Bundled audio is re-encoded to MP3, and recordings over 20 seconds are shown as excerpts. See the per-clip source for the original audio and the [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), or [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) terms.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a523f3076eed20d3a59656e3c5e3b3b90f4e97253ea81cd8aa6f91ae0aebbd50 -->

- **Sample Editor → Separate stems** runs Demucs locally for trims between 0.15 and 30 seconds. The first run downloads about 181 MB plus the runtime. Select mono output or preserve stereo, preview the four stems, save them as WAVs in a ZIP, or load them on free pads. The original sample stays in place. Separation uses Demucs (Meta, MIT), demucs-web 1.0.2 (MIT, with a fix to skip redundant final inference) and ONNX Runtime Web 1.22.0 (MIT); notices are bundled in the repository.

<!-- /coderabbit-ai-generated:v1 -->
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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1f1333a27346bedc4044a77e626efa8daff85610500f6fa50d60122290100d17 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e4f01cc72b6c22852265ffd28ef1e5dc4b9de97fe96b371e0399e248eab4685f -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1b870d2789261e1c0b70b5a3c4bba17389c79a36c27e44803b62f8fab5a7a150 -->

- For sharper harmonics, open **Mixer → Saturation**, select **Wavefold**, and raise the amount. Use Mix to blend it with the original sound. Wavefold works on a pad or Master and is included in audio export. Opening a `.spbm` project that uses Wavefold requires a build with this shape.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:813721a04930d3bb17943fc6f1d70603aaf87b871f0a0d5fd33721693ced1375 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:21c5bf09f03fac0a6a41670f61b80a9230b5d68e5576d35c2ba68521d5c38823 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:9f1d9dad7d54ae305e7ff8c028054196c6fe81e9cea61b9efccb1336e09906b7 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:878f2cac92acb58a99cd42f553a1b919cbd57dc05f7c24202f581ecb202aa392 -->

- The top tabs switch among **Pads**, **Sample**, **Sequence** and **Mixer**. Open the effects editor from a mixer channel’s FX button, an insert, or **Master FX**. Use **← Mixer** to return. Sample editing and Chop are in the **Sample** workspace. The selected pad, transport and bank controls stay available.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
- Bank buttons **A–D** address 16 independent pads each. New projects start with the factory kit in A and empty banks B–D. The kit selector applies to the current bank only; imported pads are preserved when switching kits.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1c66c039c1ee68e0c22d9b054950898c451376aba2b0de4c18222be23bb691fd -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:18d3c749cfdc925ed996f2b02eb2b5eb1fc118ba887ef1f13d500005613baf6c -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:854e625a64756ad84d44a30c7ab985ab2f84bce8810102e0e2f2c487d3da138e -->

- **Steps** shows the current bank. Tap a cell to toggle a hit. Choose **Paint** and drag along a row to fill it; start on an existing hit to erase. In **Tap** mode, swipe to scroll the grid. The ruler groups the beat and the left column stays visible.
- Choose a pattern length of 1, 2, or 4 bars and use **Edit bar** in Steps or Piano Roll. Shortening a pattern hides later bars without erasing them. Playback, recording, Note Repeat, copy, resampling, and export still use the full pattern. Turn on **Follow playback** to follow the current bar without switching by hand.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bced0cd9a37bbb8ffe05bb01e96796e89320a99d081b2375bb4af932179a9034 -->

- **Piano Roll:** **Draw** adds a note; **Select** lets you tap any visible part of a note, then adjust length or velocity with **Apply to note**. **Erase** removes that note. Use the keys on the left to audition pitches.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:252821c3aa4a672067155638eea4b49958d60cd5c5c9bb9324c4ecb92a389b34 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:581663292c205450ae3f4d7e1d556cbef41eecb1bcc90d8bd2c56fceaba4a6fb -->

- **Slice Roll:** In Sample Editor, create slices and choose **Send to pads & Slice Roll**. In **Select**, drag a note or its right edge to move or resize it. Use length presets or enter ticks (12 = a quarter note). Copy and paste a note to another step or cut. To update cuts from the original waveform, check **Link cuts to source** before sending, then use **Open source waveform** and drag a marker. Each cut uses a free pad. The project file includes the sounds, linked markers and notes. See **Guide → Tutorial: arrange sample cuts over drums in Slice Roll** for an example.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:53bc4d1f2fe3a0c1c3630f473eb9019d457b60fac97ff66cbb711d1dbd4022f5 -->

- **Sequence performance:** Open the Performance pads panel to play beside Steps, Piano Roll or Slice Roll; collapse it on a small screen. Record to Auto follows the selected view while playing these pads. Slice Roll notes also appear in Steps; clearing a filled cell removes its slice notes and any regular hit in that cell. Use the Sample, Chop and Resample shortcuts above the sequencer.
- **View size:** In each Sequence view, open View size to set column width, row height and maximum view height independently. Pinch the grid with two fingers to scale columns and rows together. Reset view restores the current view’s defaults. Settings are stored on the device.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6494e551f3a5650cfbdf0edd8179cef322a6bcd36473152794486f82e7877d8e -->

- **Step groove:** In **Sequence → Steps → Groove**, select a filled step and set its velocity (1–100), offset (−30 to +30 ms) and 1–4 hits. These settings affect playback, Song, audio and MIDI exports.
- **Live timing:** Turn off **Quantize** beside Record to keep the timing within each step. Recording another hit on the same pad and step replaces it. **Snap start** restores alignment in Groove, Piano Roll or Slice Roll. Note Repeat still follows its selected rate. A continuous take can be undone and redone from the header.

<!-- /coderabbit-ai-generated:v1 -->
- **Fit to project BPM:** In **Sample Editor → Edit options**, set the source BPM and use **Fit to project BPM → free pad**. The app renders a new sample using the IN/OUT trim and keeps the original; pitch is retained without processing it during playback.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
- **Song** has 32 bars and four tracks per bank. Select A–D and tap an empty bar to place the full pattern as a block. Choose **Move** and drag the block or tap it and its destination. **Erase bar** removes a single bar. Use **Go to bar** or swipe to reach later measures. Song playback and export include every bank.

<!-- /coderabbit-ai-generated:v1 -->
- **16 Levels** on Pads plays the selected pad across all 16 pads. Choose **Velocity** for 10–100% or **Pitch** for −8 to +7 semitones; arm Record to capture these one-shot variations in Piano Roll. Choose the source using the green pad display. Note Repeat and 16 Levels are separate performance modes.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:26fd4309882b379ea20c2ca9c5788db80258ea9d06646ce2d409017044b2e8fd -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5a2477809ce8cca25d9882ba7e9d89e0a2fa71e1ecbfb291e2b9751da535c31b -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b1bf491721bcda6e9e9cb20453c5f435cb71e6339db933e2e2390be40d727611 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:29304466c68d10a96458237850a85a1aee6775534b0742c6042c6a425c2823a0 -->

- Projects save as **.spbm** files. The binary format is unchanged, and older app versions can only open project content they support.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->


<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

- Tap the time signature beside the metronome to choose **2/4, 3/4, 4/4, 5/4, 6/8** or **7/8**, straight sixteenths or a triplet grid, the click level, and a one- or two-bar count-in. Changing the grid keeps events at their original times. Shorter bars hide later events; lengthen the bar to restore them. Playback and WAV export use the selected meter.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:cc5642e065dc57fb7d81ea66acc33b63f66e2290dd03e9234acbb2cbbd492dae -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f6ff712373fe998f5cc72af050f8b4bf3fa1a7b06efd47f1204a28fe0f140399 -->

- **Sample Editor** offers Pitch from −24 to +24 semitones, Reverse, note looping, four choke groups, and RePitch to 1 or 2 beats or 1 or 2 bars. RePitch changes speed and pitch together.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2a66d6e4159acdf9ba9ec494b6ac8b161ea0cdbfeff0b654619a17e847ed5da0 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ac5e056065191fb3e084a50017e85faf5b9314e7907c889a2255bb7c51846d91 -->

- **Mixer** provides vertical faders, left/right pan sliders, pitch, mute/solo and individual FX shortcuts. Use the arrows or horizontal slider to see the remaining channels. The fixed Master strip has a fader, a numeric level control, and a peak meter with a dBFS readout.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a3789e86902d1079fbb890485e6c548f2e38670c22be21b7be0e553ef780ae5d -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:395170de85df44edaff0b2bdb487ebde3a1261072afe6f63a4d2770e1c7f5a73 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e1f55be680bf1cbfa086fcf17fee49aa902c45b5a17aede4814004c7451abf83 -->

- **Effects** contains 11 inserts per pad and on Master. Each has presets, bypass, A/B comparison and reset. **Parametric EQ** has eight draggable bands, editable filter types, frequency, gain, Q and 12/24 dB/oct cut slopes. Its graph shows the calculated response and an optional input spectrum.
- The rack includes parallel compression, saturation oversampling, Bitcrusher bit depth and sample-rate reduction, stereo chorus, adjustable phaser sweep, tremolo waves, tempo-synced cross-feedback delay, reverb filtering and optional sample peak clipping. Limiter does not measure true peak. Sample-rate reduction requires AudioWorklet support. The same processing is used for playback and audio export.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:55b12216c743c51be57e7d4712878e057f5f932a190931da3d6d7669c60200f7 -->

- Existing projects keep their original EQ settings and effect defaults. Portable project files that use the expanded settings or bypass use format version 4 and require this version of SAJKO Pocket BeatStudio.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:545062f2e1bb1a4c6ee31c20e66bb4a1e3fb148b359df3de5b540bff46bd0f76 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ac8c25d38f6da4a304bc4e1b7f6bb56bc59a6a0f145b36e335ee9f8d48ec7aa1 -->

- Click the pad display in any tab to pick a pad from any bank. On **Pads** or in **Sample Editor**, spread or pinch two fingers over the waveform to zoom around their midpoint, including in Chop mode.

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6fa76d6c114e0da228400b3829e2c75dcdf862393a02425ad8fd5a46f85e5900 -->

- In **Find Sample**, expand **Built-in samples** to browse Drums, Bass, instruments & FX, Loops, and Kits. **Live Record** starts a take, and **Input settings** contains the input selector, microphone device and level check.
- Use **Preview** to listen to a built-in or online sound. **Send to pad** loads the full sound on the selected pad and opens Pads. **Send to Sample Editor** opens it as a working sample for trimming or chopping. Commons and Openverse sounds retain their source and license.
- On Android 10+, open **Find Sample → Download from YouTube**, load a link with **Play**, and audition it in the small player. Set IN in whole seconds and OUT up to 59 seconds later. **Use preview position as IN** copies the current second and sets a default five-second take.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8a1a9b7903523dbd0f1966ed7ed750bb7fee53fb853c3fadad2ca40261de5c12 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:10a35d6d19e18f36b643b849f67e751b705a7f3b74844d9b57662214508efed3 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:cce1056bfe34fa89ec4813538147218cc8d971fce4fb958d4754a69a7f56876e -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f26b861b5d182736ede03879762fe30a202d9cd2b2683758a64c96105cdf179e -->

- Tap **Play & record** and approve Android capture. The studio starts listening before it opens the external player at IN. On supported devices, leave **Try split screen when recording** on to request side-by-side playback. Press Play in the external player if needed. Capture starts when audio is detected and ends after OUT minus IN. The take goes to the pad or Sample Editor, depending on where you opened Find Sample. The external player may keep playing. If it blocks capture, no silent take is saved. This feature records permitted device audio; it does not download a YouTube audio file.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fe6a6cc4999c060973af9a5d2cef983059392ae6d93c10f6618362f6e609abb3 -->

- In desktop Chrome or Edge, set the range, choose **Open at IN** and pause the new video tab. Back in SAJKO Pocket BeatStudio click **Share tab & record**, pick that tab, and enable **Share tab audio**. Press Play in the shared tab once SAJKO Pocket BeatStudio is ready. SAJKO Pocket BeatStudio measures the capture from audible playback, so the external player's seek precision, autoplay, and ads affect which audio is recorded. If an embedded Preview blocks screen sharing, open SAJKO Pocket BeatStudio directly in the browser.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0d18c403c5127550155521ed2e2173a18be3872e196582496c82e27c48a9d351 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b4b384b11617260ad2db9d7434755dbef89b50574e4ace9c1124007c1dab2de2 -->

- Paste a YouTube link to preview it inside the studio without a key. To search for videos inside the studio, enter a YouTube Data API key in **Search settings**. Without a key, a text search offers an optional **Open search on YouTube** link and keeps the studio open. The key is cleared when you close the dialog.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:25780fbea3ed5ff47032d1d7b0ce40a6d24068182875b9c3c066dcb7367b65c3 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:13fee65486e77af1e1d53bef0b88c2afba70daebb7b286ee290518135f73009d -->

- **Pads → Sample waveform → Mic → Live Record** loads a microphone take directly to the selected pad.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ed4c41db49a6529ba03384a7b343ccb03470835a1200aee35d3d7926313034ec -->

The APK records native PCM WAV after Android grants microphone access. On Android 10+, **Device audio** separately requests Android’s recording consent and captures eligible audio playing in other apps. It excludes SAJKO Pocket BeatStudio’s built-in player and respects the other app’s capture restrictions. Choose **Stop & load** to finish, or wait for the recording to end automatically after up to a minute.

<!-- /coderabbit-ai-generated:v1 -->
- The APK uses native HTTPS for library search and audio fetch. If WebView cannot decode a public remote audio file, the Android decoder can try converting it to WAV.

<!-- /coderabbit-ai-generated:v1 -->
- Projects from v0.2.0 open normally. Audio files are saved separately from the pattern data so editing clips and notes does not copy all the project audio to storage.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c297a8fd667b7c61936a8c69add97432415e515d193397da199bfaf6c1374628 -->

To build locally, use a JDK (verified with OpenJDK 17), Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME`, `SAJO_KEYSTORE`, `SAJO_KEY_PASSWORD`, and optionally `SAJO_KEY_ALIAS` (defaults to `sajo`). Run `bash android/build-apk.sh /path/to/sajko-pocket-beatstudio.apk`. Use the same signing key to install updates over a previous build.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8ac550b2cf343c7d0564b8a0c6d454bd050353a76a231bbfa996ec711b3c292e -->

- **File → New project** opens project setup before creating a blank project; templates also open setup with their defaults. **Settings → Project setup** edits the same tempo, meter, grid, count-in and default export options later.
- **Undo / Redo** in the header covers project edits and Chop markers during the current session. Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (or Ctrl/Cmd+Y) work outside text fields. History stops playback when restored, is bounded to 30 edits and 128 MB of retained sample audio where possible, and clears when a project is closed. Chop markers are session-only.

<!-- /coderabbit-ai-generated:v1 -->
