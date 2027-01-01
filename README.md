# ezstudios studios

![Tests](https://github.com/AdrianAngeles10/EasyStudio/actions/workflows/tests.yml/badge.svg)

A music maker that runs in your browser, for people who have never made music before. You don't need to know any music
theory: tap a few buttons to get chords, drums, a bass line and a melody that already fit together, then change whatever
you like. You can also open a song or video of your own and turn it into notes you can edit.

Everything happens on your own computer. Your songs are never uploaded, there is no account to make, and there are no cookies or tracking.

![The editor with a song open](docs/screenshot.png)

**Contents:** [Features](#features) · [How to run it](#how-to-run-it) · [Make your first song](#make-your-first-song) ·
[Shortcuts](#shortcuts) · [Good to know](#good-to-know) · [Legal notice](#legal-notice) ·
[For developers](#for-developers)

## Features

### Make music without experience

- **Start from a mood:** pick one, such as Chill or Boss fight, and get a whole song to change.
- **Chords:** see which chords go well next, or choose from 40 kinds of chord on any note and 26 ready-made progressions.
- **Chords by genre:** 41 genres, from pop, jazz, bossa nova and country to city pop, flamenco and shoegaze. Each has its own
  chords and its usual sound, and its usual rhythm if you want it.
- **Beats, bass lines and melodies:** add one with a click, or several, each on its own track. Bass lines and melodies follow
  your chords.
- **Record your mic:** sing, rap or play along with your song. The sound itself goes on its own track.
- **Add an MP3 or other sound file:** it plays just as it is, on its own track. Drag to move it or cut its ends.
- **Hum or beatbox:** record yourself and it becomes a melody, a bass line or drums, on the beat and in key.
- **Tap grid for drums:** 16 big squares per drum. Tap or slide to add hits, in one bar or every bar at once.
- **Stay in key:** keeps the notes you draw from sounding wrong.
- **Mood buttons:** make the whole song happier, sadder, calmer, more intense or fuller.
- **What sounds off?** finds wrong notes, clashes, bad timing and tracks that are too loud or too quiet, and fixes them.

### Build a full song

- **Make this a full song:** turns a short idea into a song with an intro, verses, choruses and an ending.
- **Song sections:** drag them to rearrange the song, or copy, loop and rename them.
- **Combine songs:** add several of your songs to one project. Each one is matched to your song's speed and key.

### Turn a recording into notes

- **Open a song or video you made or have permission to use:** MP3, WAV, OGG, MP4, MOV, WebM and anything else your browser can play.
- **Name it as you open it:** change the name before you add it. The file on your computer keeps its own name.
- **Separate tracks:** the melody, chords, bass and drums each get their own.
- **Music without drums:** pianos, strings and winds have their own detector. A piano is split into the right and the left
  hand, and strings are played by strings.
- **Clean filter:** crosses out notes that probably don't belong, so you can listen before removing them.
- **Keep the original:** cut up the recording, or play only its drums or only its music.
- **Cut a song before you open it:** drag two ends on a picture of the sound. You hear the exact spot where it gets cut.

### Sheet music

- **Open sheet music:** choose a photo or screenshot of printed notes and it becomes a song you can play and edit. You see a
  dot on every note it found, and bars that don't add up are marked. You can add several pages.
- **See your song as sheet music:** every track on its own staff, with the right clef and key. Print it, save it as a PDF, or
  save it as a picture.

### Edit and save

- **Move and copy tracks:** drag a track by its dots to put it somewhere else, or press Copy to duplicate it.
- **Piano roll:** draw, drag, stretch, split and copy notes, or move whole chords up and down.
- **197 instruments and 12 drum kits.** 97 of the instruments are acoustic: pianos, guitars, violins, flutes, saxes, brass,
  singers, bells and instruments from around the world. They are worked out by the app, not recordings, so there are no
  sound files to download or credit.
- **Project name at the top:** click it to rename your song.
- **My saved songs:** every song saves by itself, along with older versions you can go back to.
- **Mixer:** every track side by side with round knobs, faders, left/right and level meters. Each track, and the whole song,
  can have up to 8 effects in any order.
- **22 effects for every instrument:** distortion, overdrive, fuzz, guitar amp, reverb, delay, ping-pong, chorus, flanger,
  phaser, wah, robot and more. Press **Effects** next to an instrument to get sounds that suit it with one press, like Heavy
  metal for a guitar, Growl for a bass or Studio for a voice.
- **WAV export:** save the whole song, or one loop for a game.
- **Song files to share:** save a song as one `.txt` file, send it to a friend, and they can open it and keep working on it.

## How to run it

### On your computer

1. Install [Node.js](https://nodejs.org) 18 or newer. The LTS version is fine.
2. Get the project. On its GitHub page, press the green **Code** button, then **Download ZIP**, and unzip it.
3. Open a terminal in the project folder. On Windows, open the folder in File Explorer, click the address bar, type `cmd`
   and press Enter.
4. Start it:

   ```
   npm start
   ```

5. Open http://localhost:8080 in your browser. It is tested in Chrome.

Keep the terminal open while you use the app, and press Ctrl + C in it to stop. There is no `npm install` step, because
everything the app needs is included.

**If it doesn't work**

| Problem                                   | Fix                                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------- |
| "npm is not recognized"                   | Install Node.js, then close the terminal and open a new one.                      |
| Double-clicking `index.html` doesn't work | Browsers block this kind of app when it is opened as a file. Use `npm start`.     |
| "address already in use"                  | It is probably running in another terminal already. Close that one and try again. |

### Online, with GitHub Pages

1. On GitHub, open the repository's **Settings**, then **Pages**.
2. Under **Source**, pick **Deploy from a branch**.
3. Pick the **main** branch and the **/ (root)** folder, then **Save**.

After a minute or two, GitHub shows the address of your site. Anyone with the link can use it, with nothing to install.

## Make your first song

1. Pick a mood on the start screen and press play.
2. Open **Add chords and ideas** and try a different beat or melody until you like it.
3. Click the **Drums** track and tap some squares.
4. Press **Make this a full song**, then drag the sections into the order you want.
5. Press **What sounds off?** to check it.
6. Press **Export** to save it as a sound file, or as a song file to share.

## Shortcuts

| Key                            | What it does                                                    |
| ------------------------------ | --------------------------------------------------------------- |
| Space                          | Play or pause                                                   |
| 1, 2, 3                        | Draw, Select, Erase                                             |
| Right-click                    | Erase a note                                                    |
| Arrow keys                     | Move the selected notes (Shift with up or down moves an octave) |
| Ctrl Z, Ctrl Shift Z           | Undo, redo                                                      |
| Ctrl C, Ctrl X, Ctrl V, Ctrl D | Copy, cut, paste, duplicate                                     |
| S                              | Split at the playhead                                           |
| Ctrl + wheel, Alt + wheel      | Zoom time, zoom notes                                           |

## Good to know

- **Songs are saved in the browser you use.** They don't follow you to another device, and clearing the browser's data
  deletes them. Export anything you care about: a song file
  can be opened again later, here or on another computer.
- **What a song file contains:** the notes, sounds, settings, and the names of the song and its tracks. The app shows you the
  list before saving. It doesn't add your name, email, location, the date or older versions. Songs and
  tracks can be named after a file you opened, so check the names first.
  Recordings of your voice and other sounds are only included if you tick the box, and parts you cut away are left out.
- **Turning a song into notes is a best guess.** In tests on 40 generated songs it found about 78% of the notes, and about
  84% of the notes it wrote were right. Real songs, especially ones with vocals, will be messier.
- **Reading sheet music is a best guess too.** On 60 clean, computer-made pages it found over 99% of the notes.
  Photos will be messier. A treble clef with a small 8 under it, common for guitar, comes out an octave too high.
  Keep the page flat and well lit. It doesn't read handwritten notes, guitar tabs, chord names, drum parts or grace notes,
  and it doesn't know the speed, so set the BPM yourself. For a PDF, take a screenshot of the page.
- **Written sheet music is simplified.** Each track gets one line of music, rounded to sixteenth notes or triplets.
- **When two tunes play at once,** the second one goes on its own Melody 2 track. Expect about half of it to be missing.
- **Humming works best with clear, separate notes** ("da da da") in a quiet room. Recording needs a microphone, and the
  page has to be on localhost or an https address, such as GitHub Pages.
- **It assumes a steady speed and four beats to a bar,** except for sheet music, which can say otherwise.
- **Combining works best when the songs are close in speed and key.** A recording that is stretched a lot sounds rough.

## Legal notice

- **Only use music you have the right to use.** You are responsible for the files you open and for what you do with the
  results. Changing the notes or instruments of someone else's song doesn't make it yours.
- **No songs are included.** The app doesn't download music from anywhere. It only opens files you already have, and they
  stay on your computer.
- **No guarantees.** The app is provided as it is, without warranty of any kind.
- **Not connected to other companies.** ggeasy studios is not made or endorsed by Google, Spotify or any other company
  mentioned here. Their names belong to them.

## For developers

Plain JavaScript modules, with no framework, build step or packages to install. Run the tests with `npm test`.

```
src/
  analysis/   listening: separating drums, finding notes, tempo and key
  audio/      instruments, drum kits, mixer and WAV writing
  music/      chords, progressions, beats and the rules that write them
  project/    the song's data, combining songs, undo and saving
  playback/   playing the song in time
  sheet/      reading sheet music from a picture, and writing a song as sheet music
  editor/     the piano roll, track panel, toolbar, drum grid and ideas panel
  dialogs/    starting, opening and exporting
  main.js     starts the app and connects the parts
styles/       one stylesheet per part of the page
test/         tests, run with npm test
vendor/       TensorFlow.js and Spotify's Basic Pitch model
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the parts fit together and what happens when you open a song.

### Add an instrument

Add an entry to `INSTRUMENTS` in `src/audio/instruments.js`. The comment above it explains every setting. For example:

```js
glassbell: { g: 'Bells and mallets', name: 'Glass bell', fm: [7, 1.2], lv: 0.35, a: 0.002, d: 1.4, s: 0, r: 0.8 },
```

It shows up in the menu by itself. Acoustic instruments are in `src/audio/natural-instruments.js` and work the same way.

### Add a chord progression, beat or mood

They are all lists in `src/music/library.js`. Progressions are written as numerals, so they work in every key.

## Credits

Built with [TensorFlow.js](https://github.com/tensorflow/tfjs) and
[Basic Pitch](https://github.com/spotify/basic-pitch-ts). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
