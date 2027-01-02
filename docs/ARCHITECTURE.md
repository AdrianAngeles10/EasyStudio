# How the code is organized

There is no framework and no build step. The browser loads `src/main.js` as a JavaScript module, and everything else is
imported from there.

## Folders

| Folder          | Job                                                                                           | Knows about the page?        |
| --------------- | --------------------------------------------------------------------------------------------- | ---------------------------- |
| `src/analysis/` | Listening: from samples to notes, drum hits, tempo and key                                    | No                           |
| `src/audio/`    | Making sound: instruments, drum kits, mixer, WAV files                                        | No                           |
| `src/music/`    | Music theory, the library of progressions and beats, and the code that writes parts from them | No                           |
| `src/project/`  | The song itself: tracks and notes, combining songs, adding ideas, undo, saving                | No                           |
| `src/sheet/`    | Reading sheet music from a picture, and drawing a song as sheet music                         | No                           |
| `src/playback/` | Playing a project in time, and the recording track                                            | Only to show status messages |
| `src/editor/`   | The piano roll, track panel, toolbar, ideas panel and Clean filter                            | Yes                          |
| `src/dialogs/`  | The Start, Open, Sheet music and Export dialogs                                               | Yes                          |
| `styles/`       | One stylesheet per part of the page                                                           |                              |
| `vendor/`       | Other people's code, unchanged apart from packaging                                           |                              |

## Rules that keep it tidy

- **One owner for data.** `project/state.js` holds everything shared. `state.project` is what gets saved; it is plain
  data, so saving and undo are both just `JSON.stringify`.
- **Lower layers don't call the page.** When playback or undo changes something, it sends an event (`events.js`), and
  `main.js` decides what to refresh.
- **No circular imports.**
- **Edits end with `commit()`.** That records an undo step, saves, and refreshes the page.

## What happens when a song is opened

1. `dialogs/import-dialog.js` decodes the file and asks `analysis/analyse-sound.js` to listen to it.
2. `separation.js` splits the sound into drums and music. `tempo.js` measures the pulse.
3. `pitch-model.js` runs Basic Pitch twice, on the full mix and on the music without drums.
4. `drum-candidates.js` and `note-candidates.js` list everything that might be real and measure evidence for it.
5. `transcribe.js` judges the candidates with decision trees (`trees.js`). It does this twice, and the second time each
   one also gets credit for repeating elsewhere in the song.
   Music without drums has its own judge in `quiet-music.js`, because its notes start softly and ring into each other. It
   also guesses whether it hears a piano, which is then split into two hands, or strings and winds. Songs with drums never
   go through it.
6. `track-roles.js` estimates whether each note is melody, chords or bass. `melody-lines.js` then follows each tune
   through time, so two melodies that play at once end up on two tracks instead of getting mixed.
7. `project/build-project.js` turns the result into tracks, finds bar 1 and lines notes up with the beat.

Steps 1 to 4 are slow and their result is kept, so "Find notes again" with different settings is almost instant.

## How ideas are made

1. `music/library.js` lists progressions, beats, bass lines and melody styles as plain data.
2. `music/compose.js` turns one of them into notes. Chords by genre are in `music/genres.js`, one line for each row. Bass lines and melodies need to know the chords, so they follow the
   Chords track, or `music/find-chords.js` works the chords out from the other notes.
3. `project/ideas.js` decides which track gets the notes. An idea replaces the selected track if it is the same kind.
   Otherwise it goes on an empty track of its kind or a new one, so music that isn't selected is never replaced unless
   the person picks Replace.

## How songs are combined

`project.sources` lists every opened song, and each of its tracks has a matching `source`. `project/combine.js` moves an
added song into the project's key and tempo. The recordings are too big to save with the song, so they are kept apart in
`state.recordings`, and `playback/recording.js` stretches them to fit.

## Mixer and effects

`audio/effects.js` has a recipe for every effect: its knobs, and how to build it from Web Audio nodes. The mixer screen and
the song files read the same recipes, so a new effect only has to be added there. `audio/more-effects.js` holds the second
half of the effects, `audio/effect-parts.js` the pieces they are built from, and `audio/ready-racks.js` the one-press sounds
for each kind of instrument. `createRack()` connects a track's effects
in order and only rebuilds them when one is added, removed or moved. `audio/mixer.js` joins the tracks, for playing and for
export alike. `editor/mixer-panel.js` draws the strips and the rack, and `editor/knob.js` the knobs.

## Song files to share

