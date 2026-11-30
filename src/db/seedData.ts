import {
  ArtworkAsset,
  Attire,
  CanonicalLibraryState,
  Character,
  Composition,
  Folder,
  Franchise,
  FullPreset,
  GallerySlotConfig,
  RecognitionPattern,
  UserCollection,
} from '../types';
import { combineFourBlocks, normalizePresetGroupKey } from '../utils/promptEngine';
import { normalizeTagForComparison, splitPromptTags } from '../utils/recognition';

interface PortraitPalette {
  bg1: string;
  bg2: string;
  hair: string;
  skin?: string;
  coat?: string;
  accent?: string;
  pose?: number;
  label?: string;
}

export function generateAtelierSvgUrl({
  bg1,
  bg2,
  hair,
  skin = '#f0c7b4',
  coat = '#263044',
  accent = '#e9c7a2',
  pose = 0,
  label,
}: PortraitPalette): string {
  const shift = [0, 9, -8, 5, -4][pose % 5];
  const caption = label || `ATELIER STUDY · ${String(pose + 1).padStart(2, '0')}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 900"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/></linearGradient><radialGradient id="glow"><stop stop-color="${accent}" stop-opacity=".55"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient><linearGradient id="cloth" x2="0" y2="1"><stop stop-color="${coat}"/><stop offset="1" stop-color="#17131e"/></linearGradient></defs><rect width="640" height="900" fill="url(#g)"/><circle cx="430" cy="290" r="260" fill="url(#glow)"/><path d="M0 720Q180 590 330 690T640 620V900H0Z" fill="#130e18" opacity=".42"/><path d="M${160 + shift} 900Q170 610 320 570Q490 600 520 900Z" fill="url(#cloth)"/><path d="M235 390Q210 200 320 155Q445 185 430 410L410 570Q320 640 235 550Z" fill="${skin}"/><path d="M208 395Q150 180 292 105Q440 65 465 265Q470 380 415 450L405 300Q365 260 326 260Q270 310 226 450Z" fill="${hair}"/><path d="M240 410Q270 365 300 390M350 390Q380 365 405 405" fill="none" stroke="#573d45" stroke-width="8" stroke-linecap="round"/><path d="M300 475Q330 490 360 470" fill="none" stroke="#9b5d66" stroke-width="7" stroke-linecap="round"/><path d="M255 555Q320 600 390 550L430 650Q320 705 210 650Z" fill="${accent}" opacity=".75"/><path d="M140 900Q170 675 270 630L320 700L370 630Q485 680 520 900Z" fill="url(#cloth)"/><path d="M80 0H560" stroke="${accent}" stroke-opacity=".35" stroke-width="2"/><path d="M60 760L580 170" stroke="white" stroke-opacity=".12" stroke-width="2"/><text x="42" y="840" fill="${accent}" font-family="Georgia" font-size="18" letter-spacing="6" opacity=".78">${caption}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export function createSeedLibraryState(): CanonicalLibraryState {
  const now = '2026-11-28T10:00:00.000Z';

  const franchises: Franchise[] = [
    {
      id: 'fran-dragon-ball',
      name: 'Dragon Ball',
      kind: 'Anime',
      description: 'Explore the characters and their individual galleries from this universe.',
      createdAt: now,
    },
    {
      id: 'fran-naruto',
      name: 'Naruto',
      kind: 'Anime',
      description: 'A shinobi world of resolve, rivalries and character studies.',
      createdAt: now,
    },
    {
      id: 'fran-marvel',
      name: 'Marvel',
      kind: 'Comics',
      description: 'Explore heroes and their individual character artwork collections.',
      createdAt: now,
    },
  ];

  const characters: Character[] = [
    {
      id: 'char-android18',
      franchiseId: 'fran-dragon-ball',
      name: 'Android 18',
      characterTags: '1girl, (android 18 (dragon ball):1.1), blonde hair, short hair, blue eyes, earrings',
      subtitle: 'The quiet force · Character portrait series',
      description:
        'A study in composed strength and understated elegance. Explore a curated sequence of portraits, movement studies and cinematic moments.',
      accent: '#c77b8f',
      coverArtworkId: 'art-android18-0',
      createdAt: now,
    },
    {
      id: 'char-bulma',
      franchiseId: 'fran-dragon-ball',
      name: 'Bulma',
      characterTags: '1girl, (bulma (dragon ball):1.1), turquoise hair, blue eyes, capsule corp',
      subtitle: 'Inventive spirit · Capsule-era studies',
      description:
        'Bright curiosity, restless invention and unmistakable style. A character edit moving between thoughtful portraits and kinetic moments.',
      accent: '#7696c4',
      coverArtworkId: 'art-bulma-0',
      createdAt: now,
    },
    {
      id: 'char-goku',
      franchiseId: 'fran-dragon-ball',
      name: 'Son Goku',
      characterTags: '1boy, (son goku (dragon ball):1.1), spiky black hair, dark eyes, muscular',
      subtitle: 'Limitless resolve · Warrior studies',
      description:
        'A celebration of motion, focus and boundless energy. Discover a sequence of dynamic character studies and quieter moments.',
      accent: '#d38c5c',
      coverArtworkId: 'art-goku-0',
      createdAt: now,
    },
    {
      id: 'char-vegeta',
      franchiseId: 'fran-dragon-ball',
      name: 'Vegeta',
      characterTags: '1boy, (vegeta (dragon ball):1.1), spiky black hair, widow peak, intense gaze',
      subtitle: 'Royal intensity · Saiyan portrait studies',
      description:
        'A precise visual study of pride, discipline and contained power, framed through dramatic light and sculptural composition.',
      accent: '#8e8eb9',
      coverArtworkId: 'art-vegeta-0',
      createdAt: now,
    },
    {
      id: 'char-naruto',
      franchiseId: 'fran-naruto',
      name: 'Naruto Uzumaki',
      characterTags: '1boy, (naruto uzumaki (naruto):1.1), spiky blonde hair, blue eyes, whisker markings',
      subtitle: 'Unbreakable spirit · Shinobi studies',
      description:
        'A shinobi world of resolve, rivalries and character studies.',
      accent: '#d58a54',
      coverArtworkId: 'art-naruto-0',
      createdAt: now,
    },
    {
      id: 'char-spidergwen',
      franchiseId: 'fran-marvel',
      name: 'Spider-Gwen',
      characterTags: '1girl, (spider-gwen (marvel):1.1), blonde hair, undercut, blue eyes',
      subtitle: 'Across the city · Hero studies',
      description:
        'A city-lit sequence of motion, color and character.',
      accent: '#c77b9d',
      coverArtworkId: 'art-spidergwen-0',
      createdAt: now,
    },
  ];

  const attires: Attire[] = [
    {
      id: 'att-a18-orig',
      characterId: 'char-android18',
      name: 'Red Ribbon Denim',
      attireTags: 'blue denim jacket, black vest, striped sleeves, dark skirt, brown boots',
      isOriginal: true,
      sourceArtworkId: 'art-android18-0',
      patternId: 'pat-denim-vest',
      createdAt: now,
    },
    {
      id: 'att-a18-casual',
      characterId: 'char-android18',
      name: 'Weekend Tracksuit',
      attireTags: 'lavender tracksuit, white collar, zip jacket, athletic pants',
      isOriginal: false,
      sourceArtworkId: 'art-android18-1',
      patternId: null,
      createdAt: now,
    },
    {
      id: 'att-bulma-orig',
      characterId: 'char-bulma',
      name: 'Pink Capsule Dress',
      attireTags: 'pink mini dress, red ribbon, utility belt, purple boots',
      isOriginal: true,
      sourceArtworkId: 'art-bulma-0',
      patternId: null,
      createdAt: now,
    },
    {
      id: 'att-bulma-lab',
      characterId: 'char-bulma',
      name: 'Lab Coat & Scarf',
      attireTags: 'white lab coat, red scarf, black turtleneck, fitted trousers',
      isOriginal: false,
      sourceArtworkId: 'art-bulma-2',
      patternId: null,
      createdAt: now,
    },
    {
      id: 'att-goku-orig',
      characterId: 'char-goku',
      name: 'Turtle Hermit Gi',
      attireTags: 'orange martial arts gi, blue undershirt, blue sash belt, blue wristbands, martial boots',
      isOriginal: true,
      sourceArtworkId: 'art-goku-0',
      patternId: null,
      createdAt: now,
    },
    {
      id: 'att-vegeta-orig',
      characterId: 'char-vegeta',
      name: 'Saiyan Battle Armor',
      attireTags: 'white and gold battle armor, blue bodysuit, white gloves, white boots',
      isOriginal: true,
      sourceArtworkId: 'art-vegeta-0',
      patternId: null,
      createdAt: now,
    },
    {
      id: 'att-naruto-orig',
      characterId: 'char-naruto',
      name: 'Orange Shinobi Jacket',
      attireTags: 'orange and black tracksuit jacket, leaf headband, shinobi sandals',
      isOriginal: true,
      sourceArtworkId: 'art-naruto-0',
      patternId: null,
      createdAt: now,
    },
    {
      id: 'att-gwen-orig',
      characterId: 'char-spidergwen',
      name: 'Ghost-Spider Suit',
      attireTags: 'white hooded bodysuit, black torso, magenta webbing accents, teal ballet shoes',
      isOriginal: true,
      sourceArtworkId: 'art-spidergwen-0',
      patternId: null,
      createdAt: now,
    },
  ];

  const presets: FullPreset[] = [
    {
      id: 'preset-standing',
      title: 'Standing',
      groupKey: normalizePresetGroupKey('Standing'),
      imageUrl: generateAtelierSvgUrl({
        bg1: '#3b1728',
        bg2: '#c16f86',
        hair: '#e4d7c4',
        coat: '#263348',
        accent: '#e6c9a0',
        pose: 0,
        label: 'PRESET · STANDING',
      }),
      quality: 'masterpiece, best quality, ultra-detailed, crisp lineart',
      bpe: 'full body, standing, relaxed posture, looking at viewer, calm expression',
      bgLighting: 'rose-toned studio backdrop, softbox key light, subtle rim light',
      level: 4,
      priorityRank: 2,
      createdAt: now,
    },
    {
      id: 'preset-sitting',
      title: 'Sitting',
      groupKey: normalizePresetGroupKey('Sitting'),
      imageUrl: generateAtelierSvgUrl({
        bg1: '#30253d',
        bg2: '#9c6c86',
        hair: '#e7ddc8',
        coat: '#39404d',
        accent: '#e4b7bb',
        pose: 1,
        label: 'PRESET · SITTING',
      }),
      quality: 'masterpiece, best quality, anime illustration, refined shading',
      bpe: 'sitting, crossed legs, leaning slightly, gentle smile, upper body',
      bgLighting: 'warm interior lounge, ambient dusk window light, soft depth of field',
      level: 6,
      priorityRank: 5,
      createdAt: now,
    },
    {
      id: 'preset-fighting',
      title: 'Fighting',
      groupKey: normalizePresetGroupKey('Fighting'),
      imageUrl: generateAtelierSvgUrl({
        bg1: '#171d35',
        bg2: '#6d719b',
        hair: '#d7c9b6',
        coat: '#31364d',
        accent: '#d5a1a9',
        pose: 2,
        label: 'PRESET · FIGHTING',
      }),
      quality: 'masterpiece, high quality, dynamic anime keyframe, sharp focus',
      bpe: 'fighting stance, dynamic action pose, intense expression, full body',
      bgLighting: 'dramatic storm atmosphere, volumetric rim lighting, flying sparks',
      level: 10,
      priorityRank: 1,
      createdAt: now,
    },
    {
      id: 'preset-portrait',
      title: 'Portrait',
      groupKey: normalizePresetGroupKey('Portrait'),
      imageUrl: generateAtelierSvgUrl({
        bg1: '#59343b',
        bg2: '#d49b91',
        hair: '#f0e3ce',
        coat: '#49303c',
        accent: '#f0d5bd',
        pose: 3,
        label: 'PRESET · PORTRAIT',
      }),
      quality: 'masterpiece, best quality, editorial character portrait, sharp focus',
      bpe: 'portrait, three-quarter view, composed expression, looking at viewer',
      bgLighting: 'porcelain golden hour light, clean neutral backdrop, soft fill light',
      level: 2,
      priorityRank: 3,
      createdAt: now,
    },
    {
      id: 'preset-closeup',
      title: 'Close-up',
      groupKey: normalizePresetGroupKey('Close-up'),
      imageUrl: generateAtelierSvgUrl({
        bg1: '#252b35',
        bg2: '#9b7885',
        hair: '#e3d6c3',
        coat: '#263044',
        accent: '#d9b9a7',
        pose: 4,
        label: 'PRESET · CLOSE-UP',
      }),
      quality: 'masterpiece, ultra-detailed eyes, luminous skin shading, highres',
      bpe: 'close-up, expressive eyes, subtle smile, head and shoulders',
      bgLighting: 'blue hour ambience, cool gradient background, soft rim light',
      level: 8,
      priorityRank: 4,
      createdAt: now,
    },
    {
      id: 'preset-standing-alt',
      title: 'Standing 1',
      groupKey: normalizePresetGroupKey('Standing 1'),
      imageUrl: generateAtelierSvgUrl({
        bg1: '#25364f',
        bg2: '#8da9cf',
        hair: '#4b86c7',
        coat: '#354a68',
        accent: '#edc5b8',
        pose: 0,
        label: 'PRESET · STANDING 1',
      }),
      quality: 'masterpiece, best quality, clean illustration, vivid color',
      bpe: 'standing, hands on hips, confident pose, looking at viewer',
      bgLighting: 'bright daylight studio, crisp rim light, soft shadow',
      level: 5,
      priorityRank: 6,
      createdAt: now,
    },
  ];

  // Folder hierarchy matching Franchise -> Character -> Artwork + independent Full Presets
  const folders: Folder[] = [
    { id: 'fld-root', name: 'Neon Library', parentId: null, createdAt: now },
    { id: 'fld-franchises', name: 'Franchises', parentId: 'fld-root', createdAt: now },
    {
      id: 'fld-db',
      name: 'Dragon Ball',
      parentId: 'fld-franchises',
      franchiseId: 'fran-dragon-ball',
      createdAt: now,
    },
    {
      id: 'fld-naruto',
      name: 'Naruto',
      parentId: 'fld-franchises',
      franchiseId: 'fran-naruto',
      createdAt: now,
    },
    {
      id: 'fld-marvel',
      name: 'Marvel',
      parentId: 'fld-franchises',
      franchiseId: 'fran-marvel',
      createdAt: now,
    },
    {
      id: 'fld-a18',
      name: 'Android 18',
      parentId: 'fld-db',
      franchiseId: 'fran-dragon-ball',
      characterId: 'char-android18',
      createdAt: now,
    },
    {
      id: 'fld-bulma',
      name: 'Bulma',
      parentId: 'fld-db',
      franchiseId: 'fran-dragon-ball',
      characterId: 'char-bulma',
      createdAt: now,
    },
    {
      id: 'fld-goku',
      name: 'Son Goku',
      parentId: 'fld-db',
      franchiseId: 'fran-dragon-ball',
      characterId: 'char-goku',
      createdAt: now,
    },
    {
      id: 'fld-vegeta',
      name: 'Vegeta',
      parentId: 'fld-db',
      franchiseId: 'fran-dragon-ball',
      characterId: 'char-vegeta',
      createdAt: now,
    },
    {
      id: 'fld-uzumaki',
      name: 'Naruto Uzumaki',
      parentId: 'fld-naruto',
      franchiseId: 'fran-naruto',
      characterId: 'char-naruto',
      createdAt: now,
    },
    {
      id: 'fld-gwen',
      name: 'Spider-Gwen',
      parentId: 'fld-marvel',
      franchiseId: 'fran-marvel',
      characterId: 'char-spidergwen',
      createdAt: now,
    },
    { id: 'fld-presets', name: 'Full Presets', parentId: 'fld-root', createdAt: now },
    {
      id: 'fld-preset-standing',
      name: 'Standing',
      parentId: 'fld-presets',
      presetGroupKey: 'standing',
      createdAt: now,
    },
    {
      id: 'fld-preset-sitting',
      name: 'Sitting',
      parentId: 'fld-presets',
      presetGroupKey: 'sitting',
      createdAt: now,
    },
    {
      id: 'fld-preset-fighting',
      name: 'Fighting',
      parentId: 'fld-presets',
      presetGroupKey: 'fighting',
      createdAt: now,
    },
    {
      id: 'fld-preset-portrait',
      name: 'Portrait',
      parentId: 'fld-presets',
      presetGroupKey: 'portrait',
      createdAt: now,
    },
    {
      id: 'fld-preset-closeup',
      name: 'Close-up',
      parentId: 'fld-presets',
      presetGroupKey: 'close up',
      createdAt: now,
    },
  ];

  const charFolderMap: Record<string, string> = {
    'char-android18': 'fld-a18',
    'char-bulma': 'fld-bulma',
    'char-goku': 'fld-goku',
    'char-vegeta': 'fld-vegeta',
    'char-naruto': 'fld-uzumaki',
    'char-spidergwen': 'fld-gwen',
  };

  const presetMap: Record<string, FullPreset> = {
    Standing: presets[0],
    Sitting: presets[1],
    Fighting: presets[2],
    Portrait: presets[3],
    'Close-up': presets[4],
  };

  const rawWorks: Array<{
    key: string;
    charId: string;
    works: Array<[string, string, PortraitPalette]>;
  }> = [
    {
      key: 'android18',
      charId: 'char-android18',
      works: [
        ['Nocturne / 18', 'Standing', { bg1: '#3b1728', bg2: '#c16f86', hair: '#e4d7c4', coat: '#263348', accent: '#e6c9a0' }],
        ['Rose Protocol', 'Sitting', { bg1: '#30253d', bg2: '#9c6c86', hair: '#e7ddc8', coat: '#39404d', accent: '#e4b7bb' }],
        ['Quiet Voltage', 'Fighting', { bg1: '#171d35', bg2: '#6d719b', hair: '#d7c9b6', coat: '#31364d', accent: '#d5a1a9' }],
        ['Porcelain Hour', 'Portrait', { bg1: '#59343b', bg2: '#d49b91', hair: '#f0e3ce', coat: '#49303c', accent: '#f0d5bd' }],
        ['After the Storm', 'Close-up', { bg1: '#252b35', bg2: '#9b7885', hair: '#e3d6c3', coat: '#263044', accent: '#d9b9a7' }],
      ],
    },
    {
      key: 'bulma',
      charId: 'char-bulma',
      works: [
        ['Rose Protocol / B', 'Standing', { bg1: '#25364f', bg2: '#8da9cf', hair: '#4b86c7', coat: '#354a68', accent: '#edc5b8' }],
        ['Capsule Daydream', 'Sitting', { bg1: '#263e50', bg2: '#8fb6ba', hair: '#4d8bc8', coat: '#38566a', accent: '#e9c9a0' }],
        ['Inventor at Dawn', 'Fighting', { bg1: '#26304c', bg2: '#8d7caa', hair: '#4a83c4', coat: '#273c58', accent: '#e3b8ad' }],
        ['Blue Hour', 'Portrait', { bg1: '#24354e', bg2: '#a2b4cf', hair: '#5b91c9', coat: '#384a61', accent: '#f1d6c0' }],
        ['A Little Starlight', 'Close-up', { bg1: '#4b3858', bg2: '#c18fa6', hair: '#4e87c5', coat: '#333a57', accent: '#f0c9bd' }],
      ],
    },
    {
      key: 'goku',
      charId: 'char-goku',
      works: [
        ['Beyond the Horizon', 'Standing', { bg1: '#4d2531', bg2: '#e39a59', hair: '#1c1720', coat: '#d65e35', accent: '#f2c88b' }],
        ['Stillness Before', 'Sitting', { bg1: '#30374e', bg2: '#b17b5c', hair: '#17141a', coat: '#34445a', accent: '#e9c09a' }],
        ['Limit Break', 'Fighting', { bg1: '#5b1d29', bg2: '#e36b42', hair: '#21151a', coat: '#d45c38', accent: '#f5c77c' }],
        ['Sunlit Resolve', 'Portrait', { bg1: '#493342', bg2: '#c68a64', hair: '#21151a', coat: '#4a4352', accent: '#f0d0a0' }],
        ['Quiet Flame', 'Close-up', { bg1: '#332331', bg2: '#a95b4b', hair: '#17141a', coat: '#3e2930', accent: '#e9b77f' }],
      ],
    },
    {
      key: 'vegeta',
      charId: 'char-vegeta',
      works: [
        ['Crown of Silence', 'Standing', { bg1: '#23263e', bg2: '#7e759e', hair: '#17141d', coat: '#33405a', accent: '#d6c5df' }],
        ['Cold Orbit', 'Sitting', { bg1: '#202d43', bg2: '#788ea9', hair: '#17141d', coat: '#34475b', accent: '#c5d0dc' }],
        ['Royal Ascent', 'Fighting', { bg1: '#34233c', bg2: '#a35e78', hair: '#17141d', coat: '#38415b', accent: '#e0b5c5' }],
        ['Violet Hour', 'Portrait', { bg1: '#30283e', bg2: '#a58bab', hair: '#17141d', coat: '#3d354c', accent: '#e2c6d2' }],
        ['Gravity', 'Close-up', { bg1: '#1d2638', bg2: '#6d7798', hair: '#17141d', coat: '#2b3b50', accent: '#d4c4dc' }],
      ],
    },
    {
      key: 'naruto',
      charId: 'char-naruto',
      works: [
        ['Hidden Leaf Dawn', 'Standing', { bg1: '#4a3027', bg2: '#d58a54', hair: '#e9a64f', coat: '#33475a', accent: '#f2d09a' }],
        ['Quiet Resolve', 'Sitting', { bg1: '#26394a', bg2: '#7295a4', hair: '#e9a64f', coat: '#34465b', accent: '#e9c9a0' }],
        ['Rasengan Study', 'Fighting', { bg1: '#203a54', bg2: '#4e91bd', hair: '#e9a64f', coat: '#30465d', accent: '#b9dff0' }],
        ['Village Portrait', 'Portrait', { bg1: '#59403a', bg2: '#c58b69', hair: '#e9a64f', coat: '#3e4654', accent: '#f0d0ad' }],
        ['After the Mission', 'Close-up', { bg1: '#34313c', bg2: '#9c7868', hair: '#e9a64f', coat: '#303d4b', accent: '#e6c4a0' }],
      ],
    },
    {
      key: 'spidergwen',
      charId: 'char-spidergwen',
      works: [
        ['Ghost-Spider', 'Standing', { bg1: '#292b45', bg2: '#b36e91', hair: '#e8dce0', coat: '#3c3655', accent: '#f1c9d6' }],
        ['City in Bloom', 'Sitting', { bg1: '#25384c', bg2: '#8c7298', hair: '#e8dce0', coat: '#35465b', accent: '#e5b5c8' }],
        ['Webline Motion', 'Fighting', { bg1: '#282b48', bg2: '#c35d7f', hair: '#e8dce0', coat: '#303b58', accent: '#f0c5d0' }],
        ['Neon Rooftop', 'Portrait', { bg1: '#29253e', bg2: '#a65b82', hair: '#e8dce0', coat: '#39415a', accent: '#e9c4d1' }],
        ['Midnight Swing', 'Close-up', { bg1: '#202638', bg2: '#82678d', hair: '#e8dce0', coat: '#30394f', accent: '#d9c1dd' }],
      ],
    },
  ];

  const artworks: ArtworkAsset[] = [];

  for (const group of rawWorks) {
    const ch = characters.find((c) => c.id === group.charId)!;
    const origAttire = attires.find((a) => a.characterId === ch.id && a.isOriginal) || null;
    const altAttire = attires.find((a) => a.characterId === ch.id && !a.isOriginal) || origAttire;

    group.works.forEach((w, idx) => {
      const [title, presetName, palette] = w;
      const preset = presetMap[presetName];
      const attire = idx === 1 && altAttire ? altAttire : origAttire;
      const fourBlocks = {
        quality: preset.quality,
        characterAttire: attire ? `${ch.characterTags}, ${attire.attireTags}` : ch.characterTags,
        bpe: preset.bpe,
        bgLighting: preset.bgLighting,
      };
      const originalPrompt = combineFourBlocks(fourBlocks);

      artworks.push({
        id: `art-${group.key}-${idx}`,
        fileName: title,
        fileHash: `seed-${group.key}-${idx}`,
        mimeType: 'image/svg+xml',
        fileSize: 2150 + idx * 140,
        width: 1024,
        height: 1536,
        imageUrl: generateAtelierSvgUrl({ ...palette, pose: idx }),
        blobKey: null,
        category: 'Character Artwork',
        folderId: charFolderMap[ch.id] || 'fld-franchises',
        franchiseId: ch.franchiseId,
        characterId: ch.id,
        attireId: attire?.id || null,
        matchedPresetId: preset.id,
        matchStatus: 'matched',
        ambiguousPresetIds: [],
        manualLevel: null,
        isLevelOverridden: false,
        sourceMetadata: {
          positivePrompt: originalPrompt,
          negativePrompt: 'lowres, bad anatomy, bad hands, blurry, watermark',
          model: 'illustriousXL_v10.safetensors',
          sampler: 'euler_ancestral',
          steps: '28',
          cfg: '6.5',
          seed: String(482910300 + idx * 1731),
          scheduler: 'normal',
          rawPromptJson: '',
          rawWorkflowJson: '',
          extractionStatus: 'success',
          extractionNote: 'Starter library ComfyUI prompt record.',
        },
        fourBlocks,
        tags: [presetName.toLowerCase(), ch.name.toLowerCase(), 'studio'],
        createdAt: now,
        updatedAt: now,
      });
    });
  }

  const patterns: RecognitionPattern[] = [
    {
      id: 'pat-denim-vest',
      name: 'Red Ribbon Denim',
      normalizedTags: splitPromptTags(
        'blue denim jacket, black vest, striped sleeves, dark skirt, brown boots'
      ).map(normalizeTagForComparison),
      examplePrompt:
        '1girl, android 18 (dragon ball), blonde hair, blue denim jacket, black vest, striped sleeves, dark skirt, brown boots, standing',
      createdAt: now,
    },
  ];

  const compositions: Composition[] = [
    {
      id: 'comp-1',
      title: 'Android 18 · Standing',
      characterId: 'char-android18',
      attireId: 'att-a18-orig',
      originalAttireEnabled: true,
      presetId: 'preset-standing',
      fourBlocks: {
        quality: presets[0].quality,
        characterAttire: `${characters[0].characterTags}, ${attires[0].attireTags}`,
        bpe: presets[0].bpe,
        bgLighting: presets[0].bgLighting,
      },
      createdAt: now,
      updatedAt: now,
    },
  ];

  const collections: UserCollection[] = [
    {
      id: 'col-studies',
      name: 'Character Studies',
      artworkIds: ['art-android18-0', 'art-bulma-3', 'art-vegeta-3'],
      createdAt: now,
    },
    {
      id: 'col-experiments',
      name: 'Visual Experiments',
      artworkIds: ['art-goku-2', 'art-spidergwen-2', 'art-naruto-2'],
      createdAt: now,
    },
  ];

  // 5-slot Gallery Arrangements keyed by Character ID
  const arrangements: Record<string, GallerySlotConfig[]> = {};
  const defaultSlotPresets = [
    'preset-standing',
    'preset-sitting',
    'preset-fighting',
    'preset-portrait',
    'preset-closeup',
  ];
  for (const ch of characters) {
    arrangements[ch.id] = defaultSlotPresets.map((pid) => ({
      mode: 'auto',
      presetId: pid,
      artworkId: null,
    }));
  }

  return {
    franchises,
    characters,
    attires,
    presets,
    folders,
    artworks,
    patterns,
    compositions,
    favorites: ['art-android18-0', 'art-bulma-0', 'art-spidergwen-0'],
    pinned: ['art-android18-0', 'art-goku-2'],
    collections,
    arrangements,
    preferences: {
      activeExperience: 'studio',
      hiddenLevels: [],
      showLevelBadges: false,
      presetPriorityEnabled: false,
      assetViewMode: 'grid',
      maxLevel: 20,
      hideImagesActive: false,
      hideImagesShortcut: 'Ctrl+Shift+H',
      hideImagesButtonVisible: true,
    },
    composerDraft: {
      characterId: 'char-android18',
      attireId: 'att-a18-orig',
      originalAttireEnabled: true,
      presetId: 'preset-standing',
      fourBlocks: {
        quality: presets[0].quality,
        characterAttire: `${characters[0].characterTags}, ${attires[0].attireTags}`,
        bpe: presets[0].bpe,
        bgLighting: presets[0].bgLighting,
      },
      activeCompositionId: null,
      quickGenSourceArtworkId: null,
      quickGenNotice: null,
      dirty: false,
    },
  };
}
