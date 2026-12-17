test("Hide Pets setting persists and filters local pet followers by Off/Others/All", () => {
 const settings = read("src/shared/config/Settings.ts");
 const data = read("src/shared/data/PlayerData.ts");
 const migration = read("src/shared/data/Migrations.ts");
 const events = read("src/shared/network/Events.ts");
 const service = read("src/server/services/PlayerDataService.ts");
 const panel = read("src/client/ui/screens/SettingsPanel.ts");
 const followers = read("src/client/controllers/pets/PetFollowerController.ts");
 assert.match(settings, /export type HidePets = "Off" \| "Others" \| "All"/);
 assert.match(settings, /HidePets: "Off"/);
 assert.match(data, /DATA_VERSION = 24/);
 assert.match(migration, /\[23\]: \(data\)/);
 assert.match(events, /SetHidePets: \[mode: HidePets\]/);
 assert.match(events, /SetHidePets: \(a\): a is \[HidePets\]/);
 assert.match(service, /\["Settings", "HidePets"\]/);
 assert.match(panel, /name: "HidePetsButton"/);
 assert.match(panel, /Network\.fireServer\("SetHidePets", value\)/);
 assert.match(followers, /mode === "All"/);
 assert.match(followers, /mode === "Others" && state\.Player\.UserId !== Players\.LocalPlayer\.UserId/);
 assert.match(followers, /applyVisibilityPreferences\(\)/);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

function section(source, start, end) {
 const startIndex = source.indexOf(start);
 assert.notEqual(startIndex, -1, `Missing section start: ${start}`);
 const endIndex = source.indexOf(end, startIndex + start.length);
 assert.notEqual(endIndex, -1, `Missing section end: ${end}`);
 return source.slice(startIndex + start.length, endIndex);
}

function keysFromInterface(source, name, endMarker) {
 const body = section(source, `export interface ${name} {`, endMarker);
 return [...body.matchAll(/\b([A-Z][A-Za-z0-9_]*)\s*:/g)].map((match) => match[1]);
}

function assertKeysRegistered(names, source, label) {
 for (const name of names) {
  assert.match(source, new RegExp(`\\b${name}\\s*:`), `${label} is missing ${name}`);
 }
}

test("network contracts keep event interfaces, remote maps and validators aligned", () => {
 const events = read("src/shared/network/Events.ts");
 const serverNames = keysFromInterface(events, "ServerEvents", "\n}\n\nexport interface RedeemResult");
 const functionNames = keysFromInterface(events, "Functions", "\n}\n\nexport const CLIENT_EVENTS");
 const remoteMap = section(events, "export const SERVER_EVENTS:", ";\nexport const FUNCTIONS:");
 const functionMap = section(events, "export const FUNCTIONS:", "type Validator");
 const serverValidators = section(events, "export const SERVER_EVENT_VALIDATORS:", "export const FUNCTION_VALIDATORS:");
 const functionValidators = section(events, "export const FUNCTION_VALIDATORS:", "export const DEFAULT_RATE_LIMIT:");

 assertKeysRegistered(serverNames, remoteMap, "SERVER_EVENTS");
 assertKeysRegistered(serverNames, serverValidators, "SERVER_EVENT_VALIDATORS");
 assertKeysRegistered(functionNames, functionMap, "FUNCTIONS");
 assertKeysRegistered(functionNames, functionValidators, "FUNCTION_VALIDATORS");
 assert.equal(new Set(serverNames).size, serverNames.length);
 assert.equal(new Set(functionNames).size, functionNames.length);
 assert.match(events, /RequestDataSnapshot: FunctionDef<\[\], boolean>/);
});

test("data migrations are contiguous and match the current schema version", () => {
 const playerData = read("src/shared/data/PlayerData.ts");
 const migrations = read("src/shared/data/Migrations.ts");
 const version = Number(playerData.match(/DATA_VERSION\s*=\s*(\d+)/)?.[1]);
 assert.ok(Number.isInteger(version) && version > 0);

 const body = section(migrations, "const migrations: Record<number, (data: PlayerData) => void> = {", "const studioTestMigrations:");
 const versions = [...body.matchAll(/\[(\d+)\]\s*:/g)].map((match) => Number(match[1])).sort((a, b) => a - b);
 assert.deepEqual(versions, Array.from({ length: version - 1 }, (_, index) => index + 1));
});

test("Bootstrap registers dependencies before Init and keeps yielding work in Start or PlayerAdded", () => {
 const bootstrap = read("src/shared/Bootstrap.ts");
 assert.match(bootstrap, /topoSort\(modules\)/);
 assert.match(bootstrap, /DI\.bind\(id, object\)/);
 assert.match(bootstrap, /for \(const entry of ordered\)[\s\S]*?callMethod\(entry\.Object, "Init"\)/);
 assert.match(bootstrap, /this\._scope\.spawn\(\(\) => \{[\s\S]*?callMethod\(entry\.Object, "Start"\)/);
 assert.match(bootstrap, /playerAdded\(player: Player\)/);
});

test("PlayerDataService owns ProfileStore sessions and updates settings by individual paths", () => {
 const service = read("src/server/services/PlayerDataService.ts");
 assert.match(service, /ProfileStore\.New/);
 assert.match(service, /StartSessionAsync/);
 assert.match(service, /migrateData\(profile\.Data\)[\s\S]*?profile\.Reconcile\(\)/);
 assert.match(service, /profiles\.set\(player, profile\)/);
 assert.match(service, /profile\.EndSession\(\)/);
 assert.match(service, /this\.set\(player, \[\"Settings\", \"SoundsEnabled\"\]/);
 assert.match(service, /this\.set\(player, \[\"Settings\", \"SfxVolume\"\]/);
 assert.match(service, /this\.set\(player, \[\"Settings\", \"GraphicsMode\"\]/);
 assert.match(service, /this\.set\(player, \[\"Settings\", \"KeepRarity\"\]/);
});

test("Signal.Wait supports filtered, timeout-aware waits without BindableEvent", () => {
 const signal = read("src/shared/utils/Signal.ts");
 assert.match(signal, /Wait\(/);
 assert.match(signal, /predicate && !predicate\(/);
 assert.match(signal, /shouldWait\(\)/);
 assert.match(signal, /task\.delay\(math\.max\(timeout, 0\)/);
 assert.match(signal, /coroutine\.yield\(\)/);
});

test("internal synchronization uses Signal instead of BindableEvent", () => {
 const dataService = read("src/server/services/PlayerDataService.ts");
 const adminService = read("src/server/services/AdminService.ts");
 const petExistService = read("src/server/services/PetExistService.ts");

 for (const source of [dataService, adminService, petExistService]) {
  assert.doesNotMatch(source, /BindableEvent/);
 }
 assert.match(dataService, /Ready: new Signal/);
 assert.match(dataService, /offlineEditLocks = new Map<number, Signal/);
 assert.match(adminService, /Event: Signal<\[\]>/);
 assert.match(adminService, /pending\.Event\.Wait\(ACTION_TIMEOUT/);
 assert.match(petExistService, /flushFinished\.Wait\(/);
});

test("shared UI frame animations use the frameLoop registry", () => {
 const files = [
  "src/client/ui/utils/Rainbow.ts",
  "src/client/ui/utils/TextShine.ts",
  "src/client/ui/screens/Currencies.ts",
  "src/client/ui/screens/UpgradesPanel.ts",
  "src/client/controllers/OverlayController.ts",
  "src/client/ui/screens/RebirthPanel.ts",
 ];
 for (const file of files) {
  const source = read(file);
  assert.match(source, /onFrame\(/, `${file} should use the shared frame loop`);
  assert.doesNotMatch(source, /RunService\.RenderStepped\.Connect/);
 }
});

test("Connector.every waits one interval before its first callback", () => {
 const connector = read("src/shared/Connector.ts");
 assert.match(connector, /cancelNext = this\.delay\(math\.max\(interval, 1 \/ 240\), step\)/);
});

test("RequestDataSnapshot waits for SessionReady without a polling loop", () => {
 const playerService = read("src/server/services/PlayerService.ts");
 const dataService = read("src/server/services/PlayerDataService.ts");
 const stateService = read("src/server/services/PlayerStateService.ts");

 assert.match(playerService, /DependsOn:\s*\[\s*"PlayerDataService",\s*"PlayerStateService"\s*\]/);
 assert.match(playerService, /SessionReady:\s*new Signal/);
 assert.match(playerService, /if \(!this\.isSessionReady\(player\)\)/);
 assert.match(playerService, /PlayerService\.SessionReady\.fire\(player\)/);
 assert.match(playerService, /\(\) => !this\.isSessionReady\(player\) && player\.IsDescendantOf\(Players\)/);
 assert.match(playerService, /this\.SessionReady\.Wait\(/);
 assert.match(playerService, /SNAPSHOT_WAIT/);
 assert.doesNotMatch(playerService, /BindableEvent|readyEvent/);
 assert.match(read("src/shared/utils/Signal.ts"), /Wait\(/);
 assert.match(read("src/shared/utils/Signal.ts"), /coroutine\.yield\(\)/);
 assert.match(playerService, /PlayerDataService\.send\(player\)/);
 assert.match(playerService, /PlayerStateService\.send\(player\)/);
 assert.doesNotMatch(playerService, /waitUntil|task\.wait\(0\.03\)/);
 assert.match(dataService, /PlayerAdded\(player: Player\)[\s\S]*?this\.createProfile\(player\)/);
 assert.match(stateService, /PlayerAdded\(player: Player\)[\s\S]*?this\.create\(player\)/);
});

test("client snapshot retries use progressive backoff only after failed requests", () => {
 const client = read("src/client/main.client.ts");
 const retryBlock = section(client, "for (let attempt = 1; attempt <= SNAPSHOT_ATTEMPTS; attempt++) {", "\n\twarn(\"[Client] RequestDataSnapshot failed");
 assert.match(retryBlock, /if \(ok && received === true\)[\s\S]*?return;/);
 assert.match(retryBlock, /if \(attempt < SNAPSHOT_ATTEMPTS\) task\.wait\(0\.25 \* attempt\)/);
 assert.doesNotMatch(retryBlock, /task\.wait\(1\)/);
});

test("data replication uses shared patches and controller notifications", () => {
 const shared = read("src/shared/data/DataReplication.ts");
 const server = read("src/server/services/PlayerDataService.ts");
 const client = read("src/client/controllers/PlayerDataController.ts");
 assert.match(shared, /createDataSet/);
 assert.match(shared, /applyDataSet/);
 assert.match(shared, /createDataArrayPatch/);
 assert.match(client, /applyDataArrayPatch/);
 assert.match(client, /onChanged: new Signal/);
 assert.match(server, /this\.onChanged\.fire\(player, action\)/);
});

test("PlayerDataStore is a reactive bridge with path-level version tracking", () => {
 const store = read("src/client/ui/stores/PlayerDataStore.ts");
 const tracker = read("src/client/ui/stores/VersionTracker.ts");
 const controller = read("src/client/controllers/PlayerDataController.ts");
 assert.match(store, /PlayerDataController\.onChanged\.connect/);
 assert.match(store, /pathVersions\.bump/);
 assert.match(store, /rootVersions\.bump/);
 assert.match(store, /function getWhen/);
 assert.match(store, /function pickFrom/);
 assert.match(store, /cleanup\(\(\) =>/);
 assert.match(tracker, /bumpAll/);
 assert.match(controller, /isReady\(\): boolean/);
});

test("PetController remains a facade over independent hatch and follower modules", () => {
 const facade = read("src/client/controllers/PetController.ts");
 const hatch = read("src/client/controllers/pets/PetHatchController.ts");
 const reveal = read("src/client/controllers/pets/PetReveal.ts");
 const followers = read("src/client/controllers/pets/PetFollowerController.ts");
 for (const method of ["openEgg", "hatch", "setEquipped", "setPetLocked", "deletePets", "setMessage", "equipBest", "unequipAll", "startAutoHatch", "stopAutoHatch"]) {
  assert.ok(facade.includes(method + "("), `Missing public method ${method}`);
 }
 assert.match(facade, /DependsOn:\s*\[\s*"PlayerDataController",\s*"PlayerStateController"\s*\]/);
 assert.match(reveal, /export function revealPets/);
 assert.match(hatch, /revealPets/);
 assert.match(followers, /followerPool/);
 assert.doesNotMatch(hatch, /PetController\./);
 assert.doesNotMatch(followers, /PetController\./);
});

test("Keep Rarity filters inventory storage, not the hatch reveal payload", () => {
 const service = read("src/server/services/PetService.ts");
 const addPets = section(service, "function addRolledPets(", "\n}\n\n// ---------------------------------------------------------------------------\n// Visual replication");
 assert.ok(addPets.indexOf("rolled.push(record)") < addPets.indexOf("if (keepRarity !== \"All\""));
 assert.match(addPets, /inventory\.push\(record\)/);
 assert.match(addPets, /kept\.push\(record\)/);
 assert.match(addPets, /for \(const pet of kept\)/);
 assert.match(service, /sendHatchResult\(player, true, resultMessage, eggId, requestToken, added\.Rolled\)/);
 assert.match(service, /added\.Kept\.size\(\)/);
 assert.match(revealFile(), /Deleted/);
});

function revealFile() {
 return read("src/client/controllers/pets/PetReveal.ts");
}

test("PetExist batches updates into the current single global datastore record", () => {
 const service = read("src/server/services/PetExistService.ts");
 assert.match(service, /GetDataStore\("GlobalPetExist_v2"\)/);
 assert.match(service, /const STORE_KEY = "AllPets"/);
 assert.match(service, /const FLUSH_INTERVAL_SECONDS = 60/);
 assert.match(service, /pendingUpdates = new Map/);
 assert.match(service, /STORE\.UpdateAsync\(STORE_KEY/);
 assert.match(service, /function flushPendingUpdates\(\)/);
 assert.doesNotMatch(service, /shardName|SHARD_COUNT|Shard/);
});


test("PetExist loads its global snapshot before serving counts and uses Bootstrap shutdown", () => {
 const service = read("src/server/services/PetExistService.ts");
 assert.match(service, /STORE\.GetAsync\(STORE_KEY\)/);
 assert.match(service, /snapshotLoaded/);
 assert.match(service, /if \(!snapshotLoaded \|\| flushRunning\) return false/);
 assert.match(service, /Bootstrap\.onShutdown\.connect/);
 assert.doesNotMatch(service, /game\.BindToClose/);
});

test("Pet card shine is clipped to the card surface", () => {
 const panel = read("src/client/ui/screens/PetsPanel.ts");
 assert.match(panel, /ClipsDescendants: true/);
});

test("Settings UI uses supported client graphics properties and persists each setting", () => {
 const panel = read("src/client/ui/screens/SettingsPanel.ts");
 const service = read("src/server/services/PlayerDataService.ts");
 const data = read("src/shared/data/PlayerData.ts");
 const settings = read("src/shared/config/Settings.ts");
 assert.match(panel, /GraphicsModeSelector/);
 assert.match(panel, /SetGraphicsMode/);
 assert.match(panel, /SetKeepRarity/);
 assert.match(panel, /SetSoundSettings/);
 assert.match(panel, /Lighting\.GlobalShadows/);
 assert.doesNotMatch(panel, /Terrain\.Decoration/);
 assert.match(settings, /SfxVolume: 0\.8/);
 assert.match(settings, /MusicVolume: 0\.2/);
 assert.match(service, /"Settings", "SfxVolume"/);
 assert.match(service, /"Settings", "GraphicsMode"/);
});

test("Leaderstats are driven by PlayerDataService change signals, not polling", () => {
 const dataService = read("src/server/services/PlayerDataService.ts");
 const leaderstats = read("src/server/services/LeaderstatsService.ts");
 assert.match(dataService, /onChanged:\s*new Signal/);
 assert.match(leaderstats, /PlayerDataService\.onChanged\.connect/);
 assert.match(leaderstats, /formatCompact\(data\[key\]\)/);
 assert.doesNotMatch(leaderstats, /task\.wait\(0\.25\)/);
});


test("PlayerState contains transient runtime state only", () => {
 const state = read("src/shared/data/PlayerState.ts");
 const server = read("src/server/services/PlayerStateService.ts");
 const client = read("src/client/controllers/PlayerStateController.ts");
 const hatch = read("src/client/controllers/pets/PetHatchController.ts");
 const stats = read("src/client/ui/screens/StatsPanel.ts");

 assert.match(state, /AutoOpen: boolean/);
 assert.doesNotMatch(state, /TotalClicks|TotalGems|OpenedEggs|Clicks|Gems/);
 assert.match(server, /createDataSet\(\[key\], value, oldValue\)/);
 assert.match(server, /Network\.onServer\("SetAutoOpen"/);
 assert.match(client, /applyDataSet\(state, action\)/);
 assert.match(hatch, /PlayerStateStore\.get<boolean>\("AutoOpen"\)/);
 assert.match(hatch, /Network\.fireServer\("SetAutoOpen", true\)/);
 assert.match(hatch, /Network\.fireServer\("SetAutoOpen", false\)/);
 assert.match(stats, /\["Totals", "Clicks"\]/);
 assert.match(stats, /\["Totals", "Gems"\]/);
 assert.match(stats, /\["OpenedEggs"\]/);
 assert.doesNotMatch(stats, /PlayerStateStore/);
});

test("leaderboards write integer rank scores and do not send fractional profile values to OrderedDataStore", () => {
 const service = read("src/server/services/LeaderboardsService.ts");
 assert.match(service, /const ORDERED_SCORE_SCALE = 1_000_000_000/);
 assert.match(service, /math\.floor\(math\.log10\(value\) \* ORDERED_SCORE_SCALE/);
 assert.match(service, /SetAsync\(keyFor\(player\), score\)/);
 assert.match(service, /GetOrderedDataStore\("GlobalLeaderboard_TotalClicks_" \+ STORE_SUFFIX \+ "_v3"\)/);
 assert.match(service, /fromOrderedScore\(score: number\)/);
 assert.doesNotMatch(service, /SetAsync\(keyFor\(player\), tonumber\(snapshot/);
 assert.doesNotMatch(service, /MAX_SCORE/);
});

test("upgrade economy and tree layout share definitions and eligibility rules", () => {
 const upgrades = read("src/shared/config/Upgrades.ts");
 const tree = read("src/shared/config/UpgradeTree.ts");
 const service = read("src/server/services/UpgradeService.ts");

 assert.match(upgrades, /export const UPGRADES:/);
 assert.match(upgrades, /export type UpgradeId/);
 assert.match(tree, /upgradeChain\(id: UpgradeId/);
 assert.match(tree, /isUpgradeTierAvailable/);
 assert.match(tree, /export function canAccessUpgradeNode/);
 assert.match(tree, /export function countAffordableUpgradeNodes/);
 assert.match(tree, /upgradeTierCost\(def, node\.Level/);
 assert.match(service, /canAccessUpgradeNode/);
 assert.doesNotMatch(tree, /function canPurchaseNode\(/);
});

test("network validation is server-owned; remote-name obfuscation is not treated as encryption", () => {
 const network = read("src/shared/network/Network.ts");
 const events = read("src/shared/network/Events.ts");
 assert.match(network, /if \(!player\.IsDescendantOf\(Players\)\) return/);
 assert.match(network, /const \[ok, err\] = pcall\(\(\) => callback/);
 assert.match(network, /const \[ok, result\] = pcall\(\(\) => callback/);
 assert.match(events, /SetAutoOpen: \(a\): a is \[boolean\]/);
 assert.match(events, /DeletePets:/);
 assert.match(network, /obfuscates Instance names\. It is not encryption/);
 assert.doesNotMatch(events, /CreateScript|RunScript|ExecuteScript/);
});


test("PetContextMenu outside-click handling uses actual GUI hit targets", () => {
 const panel = read("src/client/ui/screens/PetsPanel.ts");
 const outsideClick = section(panel, "// Any left click outside the context menu dismisses it", "\n\teffect(() => {");
 assert.match(outsideClick, /GetGuiObjectsAtPosition\(input\.Position\.X, input\.Position\.Y\)/);
 assert.match(outsideClick, /target === contextMenu \|\| target\.IsDescendantOf\(contextMenu!\)/);
 assert.doesNotMatch(outsideClick, /menuPosition|menuSize/);
});


test("leaderboard UserId blacklist only applies outside Studio and fills boards after filtering", () => {
 const config = read("src/shared/config/Leaderboards.ts");
 const service = read("src/server/services/LeaderboardsService.ts");
 assert.match(config, /export const LEADERBOARD_USER_ID_BLACKLIST: number\[\] = \[/);
 assert.match(service, /function isBlacklistedUserId\(userId: number\): boolean/);
 assert.match(service, /!RunService\.IsStudio\(\) && LEADERBOARD_USER_ID_BLACKLIST\.includes\(userId\)/);
 assert.match(service, /if \(isBlacklistedUserId\(player\.UserId\)\) return;/);
 assert.match(service, /if \(!userId \|\| isBlacklistedUserId\(userId\)\) continue;/);
 assert.match(service, /pages\.AdvanceToNextPageAsync\(\)/);
 assert.match(service, /entries\.size\(\) >= LEADERBOARD_SIZE \|\| pages\.IsFinished/);
});


test("pet capacities and EquipPets/PetStorage upgrade caps share one configuration", () => {
 const capacity = read("src/shared/config/PetCapacity.ts");
 const pets = read("src/shared/config/Pets.ts");
 const upgrades = read("src/shared/config/Upgrades.ts");

 assert.match(capacity, /export const PET_CAPACITY = \{/);
 assert.match(capacity, /EquipPets:\s*\{[\s\S]*?Base:\s*\d+[\s\S]*?PerLevel:\s*\d+[\s\S]*?MaxLevel:\s*\d+/);
 assert.match(capacity, /PetStorage:\s*\{[\s\S]*?Base:\s*\d+[\s\S]*?PerLevel:\s*\d+[\s\S]*?MaxLevel:\s*\d+/);
 assert.match(capacity, /export function equippedPetLimit\(level: number\)/);
 assert.match(capacity, /export function petInventoryLimit\(level: number, extraSlots = 0\)/);
 assert.match(pets, /export \{[\s\S]*?equippedPetLimit,[\s\S]*?petInventoryLimit,[\s\S]*?from "shared\/config\/PetCapacity"/);
 assert.doesNotMatch(pets, /BASE_EQUIPPED_PETS = 3|EQUIPPED_PETS_PER_UPGRADE = 2|\* 2;|BASE_PET_INVENTORY = 100|PET_STORAGE_PER_UPGRADE = 50/);
 assert.match(upgrades, /import \{ PET_CAPACITY, equippedPetLimit, petInventoryLimit \} from "shared\/config\/PetCapacity"/);
 assert.match(upgrades, /Id: "EquipPets",[\s\S]*?MaxLevel: PET_CAPACITY\.EquipPets\.MaxLevel,[\s\S]*?TierCount: PET_CAPACITY\.EquipPets\.MaxLevel/);
 assert.match(upgrades, /Id: "PetStorage",[\s\S]*?MaxLevel: PET_CAPACITY\.PetStorage\.MaxLevel,[\s\S]*?TierCount: PET_CAPACITY\.PetStorage\.MaxLevel/);
});


test("leaderboard rendering clears stale SurfaceGuis before mounting a single board UI", () => {
 const controller = read("src/client/controllers/LeaderboardsController.ts");
 const service = read("src/server/services/LeaderboardsService.ts");
 assert.match(controller, /function clearBoardSurfaces\(part: BasePart\)/);
 assert.match(controller, /mountedBoards\.get\(key\)\?\.\(\);[\s\S]*?mountedBoards\.delete\(key\);[\s\S]*?clearBoardSurfaces\(part\);[\s\S]*?mount\(\(\) => createBoardUi\(key, entries\), part\)/);
 assert.match(controller, /if \(child\.IsA\("SurfaceGui"\)\) child\.Destroy\(\)/);
 assert.match(service, /for \(const child of part\.GetChildren\(\)\)\s*\{\s*if \(child\.IsA\("SurfaceGui"\)\) child\.Destroy\(\)/);
});

test("Pet inventory retains its original search, toolbar and bottom action bar", () => {
 const panel = read("src/client/ui/screens/PetsPanel.ts");
 assert.match(panel, /PlaceholderText: "Search"/);
 assert.match(panel, /TextXAlignment: Enum\.TextXAlignment\.Center/);
 assert.match(panel, /Size: UDim2\.fromOffset\(274, 48\)/);
 assert.match(panel, /Size: UDim2\.fromOffset\(42, 42\)/);
 assert.match(panel, /Name: "PetToolbar"/);
 assert.match(panel, /name: "EquipBestToggle",[\s\S]*?size: UDim2\.fromOffset\(220, 64\)/);
 assert.doesNotMatch(panel, /Name: "ActionDock"|Name: "SearchIcon"|Name: "ClearSearch"|PlaceholderText: "Search pets, rarity or variant"/);
});


test("leaderboard saves share one serialized DataStore queue across every lifecycle path", () => {
 const service = read("src/server/services/LeaderboardsService.ts");
 assert.match(service, /const saveQueueSignal = new Signal<\[\]>\(\)/);
 assert.match(service, /function acquireSaveSlot\(deadline: number\)/);
 assert.match(service, /function flushPlayer\([\s\S]*?savePlayer\(player, stats, deadline\)/);
 assert.match(service, /if \(stats\.Saving\) return "Busy"/);
 assert.match(service, /if \(stats\.Loaded && stats\.Dirty\) task\.spawn\(\(\) => savePlayer\(player, stats\)\)/);
 assert.match(service, /Bootstrap\.onShutdown\.connect\(\(\) => \{[\s\S]*?flushPlayer\(entry\.Player, entry\.Stats, deadline\)/);
 assert.match(service, /PlayerRemoving\(player: Player\)[\s\S]*?flushPlayer\(player, stats, os\.clock\(\) \+ 25\)/);
 assert.match(read("src/shared/Bootstrap.ts"), /game\.BindToClose\(\(\) => this\.shutdown\(\)\)/);
 assert.match(read("src/shared/Bootstrap.ts"), /onShutdown\.fireSync\(\)/);
 assert.match(read("src/shared/utils/Signal.ts"), /fireSync\(/);
 assert.doesNotMatch(service, /game\.BindToClose/);
 assert.doesNotMatch(service, /task\.spawn\(\(\) => \{\s*savePlayer\(player\)/);
});

test("PetExist skips empty DataStore flushes", () => {
 const service = read("src/server/services/PetExistService.ts");
 assert.match(service, /const batch: Array<\[string, PendingPetUpdate\]> = \[\];[\s\S]*?for \(const entry of pendingUpdates\) batch\.push\(entry\);[\s\S]*?if \(batch\.size\(\) === 0\) return true;[\s\S]*?STORE\.UpdateAsync/);
});


test("OverlayController sizes from Blocks and mounts full-size ShineEffect directly on Surface", () => {
 const controller = read("src/client/controllers/OverlayController.ts");
 const surface = section(controller, 'const surface = create("Frame")({', 'const blocks = create("Frame")({');
 const blocks = section(controller, 'const blocks = create("Frame")({', 'const scale = create("UIScale")');
 const holder = section(controller, 'const holder = create("Frame")({', 'blocks.Parent = surface;');

 assert.match(surface, /ClipsDescendants: true/);
 assert.doesNotMatch(surface, /AutomaticSize/);
 assert.ok(blocks.includes("AutomaticSize: Enum.AutomaticSize.XY"));
 assert.doesNotMatch(holder, /AutomaticSize/);
 assert.ok(controller.includes("const measured = blocks.AbsoluteSize.div(scale)"));
 assert.ok(controller.includes("surface.Size = size;\n\t\t\tholder.Size = size;"));
 assert.ok(controller.includes("shine.Parent = surface"));
 assert.ok(controller.includes("shine.ZIndex = 3"));
 assert.ok(!controller.includes("shineClip"));
 assert.ok(!controller.includes("Effects.shine"));
});

test("ShineEffect keeps its geometry inside the parent and animates only the gradient", () => {
 const shine = read("src/client/ui/utils/ShineEffect.ts");
 assert.match(shine, /Size: UDim2\.fromScale\(1, 1\)/);
 assert.match(shine, /Position: UDim2\.fromScale\(0, 0\)/);
 assert.match(shine, /const tween = TweenService\.Create\(gradient/);
 assert.match(shine, /Offset: new Vector2\(1, 0\)/);
 assert.match(shine, /BackgroundTransparency: 0\.38/);
 assert.doesNotMatch(shine, /Size: new UDim2\(0\.42, 0, 1\.35, 0\)/);
 assert.doesNotMatch(shine, /Position: UDim2\.fromScale\(1\.5, 0\.5\)/);
 assert.doesNotMatch(shine, /TweenService\.Create\(shine/);
});

test("Overlay titles wrap at the next word boundary after fifteen characters without TextWrapped", () => {
 const controller = read("src/client/controllers/OverlayController.ts");
 assert.match(controller, /function formatOverlayText/);
 assert.match(controller, /const maxLineLength = 15/);
 assert.ok(controller.includes('string.find(remaining, " ", maxLineLength + 1, true)'));
 assert.match(controller, /TextWrapped: false/);
 assert.ok(controller.includes("Text: formatOverlayText(entry.name, entry.text)"));
 assert.ok(controller.includes("entry.label.Text = displayText"));
});


test("Pet tooltip rarity, variant and shiny use 2.5 strokes while power stays 2.1", () => {
 const panel = read("src/client/ui/screens/PetsPanel.ts");
 for (const name of ["Rarity", "Variant", "Shiny"]) {
  const line = panel.split("\n").find(value => value.includes(`tooltip.AddBlock("${name}"`));
  assert.ok(line, `Missing ${name} tooltip block`);
  assert.ok(line.includes("strokeThickness: 2.5"), `${name} tooltip stroke should be 2.5`);
 }
 const power = panel.split("\n").find(value => value.includes('tooltip.AddIconTextBlock("Power"'));
 assert.ok(power, "Missing Power tooltip block");
 assert.ok(power.includes("strokeThickness: 2.1"), "Power tooltip stroke should stay 2.1");
});


test("Mystic Egg includes a long-name pet for overlay word-wrap testing", () => {
 const pets = read("src/shared/config/Pets.ts");
 assert.match(pets, /Id: "MultidimensionalDragon", Name: "Multidimensional Dragon"/);
 assert.match(pets, /Pets: \["Mystic Lucky Dragon", "Multidimensional Dragon"\]/);
 assert.match(pets, /"Multidimensional Dragon": 66\.6677/);
 assert.match(pets, /"Mystic Lucky Dragon": 33\.3323/);
 assert.ok("Multidimensional Dragon".length > 15);
});

test("egg billboard displays chance values with up to four decimal places", () => {
 const billboard = read("src/client/ui/screens/EggBillboard.ts");
 assert.match(billboard, /string\.format\("%\.4f", chance\)/);
 assert.match(billboard, /string\.gsub\(string\.format\("%\.4f", chance\), "0\+\$", ""\)/);
 assert.match(billboard, /Text: formatPetChance\(getPetChance\(egg, pet\.Id\)\)/);
 assert.doesNotMatch(billboard, /string\.format\("%\.1f"/);
});


test("Golden pet variant has its own animated metallic gradient, separate from rarity", () => {
 const panel = read("src/client/ui/screens/PetsPanel.ts");
 const rainbow = read("src/client/ui/utils/Rainbow.ts");
 const overlay = read("src/client/controllers/OverlayController.ts");
 const gold = panel.slice(panel.indexOf("const GOLD_GRADIENT"), panel.indexOf("const PET_CARD"));
 const variant = panel.split("\n").find(line => line.includes('tooltip.AddBlock("Variant"'));
 assert.ok(gold.includes("Color3.fromRGB(218, 139, 38)"));
 assert.ok(gold.includes("Color3.fromRGB(196, 105, 24)"));
 assert.ok(!gold.includes("Color3.fromRGB(255, 240, 190)"));
 assert.ok(variant.includes('gradient: variant === "Gold" ? GOLD_GRADIENT : undefined'));
 assert.ok(variant.includes('gradientAnimation: variant === "Gold"'));
 assert.match(rainbow, /colors: ColorSequence = Theme\.gradients\.rainbow/);
 assert.match(rainbow, /sampleColor\(effect\.colors, position - effect\.phase\)/);
 assert.match(overlay, /options\?\.gradientAnimation && gradient\) Rainbow\.Apply\(label, 0\.18, gradient\)/);
});


test("daily quests use the shared ProgressBar and cover eight server-tracked activities", () => {
 const panel = read("src/client/ui/screens/QuestsPanel.ts");
 const definitions = read("src/shared/config/Quests.ts");
 const service = read("src/server/services/QuestService.ts");
 const playerData = read("src/shared/data/PlayerData.ts");
 assert.match(panel, /import \{ ProgressBar \} from "client\/ui\/components\/ProgressBar"/);
 assert.match(panel, /\[5\]: ProgressBar\(/);
 assert.doesNotMatch(panel, /Name: "ProgressTrack"/);
 for (const id of ["Clicks", "Eggs", "Rebirths", "Spins", "Crits", "Gems", "Upgrades", "SpendGems"]) {
  assert.match(definitions, new RegExp(`Id: "${id}"`));
  assert.match(playerData, new RegExp(`\\b${id}: number`));
  assert.match(service, new RegExp(`"${id}"`));
 }
});


test("economy quests have reachable first-session goals and steadily scaled rewards", () => {
 const definitions = read("src/shared/config/Quests.ts");
 const daily = read("src/shared/config/Daily.ts");
 assert.match(definitions, /QUEST_TARGET_GROWTH = 1\.2/);
 assert.match(definitions, /QUEST_REWARD_GROWTH = 1\.15/);
 assert.match(definitions, /Id: "Clicks".*Target: 500, Reward: 10/);
 assert.match(definitions, /Id: "Rebirths".*Target: 1, Reward: 25/);
 assert.match(definitions, /Id: "Spins".*Target: 1, Reward: 8/);
 assert.match(daily, /\{ Gems: 15 \}/);
 assert.match(daily, /\{ Gems: 125, ClickBurst: 20000 \}/);
});

test("monetization contains only current passes and products with server-owned rewards", () => {
 const monetization = read("src/shared/config/Monetization.ts");
 const purchase = read("src/server/services/PurchaseService.ts");
 const shop = read("src/client/ui/screens/ShopPanel.ts");
 for (const id of ["AutoRebirth", "VIP", "ExtraStorage1", "ExtraStorage2", "ExtraStorage3"]) {
  assert.match(monetization, new RegExp(`\\b${id}: \\{`));
 }
 assert.match(shop, /for \(const id of GAME_PASS_IDS\)/);
 assert.match(shop, /GAME_PASSES\[id\]/);
 for (const id of ["GemPack1", "GemPack2", "GemPack3", "GemPack4", "GemPack5", "GemPack6", "SkipQuest"]) {
  assert.match(monetization, new RegExp(id));
 }
 assert.match(purchase, /getGemPackAmount\(productKey as ProductId, data\.Rebirths\)/);
 assert.match(shop, /for \(let index = 0; index < 6; index\+\+\)/);
 assert.match(shop, /DEVELOPER_PRODUCT_IDS\[index\]/);
 assert.match(shop, /skipQuestId: ProductId = "SkipQuest"/);
 assert.match(monetization, /BaseGems: 100/);
 assert.match(monetization, /BaseGems: 10000/);
 assert.match(monetization, /math\.sqrt\(safeRebirths\)/);
 assert.match(purchase, /getGemPackAmount\(productKey as ProductId, data\.Rebirths\)/);
 assert.match(shop, /getGemPackAmount\(id, rebirths\(\) \?\? 0\)/);
 assert.match(monetization, /Name: "Skip Quest"/);

 const packNames = ["Starter Pack", "Extra Bundle", "Value Pack", "Large Pack", "Mega Bundle", "Ultimate Vault"];
 for (const name of packNames) assert.match(monetization, new RegExp(`Name: "${name}"`));
 assert.doesNotMatch(monetization, /Name: "Gem Pack [1-6]"/);

 assert.match(shop, /skipQuest\.Name/);
 assert.doesNotMatch(shop, /Rebirths.*multiplier|GemPack.*scal/i);
});

test("Gem Shop eggs were removed from the game and storefront", () => {
 const events = read("src/shared/network/Events.ts");
 const petService = read("src/server/services/PetService.ts");
 const shop = read("src/client/ui/screens/ShopPanel.ts");
 assert.doesNotMatch(events, /BuyGemEgg/);
 assert.doesNotMatch(petService, /buyGemEgg|BuyGemEgg|GemShop/);
 assert.doesNotMatch(shop, /GEM_SHOP_EGGS|BuyGemEgg|GemShop/);
 assert.throws(() => read("src/shared/config/GemShop.ts"));
});

test("Auto Hatch is server-authorized by group membership before the hatch loop can run", () => {
 const groupConfig = read("src/shared/config/Monetization.ts");
 const state = read("src/server/services/PlayerStateService.ts");
 const pets = read("src/server/services/PetService.ts");
 const controller = read("src/client/controllers/pets/PetHatchController.ts");
 const purchase = read("src/client/controllers/PurchaseController.ts");
 assert.match(groupConfig, /AUTO_HATCH_GROUP_ID/);
 assert.match(state, /GroupService as unknown as[\s\S]*GetGroupsAsync/);
 assert.match(state, /GetGroupsAsync\(player\.UserId as unknown as User\)/);
 assert.doesNotMatch(state, /player\.IsInGroupAsync/);
 assert.match(state, /Network\.fireClient\("AutoHatchAccessResult"/);
 assert.match(pets, /automatic && PlayerStateService\.getState\(player\)\?\.AutoOpen !== true/);
 assert.match(controller, /Network\.onClient\("AutoHatchAccessResult"/);
 assert.match(controller, /PurchaseController\.promptAutoHatchGroup/);
 assert.match(controller, /Network\.fireServer\("HatchPets", eggId, choice, token, isAutoOpen\(\)\)/);
 assert.match(purchase, /GroupService\.PromptJoinAsync\(AUTO_HATCH_GROUP_ID\)/);
});

test("VIP and Extra Storage affect server-side rewards and real pet capacity", () => {
 const monetization = read("src/shared/config/Monetization.ts");
 const economy = read("src/shared/config/Economy.ts");
 const capacity = read("src/shared/config/PetCapacity.ts");
 const clicks = read("src/server/services/ClicksService.ts");
 const rebirth = read("src/server/services/RebirthService.ts");
 const daily = read("src/server/services/DailyService.ts");
 const spin = read("src/server/services/SpinService.ts");
 const pets = read("src/server/services/PetService.ts");
 const inventory = read("src/client/controllers/pets/PetInventory.ts");
 assert.match(monetization, /VIP_CLICK_MULTIPLIER = 1\.1/);
 assert.match(monetization, /VIP_GEM_MULTIPLIER = 1\.1/);
 assert.match(economy, /VIP_CLICK_MULTIPLIER/);
 assert.match(economy, /VIP_GEM_MULTIPLIER/);
 for (const source of [clicks, rebirth, daily, spin]) assert.match(source, /ownsPass\(data|ownsPass\(current/);
 assert.match(monetization, /ExtraStorage1: 50/);
 assert.match(monetization, /ExtraStorage2: 100/);
 assert.match(monetization, /ExtraStorage3: 200/);
 assert.match(capacity, /extraSlots = 0/);
 assert.match(pets, /petInventoryLimit\(getUpgradeLevel\(data, "PetStorage"\), extraStorageSlots\(data\)\)/);
 assert.match(inventory, /extraStorageSlots\(data\)/);
});

test("Skip Quest completes an active quest and grants its normal server reward", () => {
 const purchase = read("src/server/services/PurchaseService.ts");
 const quest = read("src/server/services/QuestService.ts");
 assert.match(purchase, /QuestService\.skipMostAdvanced\(player\)/);
 assert.match(quest, /skipMostAdvanced\(player: Player\)/);
 assert.match(quest, /finishQuest\(player, selected, true\)/);
 assert.match(quest, /const reward = math\.floor\(definition\.Reward/);
});


test("early Clicks economy starts at 100 and scales Click prices and Rebirth thresholds together", () => {
 const economy = read("src/shared/config/Economy.ts");
 const pets = read("src/shared/config/Pets.ts");
 const rebirthPanel = read("src/client/ui/screens/RebirthPanel.ts");
 assert.match(economy, /BASE_CLICK_REWARD = 100/);
 assert.match(economy, /return BASE_CLICK_REWARD \* rebirthClickMultiplier\(rebirths\)/);
 assert.match(economy, /REBIRTH_BASE_CLICKS = 25_000/);
 assert.match(economy, /REBIRTH_LINEAR_COST = 10_000/);
 assert.match(economy, /REBIRTH_QUADRATIC_COST = 2\.5/);
 assert.match(pets, /Id: "Forest", Name: "Forest Egg", Price: 25_000/);
 assert.match(pets, /Id: "Ocean", Name: "Ocean Egg", Price: 75_000/);
 assert.match(pets, /Id: "Cosmic", Name: "Cosmic Egg", Price: 250_000/);
 assert.match(rebirthPanel, /formatGrouped\(rebirthClickMultiplier\(rebirths\)\)/);
});

test("higher world eggs cost less relative to their actual pet power progression", () => {
 const pets = read("src/shared/config/Pets.ts");
 assert.match(pets, /Id: "Forest", Name: "Forest Egg", Price: 25_000/);
 assert.match(pets, /Id: "Ocean", Name: "Ocean Egg", Price: 75_000/);
 assert.match(pets, /Id: "Cosmic", Name: "Cosmic Egg", Price: 250_000/);
});

test("TEST promo-code reward cannot be redeemed outside Studio", () => {
 const service = read("src/server/services/CodeService.ts");
 const codes = read("src/server/config/Codes.ts");
 assert.match(service, /code === "TEST" && !RunService\.IsStudio\(\)/);
 assert.match(codes, /TEST: \{ Gems: 1e9, Clicks: 1e9 \}/);
});

test("upgrade quests count one purchased tree node once, not every level granted by it", () => {
 const service = read("src/server/services/QuestService.ts");
 const block = section(service, 'else if (root === "Upgrades"', '\n\t\t\t}');
 assert.match(block, /action\.Value <= previous/);
 assert.match(block, /amount = 1/);
 assert.doesNotMatch(block, /amount = action\.Value - previous/);
});

test("quest categories advance through permanent increasingly difficult tiers", () => {
 const definitions = read("src/shared/config/Quests.ts");
 const service = read("src/server/services/QuestService.ts");
 const data = read("src/shared/data/PlayerData.ts");
 const migration = read("src/shared/data/Migrations.ts");
 const panel = read("src/client/ui/screens/QuestsPanel.ts");
 assert.match(definitions, /math\.pow\(QUEST_TARGET_GROWTH, safeTier\)/);
 assert.match(definitions, /math\.pow\(QUEST_REWARD_GROWTH, safeTier\)/);
 assert.match(service, /Tiers: \{ \.\.\.progress\.Tiers, \[definition\.Id\]: progress\.Tiers\[definition\.Id\] \+ 1 \}/);
 assert.match(service, /\[definition\.Id\]: 0/);
 assert.match(service, /Quest chains are permanent progression/);
 assert.match(data, /Tiers: \{ Clicks: number/);
 assert.match(migration, /\[22\]: \(data\)/);
 assert.match(panel, /getQuestDefinition\(quest\.Id, progress\(\)\?\.Tiers\[quest\.Id\] \?\? 0\)/);
 assert.doesNotMatch(service, /currentDay\(\)|emptyProgress\(/);
});
