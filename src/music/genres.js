/* Chords by genre. To add a genre, add an entry; it shows up in the Ideas panel by itself.
   style  how the chords are played, from CHORD_STYLES    inst  the sound that is usual for it    bpm  the usual speeds
   major and minor  progressions for each kind of key, as 'Name: chords'. See readNumeral() for how chords are written */

const genre = (id, name, style, inst, bpm, { major = [], minor = [] }) => ({
  id,
  name,
  style,
  inst,
  bpm,
  progressions: [
    ['major', major],
    ['minor', minor],
  ].flatMap(([mode, list]) =>
    list.map((line) => {
      const [title, chords] = line.split(': ');
      return { name: title, mode, chords: chords.split(' ') };
    }),
  ),
});

export const GENRE_GROUPS = [
  {
    name: 'Popular',
    genres: [
      genre('pop', 'Pop', 'pulse', 'brightpiano', [95, 125], {
        major: [
          'Radio hit: I V vi IV',
          'Big chorus: IV I V vi',
          'Sing along: I IV vi V',
          'Summer: I ii vi IV',
          'Love song: I iii IV V',
          'Lift off: IV V vi I',
          'Bright side: Iadd9 Vsus4 vi7 IVadd9',
          'Key change feeling: I V vi iii IV I ii V',
        ],
        minor: ['Dance floor cry: i VI III VII', 'Late text: i iv VI VII', 'Moody verse: i VII VI VII'],
      }),
      genre('rock', 'Rock', 'drive', 'crunch', [105, 150], {
        major: [
          'Garage: I5 IV5 V5 IV5',
          'Stadium: I V IV IV',
          'Highway: I bVII IV I',
          'Loud and proud: I bIII IV I',
          'Encore: bVI bVII I I',
          'Backstage: I IV bVII IV',
        ],
        minor: [
          'Amps up: i5 VI5 VII5 i5',
          'Hard road: i5 III5 VII5 IV5',
          'Power ballad: i VI III VII',
          'Rebel: i5 VII5 VI5 VII5',
        ],
      }),
      genre('rap', 'Rap and trap', 'late', 'dark', [130, 160], {
        major: ['Feel-good flow: Imaj7 vi7 ii7 V7', 'Victory lap: IV V iii vi'],
        minor: [
          'Dark loop: i VI i V',
          'Night shift: i i VI VI',
          'Pressure: i bII i bII',
          'Cold: i iv i v',
          'Money talk: i VI iv V',
          'Haunted keys: i #viidim7 VI V',
          'Come up: VI VII i i',
          'Two chords only: i VI',
        ],
      }),
      genre('country', 'Country', 'boomchick', 'steelg', [85, 125], {
        major: [
          'Front porch: I IV I V',
          'Pickup truck: I V IV I',
          'Small town: I IV V I',
          'Sunday drive: Iadd9 IV vi V',
          'Honky tonk: I I IV IV V V I I7',
          'Heartache: I vi IV V',
          'Whiskey: I II7 V7 I',
          'Homecoming: IV I V vi IV I V V',
        ],
        minor: ['Outlaw: i VII VI VII', 'Lonesome: i iv i V7'],
      }),
      genre('rnb', 'R&B', 'laidback', 'epiano', [65, 95], {
        major: [
          'Slow jam: Imaj9 vi9 ii9 V13',
          'Velvet: IVmaj9 iii7 vi9 vi9',
          'Candlelight: Imaj7 iii7 IVmaj7 iv6',
          'Smooth talk: ii9 V9sus4 Imaj9 VI7#9',
          'After hours: IVmaj7 V7 iii7 vi7',
          'Silk: IVmaj9 V6 iii7 VI7b9 ii9 V13 Imaj9 Imaj9',
        ],
        minor: ['Midnight call: i9 iv9 i9 V7#9', 'Rain on glass: VImaj7 v7 i9 i9', 'Body heat: i11 IV9 i11 IV9'],
      }),
      genre('indie', 'Indie', 'strum', 'egtr', [95, 135], {
        major: [
          'Bedroom: Imaj7 IVmaj7 Imaj7 IVmaj7',
          'Film camera: I iii vi IV',
          'Roof party: I IVmaj7 vi V',
          'Thrift store: I III IV iv',
          'Polaroid: Iadd9 iii7 IVmaj7 IVmaj7',
          'Long walk: vi IVmaj7 I Vsus4',
        ],
        minor: ['Grey sky: i7 VImaj7 IIImaj7 VII', 'Restless: i IV VI VII'],
      }),
      genre('folk', 'Folk', 'strum', 'folkguitar', [80, 120], {
        major: [
          'Campfire: I IV I V',
          'Old letter: I V vi IV',
          'River: I iii IV I',
          'Wanderer: I bVII I IV',
          'Morning light: Iadd9 Vsus4 IVadd9 IVadd9',
          'Harvest: I IV ii V',
        ],
        minor: ['Winter tale: i VII i v', 'Ghost story: i III VII i', 'Traveler: i IV VII i'],
      }),
    ],
  },
  {
    name: 'Jazz and soul',
    genres: [
      genre('jazz', 'Jazz', 'swing', 'jazzguitar', [110, 180], {
        major: [
          'Two five one: ii7 V7 Imaj7 Imaj7',
          'Turnaround: Imaj7 VI7 ii7 V7',
          'Rhythm: I6 vi7 ii7 V7',
          'Backdoor: Imaj7 iv7 bVII7 Imaj7',
          'Tritone trick: ii9 bII7#11 Imaj9 Imaj9',
          'Around the circle: iii7 VI7b9 ii9 V13',
          'Ladder: Imaj7 #idim7 ii7 #iidim7 iii7 VI7 ii7 V7',
          'Standard: vi7 ii7 V7 Imaj7 IVmaj7 VII7b9 iii7 VI7',
          'Giant leaps: Imaj7 bIII7 bVImaj7 VII7 IIImaj7 V7 Imaj7 Imaj7',
        ],
        minor: [
          'Minor two five: iim7b5 V7b9 i7 i7',
          'Smoky club: i6/9 iv7 iim7b5 V7#9',
          'Autumn: iv7 VII7 IIImaj7 VImaj7 iim7b5 V7b9 i7 i7',
          'So cool: i11 i11 bii11 i11',
          'Spy walk: i imaj7 i7 i6',
        ],
      }),
      genre('bossa', 'Bossa nova', 'bossa', 'nylon', [115, 150], {
        major: [
          'Beach walk: Imaj9 II9 ii9 V13',
          'Ocean breeze: Imaj7 #idim7 ii7 V7',
          'Sunset: Imaj9 iv6/9 iii7 VI7b9 ii9 V7b9 Imaj9 V13',
          'Quiet stars: vi7 #vdim7 v7 I7 IVmaj7 iv6 iii7 VI7',
          'Cafe table: I6/9 VI7b13 ii9 bII7#11',
          'Soft waves: Imaj7 ii7 iii7 ii7',
          'Sidewalk: Imaj9 Imaj9 II7#11 II7#11 ii9 bII7 Imaj9 bII7',
        ],
        minor: [
          'Blue shore: i9 i9 iim7b5 V7b9',
          'Longing: i6/9 V7#5 v7 I7b9 iv9 VII13 IIImaj9 V7b13',
          'Evening rain: i9 iv9 VII13 IIImaj9 VImaj7 iim7b5 V7b9 i6/9',
        ],
      }),
      genre('soul', 'Soul', 'laidback', 'organ', [70, 110], {
        major: [
          'Sunday best: I iii7 IVmaj7 V9sus4',
          'Sweet talk: I vi7 ii7 V7',
          'Stand tall: I I7 IV iv',
          'Promise: Imaj7 I7 IVmaj7 iv6',
          'Hold on: vi7 iii7 IV V9sus4',
          'Good loving: I IV I IV ii7 iii7 IV V7',
        ],
        minor: ['Cold world: i7 iv7 i7 V7#9', 'Deep water: i9 VII VImaj7 V7'],
      }),
      genre('neosoul', 'Neo soul', 'laidback', 'tinepiano', [70, 100], {
        major: [
          'Incense: IVmaj9 iii7 ii9 Imaj9',
          'Honey: ii9 V13 iii7 VI7#5',
          'Vinyl: Imaj9 IVmaj7#11 iii11 vi9',
          'Afternoon: IVmaj9 III7#9 vi9 v9',
          'Drip: ii11 bII7#11 Imaj13 VI7#9',
        ],
        minor: ['Slow burn: i9 iv11 VImaj9 V7#5', 'Moon bath: i11 VII13 VImaj9 V7#9', 'Orbit: VImaj9 V7#9 i11 i11'],
      }),
      genre('gospel', 'Gospel', 'laidback', 'rockorg', [65, 110], {
        major: [
          'Praise: I I7 IV #ivdim7 I VI7 ii7 V7',
          'Choir stand: I iii7 vi7 V9sus4',
          'Testify: IVmaj9 V9sus4 iii7 VI7#9',
          'Walk up: I ii7 iii7 IV',
          'Amen: IV iv I I',
          'Big finish: II7 V9sus4 V7b9 I',
        ],
        minor: ['Trouble: i iv7 i V7#9', 'Deliver me: i VI7 iim7b5 V7#5'],
      }),
      genre('blues', 'Blues', 'shuffle', 'upright', [70, 125], {
        major: [
          'Twelve bars: I7 I7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7',
          'Quick change: I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7',
          'Eight bars: I7 V7 IV7 IV7 I7 V7 I7 V7',
          'Turn it around: I7 IV7 I7 V7',
          'Jazz blues: I7 IV7 I7 I7 IV7 #ivdim7 I7 VI7 ii7 V7 I7 V7',
          'Boogie: I6 I7 IV6 IV7',
        ],
        minor: [
          'Minor blues: i7 i7 i7 i7 iv7 iv7 i7 i7 VI7 V7 i7 V7',
          'Thrill: i7 iv7 i7 V7#9',
          'Crossroads: i7 VII7 VI7 V7',
        ],
      }),
      genre('funk', 'Funk', 'funky', 'clav', [95, 120], {
        major: [
          'One chord groove: I9 I9 I9 IV9',
          'On the one: I7#9 I7#9 IV9 IV9',
          'Strut: I9 bVII9 IV9 I9',
          'Slippery: ii9 V9 ii9 V9',
          'Tight: I13 IV9 I13 V9',
        ],
        minor: ['Sidestep: i9 IV9 i9 IV9', 'Low cruise: i7 i7 VII VI7', 'Stank face: i7 bII7 i7 V7#9'],
      }),
      genre('disco', 'Disco', 'funky', 'strings', [112, 126], {
        major: [
          'Mirror ball: Imaj7 vi7 ii7 V7',
          'Platform shoes: IVmaj7 V iii7 vi7',
          'All night: ii7 V7 Imaj7 IVmaj7',
          'Glitter: IVmaj7 iii7 ii7 I',
        ],
        minor: [
          'Fever: i7 iv7 VII7 IIImaj7',
          'Survivor: i iv VII IIImaj7 VImaj7 iim7b5 V9sus4 V7',
          'Roller rink: i7 VII VImaj7 V7',
        ],
      }),
      genre('doowop', 'Doo-wop', 'triplets', 'doo', [60, 120], {
        major: [
          'Street corner: I vi IV V',
          'Prom night: I vi ii7 V7',
          'Milkshake: I I7 IV iv',
          'Moonlight: I iii IV V7',
          'Jukebox: I VI7 II7 V7',
          'Teen dream: Imaj7 vi7 ii7 V7',
        ],
        minor: ['Lonely: i VI iv V7'],
      }),
    ],
  },
  {
    name: 'Electronic',
    genres: [
      genre('dance', 'Dance and house', 'house', 'brightpiano', [118, 128], {
        major: [
          'Hands up: vi IV I V',
          'Piano house: I V ii IV',
          'Sunrise set: IVmaj7 V vi7 Iadd9',
          'Terrace: ii7 iii7 IVmaj7 V',
        ],
        minor: [
          'Warehouse: i7 VII VImaj7 VII',
          'Deep house: i9 iv9 i9 v9',
          'Club: i VI VII v',
          'Peak time: i III VII IV',
          'After party: i9 VImaj9 iv9 v7',
        ],
      }),
      genre('electronic', 'Electronic', 'chopped', 'super', [120, 140], {
        major: ['Festival: IV V vi I', 'Drop: vi IV V I', 'Laser: I V ii vi', 'Euphoria: IVadd9 Vsus4 vi7 Iadd9'],
        minor: [
          'Main stage: VI VII i i',
          'Build up: i VI III VII',
          'Pulse: i i VI VII',
          'Mainframe: i v VI iv',
          'Skyline: VI III VII i',
        ],
      }),
      genre('trance', 'Trance', 'arp', 'super', [130, 142], {
        major: ['Dawn: I V vi IV', 'Higher: IV I V vi'],
        minor: [
          'Uplift: i VI III VII',
          'Horizon: VI VII v i',
          'Weightless: i VII VI III iv i VI VII',
          'Tunnel: i i iv VI',
          'Sunrise: VImaj7 VII i7 IIIadd9',
        ],
      }),
      genre('techno', 'Techno', 'chopped', 'dark', [125, 145], {
        major: ['Machine: v7 v7 v7 v7'],
        minor: [
          'Basement: i9 i9 i9 i9',
          'Concrete: i7 i7 bII bII',
          'Strobe: i7 iv7 i7 iv7',
          'Night bus: i11 i11 VImaj7 VImaj7',
          'Metal door: i i #viidim7 i',
        ],
      }),
      genre('dnb', 'Drum and bass', 'held', 'warm', [165, 178], {
        major: ['Liquid: IVmaj9 iii7 vi9 vi9', 'Clear sky: Imaj9 vi9 IVmaj9 V9sus4'],
        minor: [
          'Rollers: i9 VImaj9 iv9 v7',
          'Late train: VImaj7 VII i9 i9',
          'Jungle: i9 iv9 i9 bIImaj7',
          'Undertow: i11 VII VImaj9 iv9',
        ],
      }),
      genre('dubstep', 'Dubstep', 'held', 'grit', [138, 145], {
        major: ['Melodic drop: IV V vi iii'],
        minor: [
          'Heavy: i VI VII v',
          'Warning: i bII i VII',
          'Sirens: i iv VI V',
          'Aftermath: VI VII i III',
          'Monster: i5 bII5 i5 VII5',
        ],
      }),
      genre('synthwave', 'Synthwave', 'arp', 'warm', [80, 115], {
        major: ['Neon beach: IV V iii vi', 'Convertible: I V vi IV'],
        minor: [
          'Night ride: i VI III VII',
          'Arcade: VI VII i i',
          'Chrome: i VII VI VII',
          'Grid: i iv VI VII',
          'Sunset strip: VImaj7 VII v7 i7',
          'Android: i III iv VI',
        ],
      }),
      genre('ambient', 'Ambient', 'held', 'pad', [55, 90], {
        major: [
          'Drift: Imaj9 IVmaj9 Imaj9 IVmaj9',
          'Snowfall: Iadd9 iii7 IVmaj7#11 Iadd9',
          'Still water: Isus2 Vsus4 IVadd9 Isus2',
          'Glow: IVmaj9 Imaj9 vi11 IVmaj9',
          'Space walk: Imaj7#11 II Imaj7#11 II',
        ],
        minor: ['Fog: iadd9 VImaj7 iadd9 VImaj7', 'Deep sea: i11 IIImaj9 VImaj9 iv9'],
      }),
      genre('lofi', 'Lo-fi', 'laidback', 'feltpiano', [70, 90], {
        major: [
          'Study: ii9 V13 Imaj9 vi9',
          'Rainy window: IVmaj7 iii7 ii7 Imaj7',
          'Warm tea: Imaj7 iii7 IVmaj7 iv6',
          'Sleepy: IVmaj9 iii7 VI7b9 ii9',
          'Notebook: Imaj9 vi9 ii9 V9sus4',
          'Bus ride: iii7 VI7 ii9 bII7',
        ],
        minor: ['Two am: i9 iv9 VII13 IIImaj9', 'Dusty: VImaj7 V7#9 i9 i9'],
      }),
      genre('hyperpop', 'Hyperpop', 'chopped', 'chipfat', [140, 180], {
        major: [
          'Sugar rush: IV V iii vi',
          'Glitch: IV V vi I',
          'Sparkle: Iadd9 Vsus4 IVadd9 iv',
          'Blush: IVmaj7 V III7 vi',
        ],
        minor: ['Crash: VI VII i III', 'Overload: i VI VII V'],
      }),
    ],
  },
  {
    name: 'Around the world',
    genres: [
      genre('latin', 'Salsa and Latin', 'montuno', 'piano', [90, 110], {
        major: ['Fiesta: I IV V IV', 'Dance step: I ii7 V7 I', 'Carnival: I VI7 ii7 V7', 'Montuno: I7 IV7 V7 IV7'],
        minor: [
          'Salsa night: i iv V7 iv',
          'Hot street: i VII VI V7',
          'Old Havana: i7 iv7 iim7b5 V7b9',
          'Cha cha: i7 IV7 i7 IV7',
          'Passion: i V7 V7 i',
        ],
      }),
      genre('reggaeton', 'Reggaeton', 'latinpush', 'pluck', [88, 100], {
        major: ['Beach club: vi IV I V', 'Sweet: I V vi IV'],
        minor: [
          'Perreo: i VI III VII',
          'Late night: i VII VI V',
          'Fuego: i iv VII III',
          'Slow wine: VI VII i i',
          'Heat: i i bII bII',
        ],
      }),
      genre('reggae', 'Reggae', 'skank', 'organ', [65, 90], {
        major: [
          'One drop: I V vi IV',
          'Island: I IV I V',
          'Easy: I ii I ii',
          'Sunny day: I iii IV V',
          'Roots: I bVII I bVII',
        ],
        minor: ['Dub: i iv i iv', 'Lion: i VII i VII', 'Rebel island: i7 v7 iv7 i7'],
      }),
      genre('ska', 'Ska', 'bounce', 'egtr', [120, 170], {
        major: ['Checkerboard: I IV V IV', 'Skip: I vi IV V', 'Pork pie: I I7 IV V7', 'Run around: I V IV V'],
        minor: ['Trouble town: i VII VI V7', 'Two tone: i iv i V7'],
      }),
      genre('afrobeats', 'Afrobeats', 'house', 'marimba', [98, 116], {
        major: [
          'Lagos sun: IV V iii vi',
          'Smooth ride: Imaj7 iii7 vi7 IVmaj7',
          'Sway: ii7 V vi7 IVmaj7',
          'Good energy: I V ii IV',
        ],
        minor: ['Night market: i VII VI v', 'Slow whine: i9 iv7 VII VImaj7', 'Log drum: i7 VImaj7 iv7 v7'],
      }),
      genre('flamenco', 'Flamenco', 'strum', 'classical', [90, 130], {
        major: ['Tablao: iii IV iii IV', 'Seville: vi V IV III'],
        minor: [
          'Andalusia: i VII VI V',
          'Red dress: V VI V VI',
          'Castanets: iv III bII I',
          'Stone street: i VII VI V7b9',
          'Bullring: V bVI bVII V',
        ],
      }),
      genre('celtic', 'Celtic', 'strum', 'folkharp', [90, 125], {
        major: [
          'Green hill: I bVII IV I',
          'Tavern dance: I V I bVII',
          'Farewell: I IV vi V',
          'Lullaby: Iadd9 IV Iadd9 V',
        ],
        minor: [
          'Old castle: i VII i VII',
          'Sea road: i III VII i',
          'Highland: i VII VI VII',
          'Shanty: i VII i v i VII v i',
        ],
      }),
      genre('citypop', 'City pop', 'funky', 'tines', [95, 118], {
        major: [
          'Plastic night: IVmaj7 III7 vi7 v7',
          'Skyscraper: IVmaj9 V9 iii7 vi9',
          'Harbor lights: Imaj9 IV9 iii7 VI7b9',
          'Taxi: ii9 V13 Imaj9 VI7#9',
          'Vending machine: IVmaj7 iv6 iii7 VI7 ii7 V9sus4 Imaj9 Imaj9',
        ],
        minor: ['Blue avenue: iv9 VII13 IIImaj9 VImaj7', 'Last train: VImaj7 V7#9 i9 I7'],
      }),
      genre('anime', 'Anime and J-pop', 'drive', 'brightpiano', [130, 180], {
        major: [
          'Royal road: IVmaj7 V7 iii7 vi',
          'Opening theme: IV V iii vi IV V I I',
          'Cherry blossom: I V vi iii IV I IV V',
          'Final episode: IV V #vdim7 vi',
          'Transformation: bVI bVII I I',
          'Rooftop: vi IV V I IV V III7 vi',
        ],
        minor: ['Rival: i VI VII III', 'Dark hero: i VII VI V7'],
      }),
    ],
  },
  {
    name: 'Heavy and strange',
    genres: [
      genre('punk', 'Punk', 'drive', 'crunch', [150, 200], {
        major: [
          'Three chords: I5 IV5 V5 V5',
          'Skate park: I5 V5 vi5 IV5',
          'Shout: I5 bIII5 IV5 IV5',
          'Basement show: I5 vi5 IV5 V5',
          'Fast one: IV5 I5 V5 I5',
        ],
        minor: ['Riot: i5 VI5 VII5 i5', 'No future: i5 III5 iv5 VI5'],
      }),
      genre('metal', 'Metal', 'gallop', 'metal', [120, 180], {
        major: ['Glory: I5 bVI5 bVII5 I5'],
        minor: [
          'Iron: i5 VI5 VII5 i5',
          'Doom: i5 bII5 i5 vb5',
          'Dragon: i5 VII5 VI5 VII5',
          'Thunder: i5 III5 bII5 i5',
          'War drums: i5 i5 iv5 v5',
          'Crypt: i bII #viidim7 i',
        ],
      }),
      genre('emo', 'Emo', 'picked', 'egtr', [120, 165], {
        major: [
          'Old hoodie: Iadd9 IVmaj7 vi7 V',
          'Diary: IVmaj7 I Vsus4 vi7',
          'Parking lot: I iii vi IV',
          'Goodbye: IVadd9 V vi7 iii7',
        ],
        minor: ['Rain: i VI III VII', 'Unsent: VImaj7 VII i7 IIIadd9'],
      }),
      genre('shoegaze', 'Shoegaze', 'pulse', 'ensemble', [85, 125], {
        major: [
          'Blur: Imaj7 IVmaj7 Imaj7 iv',
          'Pink noise: Iadd9 bVIImaj7 IVadd9 Iadd9',
          'Melt: Isus2 vi7 IVmaj7 IVmaj7',
          'Halo: I III IVmaj7 iv',
        ],
        minor: ['Static: iadd9 VImaj7 IIImaj7 VII', 'Undertone: i7 IV i7 VImaj7'],
      }),
      genre('cinematic', 'Movie score', 'held', 'ensemble', [60, 110], {
        major: ['Hero: I bVI bVII I', 'Wonder: I II I II', 'Far away: I bIII I bVI', 'Reunion: I V vi iii IV I ii V'],
        minor: [
          'Dark lord: i vi i vi',
          'Chase: i i bII bII',
          'Sacrifice: i VI III VII',
          'Tension: i #ivdim7 i V7b9',
          'Last stand: i VI iv V i VI VII i',
        ],
      }),
      genre('game', 'Game music', 'arp', 'chip25', [110, 160], {
        major: [
          'World one: I IV V I',
          'Overworld: I V bVII IV',
          'Bonus stage: I vi ii V',
          'Level clear: bVI bVII I I',
          'Item shop: Imaj7 vi7 ii7 V7',
        ],
        minor: [
          'Dungeon: i bII i VII',
          'Castle: i VI iv V',
          'Final boss: i VI bII V',
          'Water level: i9 VImaj7 iv9 VII',
        ],
      }),
    ],
  },
];

export const GENRES = GENRE_GROUPS.flatMap((group) => group.genres);

/* every different chord a genre uses, the most common first, with enough to choose from for the simple ones.
   read: turns a progression into chords in the key of the song. more: chords to fill up with */
export function genreChords({ progressions }, read, more, enough = 16) {
  const found = new Map();
  for (const progression of progressions)
    for (const chord of read(progression)) {
      const id = chord.root + chord.quality;
      found.set(id, { chord, times: (found.get(id)?.times ?? 0) + 1 });
    }
  const list = [...found.values()].sort((a, b) => b.times - a.times).map(({ chord }) => chord);
  for (const chord of more)
    if (list.length < enough && !found.has(chord.root + chord.quality)) {
      found.set(chord.root + chord.quality, true);
      list.push(chord);
    }
  return list;
}
