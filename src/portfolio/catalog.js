// Every 3D asset made for 9ja Rescue, for the public portfolio page
// (portfolio.html, owner 6 Dec). Triangles, bones, texture sizes and file
// sizes are measured by tools/portfolio-thumbs.mjs into public/portfolio/meta.json.

export const GROUPS = [
  { id: 'heroes', name: 'Heroes', blurb: 'Playable characters. Rigged on a 24-bone skeleton, with the full motion library.' },
  { id: 'captives', name: 'Captives', blurb: 'Ten kidnapped Nigerians, each with a name, an occupation and their own look.' },
  { id: 'hostiles', name: 'Hostiles', blurb: 'Five northern and five southern kidnappers who patrol, chase and take cover.' },
  { id: 'gear', name: 'Gear', blurb: 'Weapons and kit the hero carries, throws or rides down from the sky.' },
  { id: 'vehicles', name: 'Vehicles', blurb: 'Drivable truck and motorbike, the drop plane and the extraction convoy.' },
  { id: 'savanna', name: 'Savanna', blurb: 'The northern map: granite domes, laterite gullies, painted huts and camp props.' },
  { id: 'valley', name: 'River Valley', blurb: 'The southern rainforest: plantation compound, stilt houses, cliffs and caves.' },
];

// Captives and hostiles were modelled with their hands on their hips (arm and
// body are one surface), so moving the arms tears their clothes: they are
// shown in their modelled pose with the rig; only the heroes play motions.
// (n1 was remade with free arms, 22 Dec, so it can play motions.)
const C = (id, group, name, file, role) => ({ id, group, name, file, role, rigged: true, animated: group === 'heroes' || id === 'n1' });
const P = (id, group, name, file, role) => ({ id, group, name, file, role, rigged: false });

