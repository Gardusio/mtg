// POST a decklist to the running web app's /api/resolve-deck route and print the result summary.
// Requires `pnpm --filter @mtg/web dev` to be running. Run: node scripts/test-resolve.mjs

const deck = `1 Abrupt Decay
1 Aftermath Analyst
1 Argoth, Sanctum of Nature
1 Assassin's Trophy
1 Augur of Autumn
1 Avenger of Zendikar
1 Azusa, Lost but Seeking
1 Baloth Prime
1 Barrow-Downs
1 Binding the Old Gods
1 Blasphemous Act
1 Blood Crypt
1 Bloodstained Mire
1 Boseiju, Who Endures
1 Braids, Arisen Nightmare
1 Buried Ruin
1 Cinder Glade
1 Command Tower
1 Craterhoof Behemoth
1 Crop Rotation
1 Crucible of Worlds
1 Cultivator Colossus
1 Deflecting Swat
1 Doubling Season
1 Dryad of the Ilysian Grove
1 Eusocial Engineering
1 Evolving Wilds
1 Exploration
1 Exploration Broodship
1 Fabled Passage
1 Farseek
1 Field of the Dead
1 Finale of Devastation
1 Force of Vigor
3 Forest
2 Forest
1 Gaea's Cradle
1 Green Sun's Zenith
1 Hammer of Purphoros
1 Harrow
1 Heroic Intervention
1 Icetill Explorer
1 Infernal Grasp
1 Karplusan Forest
1 Korvold, Fae-Cursed King
1 Llanowar Wastes
1 Lord Windgrace
1 Lotus Cobra
1 Moraug, Fury of Akoum
3 Mountain
1 Nahiri's Lithoforming
1 Omnath, Locus of Rage
1 Oracle of Mul Daya
1 Overgrown Tomb
1 Pernicious Deed
1 Prismatic Vista
1 Putrefy
1 Rampaging Baloths
1 Ramunap Excavator
1 Roiling Regrowth
1 Satyr Wayfinder
1 Scute Swarm
1 Second Harvest
1 Sephiroth, Fabled SOLDIER
1 Sephiroth's Intervention
1 Shifting Woodland
1 Six
1 Sol Ring
1 Splendid Reclamation
1 Springbloom Druid
1 Stomping Ground
1 Sulfurous Springs
3 Swamp
1 Swamp
1 Sylvan Safekeeper
1 Szarel, Genesis Shepherd
1 Tannuk, Memorial Ensign
1 Tear Asunder
1 Terramorphic Expanse
1 The Gitrog Monster
1 Tireless Provisioner
1 Tireless Tracker
1 Titania, Protector of Argoth
1 Twilight Mire
1 Verdant Catacombs
1 Vernal Fen
1 Viridescent Bog
1 Windgrace's Judgment
1 Wooded Foothills
1 World Shaper
1 Worldsoul's Rage
1 Yavimaya, Cradle of Growth
1 Ziatora's Proving Ground
1 Zuran Orb

1 Hearthhull, the Worldseed`;

try {
  const res = await fetch("http://localhost:3000/api/resolve-deck", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: deck }),
  });
  const r = await res.json();
  console.log("HTTP", res.status);
  console.log("ok:", r.ok);
  console.log(`resolved ${r.resolvedCount}/${r.totalCards} body cards`);
  console.log("commanders:", r.deck?.commanders ?? "(none)");
  console.log("commanderUnresolved:", r.commanderUnresolved);
  console.log("unresolved body lines:", r.unresolved);
  if (r.blockers?.length) console.log("blockers:", r.blockers);
} catch (e) {
  console.error("Request failed — is `pnpm --filter @mtg/web dev` running on :3000?");
  console.error(e.cause ?? e);
}