`project/song-file.js` turns a song into a text file and back. `cleanSong()` holds the list of everything a song may
contain. Saving and opening both go through it, so a new field on tracks or notes is left out of files until it is added
there. That keeps private things in, and keeps a file from a stranger from bringing in anything but music.
`trimSound()` removes the parts of a recording that were cut away. `dialogs/song-file-dialog.js` does the rest.

## Sound files and voices

A sound that should stay a sound becomes a track with one clip and a source of its own (`project/sounds.js`). A source with a
`kind` is such a sound; one without is a song that was turned into notes. `dialogs/sound-file.js` adds files and
`dialogs/voice-dialog.js` records. A file keeps its own speed when the tempo changes: `commit()` then recounts how many
beats it covers. A voice is stretched instead, so that it stays in time with the song.

`playback/record-take.js` does the counting in, the clicks and the timing for both this window and the humming one.

## Humming and beatboxing

`dialogs/hum-dialog.js` records with `audio/microphone.js`, which keeps plain samples and the exact time they start, so
notes can be lined up with the beat that was flashing or playing. `analysis/voice.js` follows the pitch and finds the
simplest row of steady notes that explains it, so wobbles and slides don't become notes. `analysis/beatbox.js` sorts
bursts of sound into kick, snare and hats. `project/hummed.js` then moves the result onto the beat, into the key and into
the right octave. The recording itself is not kept.

## Reading sheet music

`dialogs/sheet-dialog.js` loads the pictures and shows the result. The work happens in `src/sheet/`:

1. `find-staves.js` evens out shadows, finds every group of five lines and follows it across the page, because photos are
   never quite flat. Each staff is cut out as a straight strip with 8 pixels between its lines.
2. `spot-symbols.js` runs a small neural network on each strip. It answers what is where: notes, rests, clefs, signs, bar
   lines. For notes it also says how long they are. `network.js` holds what it learned. It was trained for this app on
   generated pages, and it runs with the TensorFlow.js that is already in `vendor/`.
3. `read-score.js` turns symbols into pitches and times. If the lengths in a bar don't add up, it tries what else the least
   certain symbols could be.
4. `project/sheet-project.js` makes tracks out of the staves.

## Writing sheet music

`sheet/write-score.js` turns tracks into bars of ordinary note lengths and decides how each pitch is spelled.
`sheet/draw-score.js` lays them out in rows and draws an SVG. The clefs, rests and other signs are shapes in
`sheet/signs.js`, so no music font is needed.

## Sections, moods and checking

- `project/sections.js` keeps `project.sections`, a list of names and lengths. Moving one cuts every track at the section
  edges and puts the pieces back in the new order. "Make this a full song" repeats the idea for each section and decides
  which tracks play there.
- `project/moods.js` changes the key, speed, loudness, drums and sounds of a finished project.
- `project/check-song.js` returns a list of problems, each with a `fix()`. `playback/measure-levels.js` plays every track
  silently to learn how loud it really is, because the volume sliders don't say.

## Saving

`project/library.js` keeps each song and its versions in IndexedDB. Which song a project belongs to is stored in the
project itself (`project.song`), so undoing past the start of a new song goes back to saving the right one. Ready-made songs that nobody
changed are dropped when another song opens. Recordings are stored once and shared by every song and version using them.

## Keeping the page moving

Listening to a song is slow work, so `analysis/in-background.js` hands it to `analysis/worker.js`, a second thread. Where
a browser can't do that, the same steps run on the page and take short breaks (`takeBreak()` in `src/util.js`). Two rules
for the page itself: never change a CSS variable on `body` while a song plays, because the browser then re-checks every
element, and no blur behind windows, because redrawing it takes the graphics card away from the pitch model.

## The look

The app is black with thin, large titles. Only one button at a time is light: the next thing to do (Play, or the main
button of a window). Soft colors only tell the kinds of tracks apart. The main buttons have an icon with a word under it
(the class `cap`). `styles/base.css` holds the colors for the page and `src/editor/look.js` the matching ones for the
canvases. `src/dialogs/open-window.js` lets a window
grow out of the button that was pressed. Track colors are `TRACK_COLORS` in `src/util.js`. When they
change, add the old list to `src/project/upgrade.js` so that saved songs follow.

## Short names in the data

Songs contain thousands of notes, so their fields are short:

| Field         | Meaning                                                |
| ------------- | ------------------------------------------------------ |
| `i`           | id                                                     |
| `s`, `l`      | start and length, in beats                             |
| `p`           | pitch as a MIDI number, or the drum row                |
| `v`           | loudness, 0 to 1                                       |
| `c`           | how sure the app is, 0 to 1 (only on notes it found)   |
| `u`           | the person changed this note, so Clean leaves it alone |
| `o`, `g`, `m` | clips only: offset into the recording, gain, muted     |
