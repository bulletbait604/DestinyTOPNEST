/**
 * Curated encounter drop lists for gear that is still earnable.
 *
 * The Bungie manifest does not map an item to an encounter. These lists are
 * keyed back to manifest item hashes after the names are resolved against
 * the generated catalog (plus a few reprised weapons the collectible source
 * string does not point at).
 *
 * Sources, checked against each other where they overlap:
 * - Kyber's Corner Vault of Glass, modified 2026-11-16:
 *   https://kyberscorner.com/destiny2/vaultofglass/
 * - Kyber's Corner Prophecy, modified 2026-10-13:
 *   https://kyberscorner.com/destiny2/prophecy/
 * - Kyber's Corner Sundered Doctrine, modified 2026-07-14:
 *   https://kyberscorner.com/destiny-2-sundered-doctrine-dungeon-loot-table/
 * - Kyber's Corner Duality armor slots, modified 2024-01-15, used only where
 *   the Nov 2026 dungeon table omits slots but still names Deep Explorer.
 * - LFCarry raid tables, updated 2026-11-21 (Update 9.7.0.6):
 *   https://lfcarry.com/guides/destiny-2-raid-loot-tables
 * - LFCarry dungeon tables, updated 2026-11-27 (Update 9.7.0.6):
 *   https://lfcarry.com/guides/destiny-2-dungeon-loot-tables
 *
 * Quest exotics (Wish-Ender, Gjallarhorn, Divinity, Xenophage, Necrochasm)
 * are not listed as encounter drops. Moonfang-X7 is omitted because the
 * Nov 27 2026 Prophecy table names CODA as the armor set and those pieces
 * are the releases.v970 manifest items. Prime Zealot, Kabr, and Hezen are
 * kept: they are the current Atheon's Memory pieces (releases.v970), not a
 * retired year-1 set.
 */

export interface EncounterSpec {
  name: string
  weapons?: string[]
  armorSlots?: string[]
  /** Limit armor to these set names. Omit to use every current set. */
  sets?: string[]
  anyLegendaryWeapon?: boolean
  anyArmor?: boolean
  obtain?: Record<string, string>
  detail?: Record<string, string>
}

export interface ActivityEncounterSpec {
  source: string
  url: string
  note: string
  exclude?: { name: string; reason: string }[]
  extra?: ExtraLootItem[]
  encounters: EncounterSpec[]
}

export interface ExtraLootItem {
  hash: number
  name: string
  iconPath: string
  kind: 'weapon' | 'armor'
  typeName: string
  slot: string
  tier: 'Exotic' | 'Legendary'
  className?: string
  setName?: string
}

const RAID = 'https://lfcarry.com/guides/destiny-2-raid-loot-tables'
const DUNGEON = 'https://lfcarry.com/guides/destiny-2-dungeon-loot-tables'
const KYBER_VOG = 'https://kyberscorner.com/destiny2/vaultofglass/'

const shatteredWeapons: ExtraLootItem[] = [
  item(2993995118, 'Fractethyst', 'Shotgun', 'Kinetic', '/common/destiny2_content/icons/9feb11833613f20e0e9bab915c4fa47a.jpg'),
  item(3245446311, 'Vulpecula', 'Hand Cannon', 'Kinetic', '/common/destiny2_content/icons/6495d6a04cc9e7c0515b27b26ad8be60.jpg'),
  item(1750388538, 'Chrysura Melo', 'Auto Rifle', 'Energy', '/common/destiny2_content/icons/52f79ce87b2041391ea2e33af8ee0906.jpg'),
  item(2966714447, 'Canis Major', 'Grenade Launcher', 'Power', '/common/destiny2_content/icons/cc48d0afb44de5a61bc9cc44bbc8897e.jpg'),
]

const pitWeapons: ExtraLootItem[] = [
  item(621450049, 'Adamantite', 'Auto Rifle', 'Kinetic', '/common/destiny2_content/icons/1986d831face6f7a188204509383574f.jpg'),
  item(1541324871, 'Refusal of the Call', 'Glaive', 'Kinetic', '/common/destiny2_content/icons/8aeced509e6d7bc990fe7ff67ad27d52.jpg'),
  item(1835232052, 'Psychopomp', 'Grenade Launcher', 'Energy', '/common/destiny2_content/icons/598311bfa0d3aaf60581688019fe096f.jpg'),
  item(4147428506, 'Eyes Unveiled', 'Linear Fusion Rifle', 'Power', '/common/destiny2_content/icons/1ffa0c9fba4b3cd1d64315760fe6978d.jpg'),
]