export const ASSETS = [
  C('hunter', 'heroes', 'Hunter', 'Hunter_mobile.glb', 'Hero · bush hunter'),
  C('scout', 'heroes', 'Forest Scout', 'Female_Hunter_Forest_Scout_mobile.glb', 'Hero · female hunter'),
  C('fsoldier', 'heroes', 'Female Soldier', 'Female_Soldier_Woodland_mobile.glb', 'Hero · woodland patrol'),
  C('msoldier', 'heroes', 'Male Soldier', 'Male_Soldier_Woodland_mobile.glb', 'Hero · woodland patrol'),
  C('fvigilante', 'heroes', 'Female Vigilante', 'Female_Vigilante_Street_mobile.glb', 'Hero · street guard'),
  C('mvigilante', 'heroes', 'Male Vigilante', 'Male_Vigilante_Patrol_mobile.glb', 'Hero · community patrol'),

  C('emeka', 'captives', 'Emeka', 'hostages/Hostage_01_BusDriver.glb', 'Bus driver'),
  C('bisi', 'captives', 'Mama Bisi', 'hostages/Hostage_02_CassavaTrader.glb', 'Cassava trader'),
  C('okafor', 'captives', 'Dr Okafor', 'hostages/Hostage_03_Lecturer.glb', 'Lecturer'),
  C('amaka', 'captives', 'Dr Amaka', 'hostages/Hostage_04_Doctor.glb', 'Doctor'),
  C('adeyemi', 'captives', 'Mr Adeyemi', 'hostages/Hostage_05_CivilServiceDirector.glb', 'Civil service director'),
  C('chioma', 'captives', 'Chioma', 'hostages/Hostage_06_NYSC_Female.glb', 'NYSC corps member'),
  C('tunde', 'captives', 'Tunde', 'hostages/Hostage_07_NYSC_Male.glb', 'NYSC corps member'),
  C('aisha', 'captives', 'Aisha', 'hostages/Hostage_08_Student.glb', 'Student'),
  C('zainab', 'captives', 'Hajiya Zainab', 'hostages/Hostage_09_KanoGoldSeller.glb', 'Kano gold seller'),
  C('obi', 'captives', 'Chief Obi', 'hostages/Hostage_10_Businessman.glb', 'Businessman'),

  C('n1', 'hostiles', 'Olive Jacket', 'hostiles/Hostile_North_01_OliveJacket.glb', 'Hostile · North'),
  C('n2', 'hostiles', 'Dark Robe', 'hostiles/Hostile_North_02_DarkRobe.glb', 'Hostile · North'),
  C('n3', 'hostiles', 'Black Scarf', 'hostiles/Hostile_North_03_BlackScarf.glb', 'Hostile · North'),
  C('n4', 'hostiles', 'Sand Robe', 'hostiles/Hostile_North_04_SandRobe.glb', 'Hostile · North'),
  C('n5', 'hostiles', 'Brown Shirt', 'hostiles/Hostile_North_05_BrownShirt.glb', 'Hostile · North'),
  C('s1', 'hostiles', 'Red Polo', 'hostiles/Hostile_South_01_RedPolo.glb', 'Hostile · South'),
  C('s2', 'hostiles', 'Denim Vest', 'hostiles/Hostile_South_02_DenimVest.glb', 'Hostile · South'),
  C('s3', 'hostiles', 'Blue Headwrap', 'hostiles/Hostile_South_03_BlueHeadwrap.glb', 'Hostile · South'),
  C('s4', 'hostiles', 'Balaclava', 'hostiles/Hostile_South_04_Balaclava.glb', 'Hostile · South'),
  C('s5', 'hostiles', 'Navy Polo', 'hostiles/Hostile_South_05_NavyPolo.glb', 'Hostile · South'),

  P('rifle', 'gear', 'Rifle', 'items/Rifle.glb', 'Carbine with red-dot sight'),
  P('cutlass', 'gear', 'Cutlass', 'items/Cutlass.glb', 'West African machete'),
  P('grenade', 'gear', 'Grenade', 'items/Grenade.glb', 'Thrown in an arc'),
  P('kit', 'gear', 'First-aid Kit', 'items/First_Aid_Kit.glb', '+10 health pickup'),
  P('parachute', 'gear', 'Parachute', 'items/Parachute.glb', 'Air-drop entry'),
  P('glider', 'gear', 'Hang Glider', 'items/Hang_Glider.glb', 'Air-drop entry'),

  P('truck', 'vehicles', 'Pickup Truck', 'vehicles/Pickup_Truck.glb', 'Drivable'),
  P('bike', 'vehicles', 'Motorbike', 'vehicles/Motorbike.glb', 'Drivable'),
  P('plane', 'vehicles', 'Cargo Plane', 'vehicles/Cargo_Plane.glb', 'Air-drop plane, open ramp'),
  P('suv', 'vehicles', 'DSS SUV', 'env/Vehicle_SUV_Dark.glb', 'Extraction convoy'),
  P('van', 'vehicles', 'DSS Van', 'env/Vehicle_Van_Grey.glb', 'Captives board here'),

  P('inselberg', 'savanna', 'Granite Inselberg', 'sav/Granite_Inselberg.glb', 'Skyline dome'),
  P('tor', 'savanna', 'Granite Boulder Pile', 'sav/Granite_Rock_Shelter.glb', 'Outcrop'),
  P('boulders', 'savanna', 'Mossy River Boulders', 'sav/River_Boulders_Mossy.glb', 'River banks'),
  P('ledge', 'savanna', 'Waterfall Rock Ledge', 'sav/Waterfall_Rock_Ledge.glb', 'Waterfall cliff'),
  P('gully', 'savanna', 'Laterite Gully Bank', 'sav/Gully_Laterite_Bank.glb', 'Red earth gully'),
  P('mudhut', 'savanna', 'Painted Mud Hut', 'sav/Hut_Mud_Painted.glb', 'Enterable'),
  P('hut', 'savanna', 'Thatched Round Hut', 'env/Hut_Thatched_Round.glb', 'Village'),
  P('house', 'savanna', 'Mud-brick House', 'env/House_MudBrick_TinRoof.glb', 'Village, tin roof'),
  P('boulder', 'savanna', 'Granite Boulder', 'env/Boulder_Granite.glb', 'Climbable rock'),
  P('crate', 'savanna', 'Supply Crate', 'env/Crate_Wooden.glb', 'Camp prop'),
  P('drum', 'savanna', 'Blue Drum', 'env/Drum_Blue.glb', 'Camp prop'),
  P('table', 'savanna', 'Wooden Table', 'env/Table_Wooden.glb', 'Camp prop'),

  P('plantation', 'valley', 'Plantation House', 'valley/Plantation_House.glb', 'Captive compound'),
  P('depot', 'valley', 'Depot Warehouse', 'valley/Depot_Warehouse.glb', 'Captive compound'),
  P('mill', 'valley', 'Palm-oil Mill', 'valley/Palm_Oil_Mill.glb', 'Rusty machine'),
  P('barn', 'valley', 'Long Mud Barn', 'valley/Barn_Long_TinRoof.glb', 'Highland village'),
  P('stilt1', 'valley', 'Thatched Stilt House', 'valley/Stilt_House_Thatch.glb', 'Wetland'),
  P('stilt2', 'valley', 'Tin-roof Stilt House', 'valley/Stilt_House_Tin.glb', 'Wetland'),
  P('canoe', 'valley', 'Dugout Canoe', 'valley/Dugout_Canoe.glb', 'Jetty'),
  P('cart', 'valley', 'Wooden Hand Cart', 'valley/Wooden_Cart.glb', 'Village'),
  P('tree', 'valley', 'Buttress-root Tree', 'valley/Rainforest_Tree_Buttress.glb', 'Rainforest'),
  P('cave', 'valley', 'Sandstone Cave Vault', 'valley/Cave_Chamber_Skylight.glb', 'Gorge cave'),
  P('overhang', 'valley', 'Mossy Cliff Overhang', 'valley/Cliff_Overhang_Mossy.glb', 'Waterfall grotto'),
  P('cliff', 'valley', 'Sandstone Cliff', 'valley/Cliff_Sandstone_Section.glb', 'Gorge walls'),
  P('arch', 'valley', 'Granite Boulder U', 'valley/Rock_Arch_Tunnel.glb', 'Rock shelter'),
  P('wall', 'valley', 'Dry-stone Wall', 'valley/Stone_Wall_Dry.glb', 'Terraces'),
  P('stone', 'valley', 'Flat River Stone', 'valley/River_Stone_Flat.glb', 'Stepping stones'),
];

