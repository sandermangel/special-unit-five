'use strict';
globalThis.SU5 = globalThis.SU5 || {};

SU5.data = (function () {

  // ---- Tile legend -------------------------------------------------------
  // walk: can stand/move; los: blocks line of sight; cover: grants defense
  // when hugged; prop: decorative object drawn on the tile.
  const TILES = {
    '.': { name: 'grass',   walk: true,  los: false, cover: false },
    ',': { name: 'dirt',    walk: true,  los: false, cover: false },
    '=': { name: 'wood',    walk: true,  los: false, cover: false },
    ':': { name: 'stone',   walk: true,  los: false, cover: false },
    'r': { name: 'ritual',  walk: true,  los: false, cover: false },
    'X': { name: 'extract', walk: true,  los: false, cover: false, extract: true },
    '#': { name: 'wall',    walk: false, los: true,  cover: false },
    'p': { name: 'pillar',  walk: false, los: true,  cover: false },
    't': { name: 'tree',    walk: false, los: true,  cover: false },
    'c': { name: 'crate',   walk: false, los: false, cover: true },
    's': { name: 'sandbag', walk: false, los: false, cover: true },
    '~': { name: 'water',   walk: false, los: false, cover: false },
    'R': { name: 'wood',    walk: true,  los: false, cover: false, prop: 'radio' },
    'A': { name: 'stone',   walk: true,  los: false, cover: false, prop: 'artifact' },
  };

  // ---- Weapons -----------------------------------------------------------
  // acc: base hit%; falloff: acc lost per tile of distance; noise: alert radius.
  const WEAPONS = {
    sten:     { name: 'Silenced Sten Mk.IIS', range: 7,  dmg: 2, acc: 82, falloff: 4,   noise: 3,  owShots: 2 },
    scoped:   { name: 'Scoped Lee-Enfield',   range: 14, dmg: 4, acc: 96, falloff: 1.5, noise: 12, owShots: 1, minRange: 3 },
    shotgun:  { name: 'Sawn-off Browning',    range: 4,  dmg: 3, acc: 92, falloff: 8,   noise: 11, owShots: 1 },
    hexbolt:  { name: 'Warded Webley',        range: 6,  dmg: 2, acc: 78, falloff: 4,   noise: 6,  owShots: 1, occult: true, ignoreCover: true },
    kar98:    { name: 'Kar98k',               range: 9,  dmg: 2, acc: 70, falloff: 3.5, noise: 12, owShots: 1 },
    mp40:     { name: 'MP40',                 range: 7,  dmg: 2, acc: 76, falloff: 4,   noise: 11, owShots: 2 },
    cultgun:  { name: 'Gewehr 43',            range: 8,  dmg: 2, acc: 64, falloff: 3.5, noise: 12, owShots: 1 },
    hexstaff: { name: 'Black Sun Invocation', range: 8,  dmg: 3, acc: 82, falloff: 3,   noise: 8,  owShots: 1, occult: true, ignoreCover: true },
    claws:    { name: 'Spectral Claws',       range: 1.6, dmg: 3, acc: 95, falloff: 0,  noise: 2,  owShots: 1, occult: true, ignoreCover: true },
  };

  // ---- Squad -------------------------------------------------------------
  const CLASSES = {
    commando:  { label: 'Commando',  hp: 6, move: 6, weapon: 'sten',    initiative: 8, color: '#5a7a4a' },
    sniper:    { label: 'Sniper',    hp: 4, move: 4, weapon: 'scoped',  initiative: 9, color: '#6a6f52' },
    sapper:    { label: 'Sapper',    hp: 6, move: 5, weapon: 'shotgun', initiative: 6, color: '#7a6a45', satchels: 2 },
    occultist: { label: 'Occultist', hp: 4, move: 5, weapon: 'hexbolt', initiative: 7, color: '#4f5d73', veils: 1 },
  };

  const SQUAD = [
    { cls: 'commando',  name: 'Sgt. Alec Rhys',   nick: 'Ghost' },
    { cls: 'sniper',    name: 'Cpl. Maryam Khan', nick: 'Longeye' },
    { cls: 'sapper',    name: 'Cpl. Tom Doyle',   nick: 'Banger' },
    { cls: 'occultist', name: 'Dr. Evelyn Grey',  nick: 'The Grey' },
  ];

  // ---- Enemies -----------------------------------------------------------
  const ENEMIES = {
    guard:      { label: 'SS Schütze',      hp: 3, move: 4, weapon: 'kar98',    initiative: 5, vision: 8, color: '#3d4148' },
    officer:    { label: 'SS Offizier',     hp: 4, move: 4, weapon: 'mp40',     initiative: 6, vision: 9, color: '#2c2f36' },
    cultist:    { label: 'Ahnenerbe Adept', hp: 2, move: 4, weapon: 'cultgun',  initiative: 4, vision: 7, color: '#3a2f3d' },
    hierophant: { label: 'Hierophant',      hp: 8, move: 3, weapon: 'hexstaff', initiative: 7, vision: 9, color: '#4a2440' },
    shade:      { label: 'Shade',           hp: 4, move: 6, weapon: 'claws',    initiative: 8, vision: 7, color: '#1c2a30',
                  ethereal: true }, // only occult weapons harm it
  };

  const SATCHEL = { throwRange: 5, radius: 1.9, dmg: 5, noise: 16 };

  // ---- Missions ----------------------------------------------------------
  const MISSIONS = [
    {
      id: 'm1',
      name: 'Operation SILENT RELAY',
      briefing:
        'Normandy, 1943. An SS signals post in this farmhouse relays Ahnenerbe cipher ' +
        'traffic to Berlin — coordinates of dig sites we would rather they never reach.\n\n' +
        'Get in, destroy the cipher radio, and bring everyone home. The sentries do not ' +
        'know you are coming. Keep it that way for as long as you can.',
      map: [
        'tt.t....t.........t....tt.',
        '.t........................',
        '........##########........',
        '........#========#........',
        '........#=R======#........',
        '........#=========........',
        '........#========#........',
        '........#===c====#........',
        '........####=#####........',
        '.....c.............s.,,...',
        '.....cc............s.,,...',
        '...................s.,,...',
        '.............cc......,,...',
        '..t..................,,...',
        '.....................,,...',
        '.....................,,...',
        't....................,,...',
        'tXX..................,,...',
        'tXX.................t,,...',
        'tt.t................t..t.t',
      ],
      squadStarts: [[2, 15], [3, 15], [2, 16], [3, 16]],
      enemies: [
        { type: 'guard',   x: 10, y: 10, patrol: [[10, 10], [16, 10], [16, 12], [10, 12]] },
        { type: 'guard',   x: 12, y: 9,  facing: [0, 1] },
        { type: 'guard',   x: 21, y: 5,  patrol: [[21, 5], [21, 15]] },
        { type: 'guard',   x: 4,  y: 6,  patrol: [[4, 6], [4, 12]] },
        { type: 'guard',   x: 18, y: 12, facing: [-1, 0] },
        { type: 'officer', x: 14, y: 4,  patrol: [[14, 4], [10, 6]] },
      ],
      objectives: [
        { id: 'radio', type: 'demolish', label: 'Destroy the cipher radio', x: 10, y: 4 },
        { id: 'exfil', type: 'extract',  label: 'Extract the whole team', after: ['radio'] },
      ],
      winText: 'The relay is ash. Berlin hears only static tonight.',
    },
    {
      id: 'm2',
      name: 'Operation BLACK SUN',
      briefing:
        'Bavarian uplands, a night with no moon. The Ahnenerbe have raised a stone circle ' +
        'and their Hierophant is halfway through a working we do not intend to see finished.\n\n' +
        'Kill the Hierophant before the rite completes. You have very little time — when the ' +
        'counter reaches zero, whatever answers him will not care which uniform you wear.',
      map: [
        'tttt.tt......tt.....tttttt',
        'tt....................tttt',
        't....t.............t....tt',
        '..........................',
        '...t.................t....',
        '..........................',
        '..........p.....p.........',
        '...........rrrrr..........',
        '..t........rrrrr.......t..',
        '...........rrrrr..........',
        '...........rrrrr..........',
        '...........rrrrr..........',
        '..........p..p..p.........',
        '.....s.................s..',
        '..........................',
        '....c...........c.........',
        't........................t',
        'tt......................tt',
        'ttt........tt.........tttt',
        'tttttt....tttt......tttttt',
      ],
      squadStarts: [[12, 16], [13, 16], [12, 17], [13, 17]],
      enemies: [
        { type: 'hierophant', key: 'hierophant', x: 13, y: 9 },
        { type: 'cultist', x: 11, y: 8,  facing: [-1, 0] },
        { type: 'cultist', x: 15, y: 8,  facing: [1, 0] },
        { type: 'cultist', x: 11, y: 10, facing: [-1, 0] },
        { type: 'cultist', x: 15, y: 10, facing: [1, 0] },
        { type: 'cultist', x: 13, y: 7,  facing: [0, -1] },
        { type: 'guard',   x: 6,  y: 5,  patrol: [[6, 5], [6, 12]] },
        { type: 'guard',   x: 20, y: 5,  patrol: [[20, 5], [20, 12]] },
        { type: 'guard',   x: 8,  y: 14, patrol: [[8, 14], [18, 14]] },
        { type: 'guard',   x: 6,  y: 13, facing: [0, 1] },
        { type: 'guard',   x: 22, y: 13, facing: [0, 1] },
        { type: 'officer', x: 9,  y: 3,  patrol: [[9, 3], [17, 3]] },
      ],
      objectives: [
        { id: 'hiero', type: 'kill', label: 'Eliminate the Hierophant', target: 'hierophant' },
      ],
      doom: { rounds: 8, label: 'Ritual completes in' },
      loseTextDoom: 'The chanting stops. Something else begins. There is no report to file.',
      winText: 'The Hierophant falls mid-syllable. The circle goes dark and stays dark.',
    },
    {
      id: 'm3',
      name: 'Operation VAULT OF ECHOES',
      briefing:
        'Beneath a Thuringian hillside the Ahnenerbe keep their reliquary: a bunker vault ' +
        'holding a fragment of the Spear of Longinus. Our occult section wants it very badly.\n\n' +
        'One warning, from Dr. Grey herself: the vault has a warden that no bullet will touch. ' +
        'Only her warded rounds can harm it. Seize the fragment and extract through the entrance.',
      indoor: true,
      map: [
        '##########################',
        '#:::::::::#:::::::#::::::#',
        '#:::::::::#:::::::#::::::#',
        '#:::::::::#::p:p:::::::::#',
        '#:::::::::::::::::#::A:::#',
        '#:::::::::#:::::::#::::::#',
        '#:::::::::#::p:p::#::::::#',
        '#:::::::::#:::::::#::::::#',
        '####:#########:######:####',
        '#::::::::::::::::::::::::#',
        '#::::::::::::::::::::::::#',
        '######:#############:#####',
        '#:::::::::#::::::::::::::#',
        '#:::::::::#:::cc::::c::::#',
        '#:::::::::#::::::::::::::#',
        '#::::::::::::::::::::::::#',
        '#:XX::::::#::::::::::::::#',
        '#:XX::::::#::::::::::::::#',
        '#:::::::::#:::::::::::cc:#',
        '##########################',
      ],
      squadStarts: [[2, 15], [3, 15], [4, 16], [4, 17]],
      enemies: [
        { type: 'guard',   x: 2,  y: 9,  patrol: [[2, 9], [23, 9]] },
        { type: 'guard',   x: 23, y: 10, patrol: [[23, 10], [2, 10]] },
        { type: 'guard',   x: 3,  y: 3,  patrol: [[3, 3], [8, 3], [8, 6], [3, 6]] },
        { type: 'officer', x: 14, y: 5,  facing: [0, 1] },
        { type: 'cultist', x: 12, y: 2,  patrol: [[12, 2], [16, 2]] },
        { type: 'cultist', x: 20, y: 2,  facing: [0, 1] },
        { type: 'shade',   x: 22, y: 5,  patrol: [[20, 5], [23, 6]] },
        { type: 'guard',   x: 13, y: 14, patrol: [[13, 14], [22, 16]] },
        { type: 'guard',   x: 19, y: 13, facing: [-1, 0] },
      ],
      objectives: [
        { id: 'spear', type: 'interact', label: 'Seize the Spear fragment', x: 21, y: 4 },
        { id: 'exfil', type: 'extract',  label: 'Extract the whole team', after: ['spear'] },
      ],
      winText: 'The fragment is cold in its case, and the war is a fraction stranger — and shorter — than it was this morning.',
    },
  ];

  return { TILES, WEAPONS, CLASSES, SQUAD, ENEMIES, SATCHEL, MISSIONS };
})();