function item(hash: number, name: string, typeName: string, slot: string, iconPath: string): ExtraLootItem {
  return { hash, name, iconPath, kind: 'weapon', typeName, slot, tier: 'Legendary' }
}

export const ENCOUNTER_LOOT: Record<string, ActivityEncounterSpec> = {
  'vault of glass': {
    source: "Kyber's Corner (2026-11-16) and the Nov 21 2026 raid loot table agree.",
    url: KYBER_VOG,
    note: 'Prime Zealot, Kabr, and Hezen are the current Atheon\'s Memory armor (Armor 3.0). Hidden chests are not given their own weapons in these tables. Master challenges drop Timelost versions of the weapon named on that encounter. Found Verdict (Timelost) is the Maestro Glasser triumph, not a single encounter drop.',
    encounters: [
      {
        name: 'Confluxes',
        weapons: ['Vision of Confluence', 'Found Verdict', 'Corrective Measure'],
        armorSlots: ['Arms', 'Class Item'],
        detail: { 'Vision of Confluence': 'Master challenge also drops Vision of Confluence (Timelost).' },
      },
      {
        name: 'Oracles',
        weapons: ["Praedyth's Revenge", 'Vision of Confluence', 'Found Verdict'],
        armorSlots: ['Arms', 'Legs'],
        detail: { "Praedyth's Revenge": "Master challenge also drops Praedyth's Revenge (Timelost)." },
      },
      {
        name: 'Templar',
        weapons: ['Fatebringer', 'Vision of Confluence', 'Corrective Measure'],
        armorSlots: ['Arms', 'Chest'],
        detail: { Fatebringer: 'Master challenge also drops Fatebringer (Timelost).' },
      },
      {
        name: 'Gatekeeper',
        weapons: ['Fatebringer', 'Hezen Vengeance', 'Found Verdict'],
        armorSlots: ['Helmet', 'Legs'],
        detail: { 'Hezen Vengeance': 'Master challenge also drops Hezen Vengeance (Timelost).' },
      },
      {
        name: 'Atheon',
        weapons: ['Vex Mythoclast', "Praedyth's Revenge", 'Corrective Measure', 'Hezen Vengeance'],
        armorSlots: ['Helmet', 'Chest'],
        obtain: {
          'Vex Mythoclast': 'Rare drop from Atheon. After the first drop, the Tower kiosk sells it for Spoils of Conquest.',
        },
        detail: { 'Corrective Measure': 'Master challenge also drops Corrective Measure (Timelost).' },
      },
    ],
  },
  "salvation's edge": {
    source: 'Nov 21 2026 raid loot table.',
    url: RAID,
    note: 'Promised Reign, Reunion, and Victory are the current armor. Master challenges award Adept weapons; those Adept hashes are not given their own encounter row here.',
    encounters: [
      { name: 'Substratum', weapons: ['Nullify', 'Non-Denouement', 'Imminence'], armorSlots: ['Arms', 'Chest'] },
      {
        name: 'Herald of Finality',
        weapons: ['Summum Bonum', 'Non-Denouement', 'Forthcoming Deviance', 'Imminence'],
        armorSlots: ['Helmet', 'Class Item'],
      },
      { name: 'Repository', weapons: ['Nullify', 'Critical Anomaly', 'Forthcoming Deviance'], armorSlots: ['Arms'] },
      { name: 'Verity', weapons: ['Summum Bonum', 'Non-Denouement', 'Imminence'], armorSlots: ['Legs'] },
      {
        name: 'The Witness',
        weapons: ['Euphony', 'Summum Bonum', 'Nullify', 'Critical Anomaly'],
        armorSlots: ['Helmet', 'Legs'],
        obtain: { Euphony: 'Rare drop from The Witness.' },
      },
    ],
  },
  "king's fall": {
    source: 'Nov 21 2026 raid loot table. It matches the reprised encounter split.',
    url: RAID,
    note: 'Darkhollow, War Numen, and Worm God pieces are the current Oryx\'s Memory armor.',
    encounters: [
      { name: 'Totems', weapons: ['Doom of Chelchis', "Qullim's Terminus"], armorSlots: ['Class Item', 'Chest', 'Legs'] },
      { name: 'Warpriest', weapons: ['Smite of Merain', 'Defiance of Yasmin'], armorSlots: ['Arms', 'Chest'] },
      {
        name: 'Golgoroth',
        weapons: ["Qullim's Terminus", "Midha's Reckoning", "Zaouli's Bane"],
        armorSlots: ['Helmet', 'Legs'],
      },
      {
        name: 'Daughters of Oryx',
        weapons: ['Smite of Merain', 'Defiance of Yasmin', "Zaouli's Bane"],
        armorSlots: ['Arms', 'Chest'],
      },
      {
        name: 'Oryx',
        weapons: ['Touch of Malice'],
        anyLegendaryWeapon: true,
        armorSlots: ['Arms', 'Helmet'],
        obtain: { 'Touch of Malice': 'Rare drop from Oryx, the Taken King.' },
      },
    ],
  },
  "crota's end": {
    source: 'Nov 21 2026 raid loot table.',
    url: RAID,
    note: 'Necrochasm is the Bottomless Pit exotic quest, so it is not listed as a Crota drop.',
    exclude: [{ name: 'Necrochasm', reason: 'Bottomless Pit exotic quest, not a random encounter drop.' }],
    encounters: [
      {
        name: 'The Abyss',
        weapons: ['Song of Ir Yût', 'Fang of Ir Yût', 'Abyss Defiant'],
        armorSlots: ['Chest', 'Arms', 'Helmet'],
      },
      {
        name: 'The Bridge',
        weapons: ['Swordbreaker', 'Fang of Ir Yût', 'Oversoul Edict'],
        armorSlots: ['Chest', 'Arms', 'Legs'],
      },
      {
        name: 'Ir Yût',
        weapons: ['Word of Crota', 'Song of Ir Yût', 'Oversoul Edict'],
        armorSlots: ['Chest', 'Class Item', 'Legs'],
      },
      {
        name: 'Crota',
        weapons: ['Word of Crota', 'Abyss Defiant', 'Swordbreaker'],
        armorSlots: ['Helmet', 'Class Item', 'Legs'],
      },
    ],
  },
  'root of nightmares': {
    source: 'Nov 21 2026 raid loot table.',
    url: RAID,
    note: '',
    encounters: [
      {
        name: 'Cataclysm',
        weapons: ["Briar's Contempt", "Koraxis's Distress", "Nessa's Oblation"],
        armorSlots: ['Chest', 'Arms', 'Helmet'],
      },
      {
        name: 'Scission',
        weapons: ["Mykel's Reverence", "Koraxis's Distress", "Acasia's Dejection", "Nessa's Oblation"],
        armorSlots: ['Chest', 'Arms', 'Legs'],
      },
      {
        name: 'Macrocosm',
        weapons: ["Mykel's Reverence", "Rufus's Fury", "Acasia's Dejection", "Koraxis's Distress"],
        armorSlots: ['Chest', 'Class Item', 'Legs'],
      },
      {
        name: 'Nezarec',
        weapons: ['Conditional Finality'],
        anyLegendaryWeapon: true,
        armorSlots: ['Helmet', 'Legs', 'Class Item'],
        obtain: { 'Conditional Finality': 'Rare drop from Nezarec.' },
      },
    ],
  },
  'vow of the disciple': {
    source: 'Nov 21 2026 raid loot table.',
    url: RAID,
    note: '',
    encounters: [
      {
        name: 'Acquisition',
        weapons: ['Submission', 'Deliverance', 'Cataclysmic'],
        armorSlots: ['Helmet', 'Chest', 'Legs'],
      },
      {
        name: 'The Caretaker',
        weapons: ['Submission', 'Insidious', 'Cataclysmic', 'Forbearance'],
        armorSlots: ['Helmet', 'Arms', 'Class Item'],
      },
      { name: 'Exhibition', weapons: ['Submission', 'Deliverance'], armorSlots: ['Chest', 'Legs'] },
      {
        name: 'Rhulk',
        weapons: ['Collective Obligation', 'Insidious', "Lubrae's Ruin", 'Forbearance'],
        armorSlots: ['Helmet', 'Arms', 'Class Item'],
        obtain: { 'Collective Obligation': 'Rare drop from Rhulk, Disciple of the Witness.' },
      },
    ],
  },
  'deep stone crypt': {
    source: 'Nov 21 2026 raid loot table.',
    url: RAID,
    note: "Legacy's Oath is the current armor set.",
    encounters: [
      { name: 'Crypt Security', weapons: ['Trustee'], armorSlots: ['Arms', 'Legs', 'Class Item'] },
      { name: 'Atraks-1', weapons: ['Succession', 'Heritage'], armorSlots: ['Arms', 'Legs', 'Class Item'] },
      { name: 'Descent', weapons: ['Posterity'], armorSlots: ['Chest', 'Arms', 'Class Item'] },
      {
        name: 'Taniks',
        weapons: ['Eyes of Tomorrow', 'Bequest', 'Commemoration'],
        anyLegendaryWeapon: true,
        armorSlots: ['Helmet', 'Chest', 'Legs'],
        obtain: { 'Eyes of Tomorrow': 'Rare drop from Taniks, the Abomination.' },
      },
    ],
  },
  'garden of salvation': {
    source: 'Nov 21 2026 raid loot table.',
    url: RAID,
    note: 'Divinity is the Divine Fragmentation exotic quest (tether puzzle chest), not a random Sanctified Mind drop.',
    exclude: [{ name: 'Divinity', reason: 'Divine Fragmentation exotic quest, not a random encounter drop.' }],
    encounters: [
      { name: 'Evade the Consecrated Mind', weapons: ["Zealot's Reward", 'Accrued Redemption'], armorSlots: ['Legs'] },
      { name: 'Summon the Consecrated Mind', weapons: ['Prophet of Doom', 'Reckless Oracle'], armorSlots: ['Arms'] },
      { name: 'Consecrated Mind', weapons: ['Ancient Gospel', 'Sacred Provenance'], armorSlots: ['Chest'] },
      { name: 'Sanctified Mind', weapons: ['Omniscient Eye'], armorSlots: ['Helmet', 'Class Item'] },
    ],
  },
  'last wish': {
    source: 'Nov 21 2026 raid loot table. Legendary gear is a shared pool, not one weapon per encounter.',
    url: RAID,
    note: 'One Thousand Voices comes from the Ethereal Key chests after Riven and the Queenswalk.',
    encounters: [
      {
        name: 'Kalli, Shuro Chi, Morgeth, and the Vault',
        anyLegendaryWeapon: true,
        anyArmor: true,
      },
      {
        name: 'Ethereal chests',
        weapons: ['One Thousand Voices'],
        anyLegendaryWeapon: true,
        anyArmor: true,
        obtain: {
          'One Thousand Voices': 'Drops from the Ethereal Key chests after Riven and the Queenswalk, not from Riven\'s health bar.',
        },
      },
    ],
  },
  'desert perpetual': {
    source: 'Nov 21 2026 raid loot table.',
    url: RAID,
    note: 'Wayward Psyche and the Epic weapons are Epic-difficulty drops. Collective Psyche is the standard set.',
    encounters: [
      { name: 'Agraios', weapons: ['Antedate', 'Lance Ephemeral', 'Intercalary'], armorSlots: ['Legs'], sets: ['Collective Psyche'] },
      { name: 'Iatros', weapons: ['Finite Maybe', 'The When and Where'], armorSlots: ['Chest', 'Helmet'], sets: ['Collective Psyche'] },
      { name: 'Epoptes', weapons: ['Opaque Hourglass'], armorSlots: ['Class Item', 'Legs', 'Arms'], sets: ['Collective Psyche'] },
      {
        name: 'Koregos',
        weapons: ['Whirling Ovation'],
        anyLegendaryWeapon: true,
        anyArmor: true,
        sets: ['Collective Psyche'],
        obtain: { 'Whirling Ovation': 'Rare drop from Koregos, the Worldline.' },
      },
      {
        name: 'Epic difficulty',
        weapons: ['Cusp Sempiternal', 'Starscape Null', 'The Ever-Present'],
        anyArmor: true,
        sets: ['Wayward Psyche'],
      },
    ],
  },
  prophecy: {
    source: "Nov 27 2026 dungeon loot table, with the same encounter slots as Kyber's Corner (2026-10-13).",
    url: DUNGEON,
    note: 'CODA (Flowing, Crushing, Channeling) is the armor set on the Nov 27 2026 table. Moonfang-X7 is the older releases.v490 set and is omitted. A Swift Verdict, The Long Walk, The Last Breath, and the older Nine weapons are not on that table.',
    exclude: [
      { name: 'Moonfang-X7 Helm', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Gauntlets', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Chassis', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Greaves', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Mark', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Mask', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Grips', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Rig', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Strides', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Cloak', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Crown', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Gloves', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Robe', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Boots', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'Moonfang-X7 Bond', reason: 'Older Moonfang-X7 set. The Nov 27 2026 table lists CODA armor.' },
      { name: 'The Last Breath', reason: "Kyber's Corner (2026-10-13) lists it as removed from Prophecy drops." },
      { name: 'A Swift Verdict', reason: "Kyber's Corner (2026-10-13) lists it as removed from Prophecy drops." },
      { name: 'The Long Walk', reason: "Kyber's Corner (2026-10-13) lists it as removed from Prophecy drops." },
      { name: 'Death Adder', reason: 'Not on the Nov 27 2026 Prophecy table.' },
      { name: 'IKELOS_HC_v1.0.2', reason: 'Not on the Nov 27 2026 Prophecy table.' },
      { name: 'IKELOS_SG_v1.0.2', reason: 'Not on the Nov 27 2026 Prophecy table.' },
      { name: "Widow's Bite", reason: 'Not on the Nov 27 2026 Prophecy table.' },
      { name: 'Hoosegow', reason: 'Not on the Nov 27 2026 Prophecy table.' },
      { name: 'Negative Space', reason: 'Not on the Nov 27 2026 Prophecy table.' },
    ],
    encounters: [
      { name: 'Phalanx Echo', weapons: ['Relentless', 'Prosecutor'], armorSlots: ['Legs', 'Class Item'] },
      { name: 'The Cube', weapons: ['A Sudden Death', 'Adjudicator'], armorSlots: ['Arms'] },
      { name: 'Kell Echo', armorSlots: ['Helmet', 'Arms', 'Chest', 'Legs', 'Class Item'] },
      { name: 'Final chest', weapons: ['Judgment', 'Darkest Before'], armorSlots: ['Helmet', 'Chest', 'Class Item'] },
    ],
  },
  'ghosts of the deep': {
    source: 'Nov 27 2026 dungeon loot table. The first two encounters match the older Kyber table.',
    url: DUNGEON,
    note: 'Two secret chests drop gear you have already earned. They are not a separate loot pool.',
    encounters: [
      {
        name: 'Hive Ritual',
        weapons: ['No Survivors', 'New Pacific Epitaph', 'Cold Comfort'],
        armorSlots: ['Arms', 'Legs', 'Helmet'],
      },
      {
        name: 'Ecthar',
        weapons: ['No Survivors', 'Greasy Luck', 'Cold Comfort'],
        armorSlots: ['Arms', 'Chest', 'Class Item'],
      },
      {
        name: 'Šimmumah ur-Nokru',
        weapons: ['The Navigator'],
        anyLegendaryWeapon: true,
        anyArmor: true,
        obtain: {
          'The Navigator': 'Rare drop from Šimmumah ur-Nokru. Master, collectibles, and solo clears raise the chance.',
        },
      },
    ],
  },
  'shattered throne': {
    source: 'Nov 27 2026 dungeon loot table. It does not split this pool by encounter.',
    url: DUNGEON,
    note: 'Wish-Ender is an exotic quest, not a dungeon drop. The four weapons are the releases.v970 reprises.',
    extra: shatteredWeapons,
    encounters: [
      {
        name: 'Every encounter',
        weapons: ['Fractethyst', 'Vulpecula', 'Chrysura Melo', 'Canis Major'],
        anyArmor: true,
      },
    ],
  },
  'pit of heresy': {
    source: 'Nov 27 2026 dungeon loot table. It does not split this pool by encounter.',
    url: DUNGEON,
    note: 'Premonition is not on that table. Xenophage remains The Journey quest.',
    extra: pitWeapons,
    exclude: [{ name: 'Premonition', reason: 'Not on the Nov 27 2026 Pit of Heresy table. The current weapons are Adamantite, Refusal of the Call, Psychopomp, and Eyes Unveiled.' }],
    encounters: [
      {
        name: 'Every encounter',
        weapons: ['Adamantite', 'Refusal of the Call', 'Psychopomp', 'Eyes Unveiled'],
        anyArmor: true,
      },
    ],
  },
  "warlord's ruin": {
    source: "Nov 27 2026 dungeon loot table. Kyber's Corner lists the same weapons.",
    url: DUNGEON,
    note: '',
    encounters: [
      {
        name: 'Rathil',
        weapons: ['Vengeful Whisper', 'Dragoncult Sickle', 'Indebted Kindness'],
        armorSlots: ['Helmet', 'Arms', 'Legs'],
      },
      {
        name: 'Locus of Wailing Grief',
        weapons: ['Vengeful Whisper', "Naeem's Lance", 'Indebted Kindness'],
        armorSlots: ['Arms', 'Chest', 'Class Item'],
      },
      {
        name: "Hefnd's Vengeance",
        weapons: ['Buried Bloodline', "Naeem's Lance", 'Indebted Kindness', 'Dragoncult Sickle'],
        armorSlots: ['Helmet', 'Arms', 'Chest', 'Legs'],
        obtain: { 'Buried Bloodline': 'Rare drop from Hefnd\'s Vengeance.' },
      },
    ],
  },
  "vesper's host": {
    source: 'Nov 27 2026 dungeon loot table, matching the independent Vesper weapon split.',
    url: DUNGEON,
    note: 'Ice Breaker is a rare final-boss drop. VS Chill Inhibitor is not listed on the Corrupted Puppeteer in that table.',
    encounters: [
      {
        name: 'Vesper Station',
        weapons: ['VS Chill Inhibitor', 'VS Gravitic Arrest', 'VS Velocity Baton'],
        armorSlots: ['Chest', 'Arms', 'Legs'],
      },
      {
        name: 'Raneiks Unified',
        weapons: ['VS Chill Inhibitor', 'VS Gravitic Arrest', 'VS Pyroelectric Propellant'],
        armorSlots: ['Helmet', 'Arms', 'Legs'],
      },
      {
        name: 'Corrupted Puppeteer',
        weapons: ['Ice Breaker', 'VS Gravitic Arrest', 'VS Pyroelectric Propellant', 'VS Velocity Baton'],
        armorSlots: ['Chest', 'Class Item', 'Legs'],
        obtain: { 'Ice Breaker': 'Rare drop from the Corrupted Puppeteer.' },
      },
    ],
  },
  'spire of the watcher': {
    source: 'Nov 27 2026 dungeon loot table, limited to weapons still on the current collection badge.',
    url: DUNGEON,
    note: '7th Seraph Carbine and Officer Revolver are named on that page but are not in the current Spire collection badge, so they are not shown.',
    encounters: [
      {
        name: 'Ascend the Spire',
        weapons: ['Terminus Horizon', 'Long Arm'],
        armorSlots: ['Arms', 'Legs', 'Helmet'],
      },
      { name: 'Akelous', weapons: ['Terminus Horizon'], armorSlots: ['Arms', 'Chest', 'Class Item'] },
      {
        name: 'Persys',
        weapons: ['Hierarchy of Needs', 'Liminal Vigil', 'Wilderflight'],
        anyLegendaryWeapon: true,
        anyArmor: true,
        obtain: { 'Hierarchy of Needs': 'Rare drop from Persys, Prime Servitor.' },
      },
    ],
  },
  'sundered doctrine': {
    source: "Nov 27 2026 dungeon loot table, plus Kyber's Corner (2026-07-14) for the class item.",
    url: DUNGEON,
    note: 'The class item is not a normal encounter drop.',
    encounters: [
      { name: 'Solve the Riddle', weapons: ['Unworthy', 'Unloved', 'Unsworn'], armorSlots: ['Legs', 'Arms', 'Helmet'] },
      { name: 'Zoetic Lockset', weapons: ['Unworthy', 'Unvoiced', 'Unsworn'], armorSlots: ['Legs', 'Arms', 'Helmet'] },
      {
        name: 'Kerrev, the Erased',
        weapons: ["Finality's Auger", 'Unvoiced', 'Unsworn', 'Unworthy'],
        armorSlots: ['Legs', 'Arms', 'Helmet', 'Chest'],
        obtain: { "Finality's Auger": 'Rare drop from Kerrev. Sundered Doctrine triumphs raise the chance.' },
      },
      {
        name: 'Master Kerrev or focusing',
        armorSlots: ['Class Item'],
        obtain: {},
        detail: {
          "Attendant's Mark": 'Class item: Master Kerrev, the Drowned Labyrinth quest, or focusing after it is collected.',
          "Husk's Cloak": 'Class item: Master Kerrev, the Drowned Labyrinth quest, or focusing after it is collected.',
          "Weaver's Bond": 'Class item: Master Kerrev, the Drowned Labyrinth quest, or focusing after it is collected.',
        },
      },
    ],
  },
  'grasp of avarice': {
    source: 'Nov 27 2026 dungeon loot table.',
    url: DUNGEON,
    note: 'Gjallarhorn is the And Out Fly the Wolves quest, not a boss drop.',
    encounters: [
      { name: 'Phry\'zhia', weapons: ['Matador 64', 'Hero of Ages'], armorSlots: ['Legs', 'Class Item'] },
      { name: 'Fallen Shield', weapons: ['Matador 64', 'Hero of Ages'], armorSlots: ['Chest', 'Arms'] },
      {
        name: 'Captain Avarokk',
        weapons: ['Matador 64', 'Hero of Ages', 'Eyasluna', '1000 Yard Stare'],
        armorSlots: ['Helmet', 'Arms', 'Legs', 'Class Item'],
      },
    ],
  },
  duality: {
    source: 'Nov 27 2026 dungeon weapon list. Armor slots are from Kyber\'s Corner (2024-01-15); the set is still Deep Explorer.',
    url: DUNGEON,
    note: '',
    extra: [
      item(2263839058, 'The Epicurean', 'Fusion Rifle', 'Energy', '/common/destiny2_content/icons/309be60672ad05a6feaf055fd6e9e6ab.jpg'),
      item(2194955522, 'Fixed Odds', 'Machine Gun', 'Power', '/common/destiny2_content/icons/2f976faa5043ea86212e079c84ff6683.jpg'),
    ],
    encounters: [
      {
        name: 'Nightmare of Gahlran',
        weapons: ['Lingering Dread', 'The Epicurean'],
        armorSlots: ['Helmet', 'Arms', 'Legs'],
      },
      {
        name: 'Unlock the Vault',
        weapons: ['Stormchaser', 'Unforgiven'],
        armorSlots: ['Arms', 'Chest', 'Class Item'],
      },
      {
        name: 'Nightmare of Caiatl',
        weapons: ['Heartshadow', 'New Purpose', 'Fixed Odds'],
        anyLegendaryWeapon: true,
        anyArmor: true,
        obtain: { Heartshadow: 'Rare drop from Nightmare of Caiatl. It does not drop on repeat farms outside the weekly featured dungeon.' },
      },
    ],
  },
  equilibrium: {
    source: 'Nov 27 2026 dungeon loot table.',
    url: DUNGEON,
    note: '',
    encounters: [
      {
        name: 'Harvester',
        weapons: ['Zealous Ideal', 'Voltaic Shade'],
        armorSlots: ['Legs', 'Arms', 'Chest'],
      },
      {
        name: 'Harrow',
        weapons: ['Bitter End', 'Voltaic Shade', 'Conspiracy Honed'],
        armorSlots: ['Class Item', 'Arms', 'Helmet'],
      },
      {
        name: 'Dredgen Sere',
        weapons: ['Heirloom', 'High Tyrant', 'Sullen Claw'],
        anyLegendaryWeapon: true,
        armorSlots: ['Class Item', 'Legs'],
        obtain: { Heirloom: 'Rare drop from Dredgen Sere.' },
      },
    ],
  },
}

/** Activities whose manifest gear is not shown, with the reason. */
export const UNVERIFIED_LOOT: Record<string, string> = {
  'crown of sorrow':
    'Crown of Sorrow is not in the Nov 2026 raid loot tables. Leviathan gear is not shown as currently farmable.',
  pantheon:
    'The Nov 2026 sources list former Pantheon weapons at the Monument of Triumph, not as encounter drops. They are not shown.',
  'pinnacle ops':
    'No current encounter table was found for Pinnacle Ops weapons, so they are not shown.',
  'fireteam ops':
    'No current encounter table was found for Fireteam Ops weapons, so they are not shown.',
}

export const lootSpecErrors: string[] = []

export interface PoolItem extends ExtraLootItem {}

export interface PlacedLoot extends PoolItem {
  encounter: string
  obtain?: string
  detail?: string
}

export interface CuratedActivity {
  items: PlacedLoot[]
  notes: string[]
  source: string
  url: string
}

export interface LootRemoval {
  activity: string
  name: string
  hash?: number
  reason: string
}

const CLASS_ORDER = ['Titan', 'Hunter', 'Warlock']
const SLOT_ORDER = ['Kinetic', 'Energy', 'Power', 'Helmet', 'Arms', 'Chest', 'Legs', 'Class Item']

function norm(value: string): string {
  return value.trim().toLowerCase()
}

function reservedWeaponNames(spec: ActivityEncounterSpec, encounter: EncounterSpec): Set<string> {
  const mine = new Set(encounter.sets ?? [])
  const names = new Set<string>()
  if (!mine.size) return names
  for (const other of spec.encounters) {
    if (!other.sets || other.sets.some((set) => mine.has(set))) continue
    for (const name of other.weapons ?? []) names.add(norm(name))
  }
  return names
}

function findNamed(pool: PoolItem[], name: string): PoolItem | undefined {
  const key = norm(name)
  return pool.find((item) => norm(item.name) === key)
}

export function curateActivity(activityKey: string, pool: PoolItem[]): CuratedActivity | null {
  const spec = ENCOUNTER_LOOT[activityKey]
  if (!spec) return null
  const excluded = new Set((spec.exclude ?? []).map((entry) => norm(entry.name)))
  const available = [...pool.filter((item) => !excluded.has(norm(item.name))), ...(spec.extra ?? [])]
  const items: PlacedLoot[] = []

  for (const encounter of spec.encounters) {
    const wanted = new Set<number>()
    const add = (item: PoolItem | undefined, name: string) => {
      if (!item) {
        lootSpecErrors.push(`${activityKey}: ${encounter.name} is missing ${name}`)
        return
      }
      if (wanted.has(item.hash)) return
      wanted.add(item.hash)
      const obtain = encounter.obtain?.[item.name]
      const detail = encounter.detail?.[item.name]
      items.push({
        ...item,
        encounter: encounter.name,
        ...(obtain ? { obtain } : {}),
        ...(detail ? { detail } : {}),
      })
    }
    for (const name of encounter.weapons ?? []) add(findNamed(available, name), name)
    if (encounter.anyLegendaryWeapon) {
      const reserved = reservedWeaponNames(spec, encounter)
      for (const item of available) {
        if (item.kind !== 'weapon' || item.tier === 'Exotic') continue
        if (reserved.has(norm(item.name))) continue
        add(item, item.name)
      }
    }
    const armor = available.filter((entry) => {
      if (entry.kind !== 'armor') return false
      if (encounter.sets && entry.setName && !encounter.sets.includes(entry.setName)) return false
      if (encounter.sets && !entry.setName) return false
      return true
    })
    if (encounter.anyArmor) {
      for (const item of armor) add(item, item.name)
    }
    for (const slot of encounter.armorSlots ?? []) {
      const pieces = armor.filter((entry) => entry.slot === slot)
      if (!pieces.length) lootSpecErrors.push(`${activityKey}: ${encounter.name} has no ${slot} armor`)
      for (const piece of pieces) add(piece, piece.name)
    }
  }

  items.sort((a, b) => {
    const encounter = spec.encounters.findIndex((entry) => entry.name === a.encounter) - spec.encounters.findIndex((entry) => entry.name === b.encounter)
    if (encounter) return encounter
    if (a.kind !== b.kind) return a.kind === 'weapon' ? -1 : 1
    if (a.tier !== b.tier) return a.tier === 'Exotic' ? -1 : 1
    const cls = (CLASS_ORDER.indexOf(a.className ?? '') + 1 || 9) - (CLASS_ORDER.indexOf(b.className ?? '') + 1 || 9)
    if (cls) return cls
    const slot = (SLOT_ORDER.indexOf(a.slot) + 1 || 9) - (SLOT_ORDER.indexOf(b.slot) + 1 || 9)
    if (slot) return slot
    return a.name.localeCompare(b.name)
  })

  const notes = [spec.source, spec.note].filter(Boolean)
  return { items, notes, source: spec.source, url: spec.url }
}

export function lootRemovals(activityName: string, pool: PoolItem[]): LootRemoval[] {
  const spec = ENCOUNTER_LOOT[activityName]
  if (!spec?.exclude?.length) return []
  return spec.exclude.map((entry) => {
    const match = pool.find((item) => norm(item.name) === norm(entry.name))
    return { activity: activityName, name: entry.name, hash: match?.hash, reason: entry.reason }
  })
}
