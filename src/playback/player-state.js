/* where playback is. "position" is the beat to start from; while playing, playheadBeat() works out the live one */
export const player = {
  context: null,
  mixer: null,
  playing: false,
  position: 0,
  startTime: 0, // audio clock time at which startBeat sounds
  startBeat: 0,
  scheduledBeat: 0, // notes before this beat have been handed to the audio engine
  timer: 0,
  voices: [],
  fitted: new Map(), // copies of recordings made for the current tempo and key
  previews: [], // sounds from trying something out, which stop when the next one starts
};