// The motion library: every clip, retargeted at run time onto any rigged
// character (rotations only, hip height scaled). `own` clips ship in each
// character's file; the rest come from the shared animation files.
export const MOTIONS = [
  { key: 'idle', name: 'Idle', file: 'Shared_Anims.glb', clip: 'Idle', tag: 'Base' },
  { key: 'walk', name: 'Walk', own: 'Walk', tag: 'Base' },
  { key: 'run', name: 'Run', own: 'Run', tag: 'Base' },
  { key: 'jump', name: 'Jump', file: 'Move_Anims.glb', clip: 'Regular_Jump', tag: 'Move' },
  { key: 'crouchWalk', name: 'Crouch Walk', file: 'Combat_Anims.glb', clip: 'Cautious_Crouch_Walk_Forward', tag: 'Stealth' },
  { key: 'crouchIdle', name: 'Crouch Look-around', file: 'Combat_Anims.glb', clip: 'CrouchLookAroundBow', tag: 'Stealth' },
  { key: 'climb', name: 'Wall Climb', file: 'Combat_Anims.glb', clip: 'climbing_up_wall', tag: 'Move', motion: 'loopUp' },
  { key: 'swim', name: 'Swim', file: 'Combat_Anims.glb', clip: 'Swim_Forward', tag: 'Move' },
  { key: 'tread', name: 'Tread Water', file: 'Combat_Anims.glb', clip: 'Swim_Idle', tag: 'Move' },
  { key: 'shoot', name: 'Aim & Fire', file: 'Shared_Anims.glb', clip: 'Walk_Forward_While_Shooting_inplace', tag: 'Combat' },
  { key: 'punch', name: 'Right Jab', file: 'Combat_Anims.glb', clip: 'Right_Jab_from_Guard', tag: 'Combat' },
  { key: 'kick', name: 'Spartan Kick', file: 'Melee_Anims.glb', clip: 'Spartan_Kick', tag: 'Combat' },
  { key: 'slash', name: 'Cutlass Slash', file: 'Melee_Anims.glb', clip: 'Right_Hand_Sword_Slash', tag: 'Combat' },
  { key: 'throw', name: 'Grenade Throw', file: 'Throw_Anim.glb', clip: 'Over_Shoulder_Throw', tag: 'Combat' },
  { key: 'knock', name: 'Knock Down', file: 'Combat_Anims.glb', clip: 'Knock_Down', tag: 'Reaction', motion: 'keep' },
  { key: 'fall', name: 'Fall Forward', file: 'Combat_Anims.glb', clip: 'Shot_and_Fall_Forward', tag: 'Reaction', motion: 'keep' },
  { key: 'rope', name: 'Parachute Hang', file: 'Air_Anims.glb', clip: 'Rope_Hang_Idle', tag: 'Air' },
  { key: 'bar', name: 'Glider Hang', file: 'Air_Anims.glb', clip: 'Bar_Hang_Idle', tag: 'Air' },
  { key: 'ride', name: 'Ride (seated)', file: 'Move_Anims.glb', clip: 'Chair_Sit_Idle_M', tag: 'Vehicle' },
  { key: 'sit', name: 'Sit Cross-legged', file: 'Shared_Anims.glb', clip: 'Sit_Cross_Legged_on_Floor', tag: 'Captive' },
];

export const byId = Object.fromEntries(ASSETS.map((a) => [a.id, a]));
