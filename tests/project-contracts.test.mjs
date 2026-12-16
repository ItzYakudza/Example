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
		assert.match(source, new RegExp(`\\b${name}\s*:`), `${label} is missing ${name}`);
	}
}

test("network event interfaces, remote maps and validators stay aligned", () => {
	const events = read("src/shared/network/Events.ts");
	const serverNames = keysFromInterface(events, "ServerEvents", "}\nexport interface RedeemResult");
	const functionNames = keysFromInterface(events, "Functions", "}\nexport const CLIENT_EVENTS");

	const remoteMap = section(events, "export const SERVER_EVENTS:", ";\ntype Validator");
	const functionMap = section(events, "export const FUNCTIONS:", ";\ntype Validator");
	const serverValidators = section(events, "export const SERVER_EVENT_VALIDATORS:", "export const FUNCTION_VALIDATORS:");
	const functionValidators = section(events, "export const FUNCTION_VALIDATORS:", "export const DEFAULT_RATE_LIMIT:");

	assertKeysRegistered(serverNames, remoteMap, "SERVER_EVENTS");
	assertKeysRegistered(serverNames, serverValidators, "SERVER_EVENT_VALIDATORS");
	assertKeysRegistered(functionNames, functionMap, "FUNCTIONS");
	assertKeysRegistered(functionNames, functionValidators, "FUNCTION_VALIDATORS");
	assert.equal(new Set(serverNames).size, serverNames.length, "Duplicate ServerEvents key");
	assert.equal(new Set(functionNames).size, functionNames.length, "Duplicate Functions key");
	assert.doesNotMatch(events, /SetAutoRebirthOrder/, "Removed local-only sort event must not return to the network contract");
});

test("Auto Rebirth zero mode remains accepted by the network validator", () => {
	const events = read("src/shared/network/Events.ts");
	const service = read("src/server/services/AutoRebirthService.ts");
	assert.match(events, /SetAutoRebirthCount:[^\n]*a\[0\]===0\|\|isRebirthOption\(a\[0\]\)/);
	assert.match(service, /if \(count === 0\)/);
	assert.match(service, /PlayerDataService\.set\(player, \["AutoRebirth", "RebirthCount"\], 0\)/);
});

test("data schema migrations are contiguous up to DATA_VERSION", () => {
	const playerData = read("src/shared/data/PlayerData.ts");
	const migrations = read("src/shared/data/Migrations.ts");
	const version = Number(playerData.match(/DATA_VERSION\s*=\s*(\d+)/)?.[1]);
	assert.ok(Number.isInteger(version) && version > 0, "DATA_VERSION must be a positive integer");

	const migrationBody = section(
		migrations,
		"const migrations: Record<number, (data: PlayerData) => void> = {",
		"const studioTestMigrations:",
	);
	const versions = [...migrationBody.matchAll(/\[(\d+)\]\s*:/g)].map((match) => Number(match[1])).sort((a, b) => a - b);
	assert.deepEqual(versions, Array.from({ length: version - 1 }, (_, index) => index + 1));
});

test("pet limits, colors and egg placement are defined centrally", () => {
	const config = read("src/shared/config/Pets.ts");
	const theme = read("src/client/ui/theme/Theme.ts");
	const follower = read("src/client/controllers/pets/PetFollowerController.ts");
	const hatch = read("src/client/controllers/pets/PetHatchController.ts");
	const service = read("src/server/services/PetService.ts");
	const panel = read("src/client/ui/screens/PetsPanel.ts");
	const billboard = read("src/client/ui/screens/EggBillboard.ts");

	assert.match(config, /export const MAX_EQUIPPED_PETS\s*=\s*\d+/);
	assert.match(follower, /MAX_EQUIPPED_PETS/);
	assert.doesNotMatch(follower, /equipped\.size\(\)\s*<\s*\d+/);
	assert.doesNotMatch(config, /PET_RARITY_COLORS/);
	// Rarity colors are a UI token: one table in Theme, no per-screen copies.
	assert.match(theme, /rarity:\s*\{/);
	assert.match(panel, /Theme\.rarity/);
	assert.match(billboard, /Theme\.rarity/);
	for (const source of [panel, billboard, hatch]) assert.doesNotMatch(source, /PET_RARITY_COLORS|RARITY_COLORS\s*=/);
	assert.match(config, /export const EGG_INTERACTION_DISTANCE/);
	assert.match(hatch, /EGG_INTERACTION_DISTANCE/);
	assert.match(service, /EGG_INTERACTION_DISTANCE/);
	assert.match(config, /export const EGG_WORLD_LAYOUT/);
	assert.match(service, /EGG_WORLD_LAYOUT/);
	assert.match(config, /export const PET_EGGS_FOLDER/);
	assert.doesNotMatch(service, /"PetEggs"/, "egg folder name must come from shared config");
});

test("PetController remains a stable facade over independent pet systems", () => {
	const facade = read("src/client/controllers/PetController.ts");
	const hatch = read("src/client/controllers/pets/PetHatchController.ts");
	const reveal = read("src/client/controllers/pets/PetReveal.ts");
	const followers = read("src/client/controllers/pets/PetFollowerController.ts");

	for (const method of [
		"openEgg", "hatch", "setEquipped", "setPetLocked", "deletePets",
		"setMessage", "equipBest", "unequipAll", "startAutoHatch", "stopAutoHatch",
	]) {
		assert.match(facade, new RegExp(`\\b${method}\s*\\(`), `PetController lost public method ${method}`);
	}
	assert.match(facade, /DependsOn:\s*\[\s*"PlayerDataController"\s*\]/);
	assert.match(reveal, /export function revealPets/);
	assert.match(hatch, /revealPets/);
	assert.match(followers, /followerPool/);
	assert.match(followers, /function updateFollowers/);
	assert.doesNotMatch(hatch, /PetController\./, "Hatch module must not depend back on the facade");
	assert.doesNotMatch(followers, /PetController\./, "Follower module must not depend back on the facade");
});

test("pet controllers keep Init synchronous and defer yielding work to start()", () => {
	// Bootstrap runs Init without yield: remote invokes and WaitForChild belong in start().
	const hatch = read("src/client/controllers/pets/PetHatchController.ts");
	const followers = read("src/client/controllers/pets/PetFollowerController.ts");
	const facade = read("src/client/controllers/PetController.ts");
	const hatchInit = section(hatch, "function init() {", "function start() {");
	const followerInit = section(followers, "function init() {", "function start() {");
	for (const body of [hatchInit, followerInit]) {
		assert.doesNotMatch(body, /invokeServer|WaitForChild|task\.wait/);
	}
	assert.match(followers, /function start\(\)[\s\S]*invokeServer\("RequestPetVisuals"\)/);
	assert.match(facade, /Start\(\)\s*\{/);
});

test("pet server rules: shared best-pets selection, no server tweens, visuals follow data changes", () => {
	const service = read("src/server/services/PetService.ts");
	const config = read("src/shared/config/Pets.ts");
	assert.match(service, /bestPetIds\(/);
	assert.doesNotMatch(service, /TweenService/);
	assert.doesNotMatch(service, /inventory\.sort\(/, "Equip Best must not reorder the player's inventory");
	assert.match(service, /PlayerDataService\.onChanged\.connect/);
	assert.match(service, /PlayerDataService\.decrement\(player, \["Clicks"\]/);
	assert.match(config, /export function bestPetIds/);
});

test("pet panel reads a cached inventory source instead of deep-copying per binding", () => {
	const panel = read("src/client/ui/screens/PetsPanel.ts");
	const inventory = read("src/client/controllers/pets/PetInventory.ts");
	assert.match(inventory, /PlayerDataController\.onChanged\.connect/);
	assert.match(panel, /values\(/);
	assert.doesNotMatch(panel, /PlayerDataStore\.get/);
	assert.doesNotMatch(panel, /MAX_PET_INVENTORY;\s*index\+\+/, "cards are created per pet, not 200 permanent buttons");
});

test("leaderstats update from data change notifications instead of polling", () => {
	const dataService = read("src/server/services/PlayerDataService.ts");
	const leaderstats = read("src/server/services/LeaderstatsService.ts");

	assert.match(dataService, /onChanged:\s*new Signal/);
	assert.equal((dataService.match(/this\.onChanged\.fire\(player, action\)/g) ?? []).length, 4);
	assert.match(dataService, /for \(const action of actions\) this\.onChanged\.fire\(player, action\)/);
	assert.match(leaderstats, /PlayerDataService\.onChanged\.connect/);
	assert.match(leaderstats, /new Instance\("StringValue"\)/);
	assert.match(leaderstats, /formatCompact\(data\[key\]\)/);
	assert.match(leaderstats, /new Instance\("IntValue"\)/);
	assert.match(leaderstats, /priority\.Name = "Priority"/);
	assert.match(leaderstats, /STAT_KEYS\.includes\(key as StatKey\)/);
	assert.doesNotMatch(leaderstats, /task\.wait\(0\.25\)/);
});

test("shared UI tokens and button animation remain the common path", () => {
	const theme = read("src/client/ui/theme/Theme.ts");
	const animation = read("src/client/ui/utils/buttonAnimation.ts");
	const simButton = read("src/client/ui/components/SimButton.ts");
	const iconButton = read("src/client/ui/components/IconButton.ts");
	const rebirthPanel = read("src/client/ui/screens/RebirthPanel.ts");

	assert.match(theme, /textOutline:/);
	assert.match(theme, /motion:/);
	assert.match(animation, /spring\(target, Theme\.motion/);
	assert.match(simButton, /useButtonAnimation/);
	assert.match(iconButton, /useButtonAnimation/);
	assert.doesNotMatch(rebirthPanel, /createUiScale/);
});

test("Bootstrap lifecycle ordering and DI responsibilities are explicit", () => {
	const bootstrap = read("src/shared/Bootstrap.ts");
	const di = read("src/shared/DI.ts");
	assert.match(bootstrap, /folder\.GetDescendants\(\)/);
	assert.match(bootstrap, /topoSort\(modules\)/);
	assert.match(bootstrap, /DI\.bind\(id, object\)/);
	assert.match(bootstrap, /Явные зависимости для порядка lifecycle-хуков/);
	assert.match(di, /Service locator для динамического доступа/);
});



test("rebirth batch cost matches the progressive single-rebirth curve", () => {
 const economy = read("src/shared/config/Economy.ts");
 assert.ok(economy.includes("REBIRTH_BASE_CLICKS = 250"));
 assert.ok(economy.includes("return 7 + math.floor(1.5 * math.log10(rebirths + 1))"));
 assert.ok(economy.includes("REBIRTH_LINEAR_COST = 100"));
 assert.ok(economy.includes("REBIRTH_QUADRATIC_COST = 0.025"));
 assert.ok(economy.includes("REBIRTH_FAST_GROWTH = 0.045"));
 assert.ok(economy.includes("REBIRTH_SLOW_GROWTH = 0.0015"));
 assert.ok(economy.includes("math.log10(rebirths + 1)"));
 assert.ok(economy.includes("tierStart"));
 const bonuses = read("src/shared/config/ClickBonuses.ts");
 assert.ok(bonuses.includes("math.log10(rebirths + 1)"));
 assert.ok(economy.includes("sumSquaredRebirths"));
 assert.ok(economy.includes("REBIRTH_LINEAR_COST * sumRebirths"));
 assert.ok(economy.includes("REBIRTH_QUADRATIC_COST * sumSquaredRebirths"));
 assert.ok(economy.includes("rewardClickAmount"));
});

test("equipped pet bonuses are additive and reward bursts include pets", () => {
 const pets = read("src/shared/config/Pets.ts");
 const economy = read("src/shared/config/Economy.ts");
 const daily = read("src/server/services/DailyService.ts");
 const spin = read("src/server/services/SpinService.ts");
 assert.ok(pets.includes("multiplier += math.max(0, getPetMultiplier(pet) - 1)"));
 assert.ok(economy.includes("equippedPetMultiplier(pets)"));
 assert.ok(daily.includes("rewardClickAmount("));
 assert.ok(spin.includes("rewardClickAmount("));
});


test("reusable gradients belong to Theme and feature colors stay local", () => {
 const theme = read("src/client/ui/theme/Theme.ts");
 const assets = read("src/client/ui/theme/Assets.ts");
 const rebirth = read("src/client/ui/screens/RebirthPanel.ts");
 assert.match(theme, /gradients:\s*\{/);
 assert.match(theme, /gloss:\s*new ColorSequence/);
 assert.doesNotMatch(assets, /gradients:/);
 assert.match(rebirth, /Theme\.gradients\.gloss/);
 assert.match(rebirth, /const COLOR_READY = Color3\.fromRGB\(70, 200, 100\)/);
 assert.match(rebirth, /const COLOR_WAIT = Color3\.fromRGB\(72, 78, 138\)/);
});


test("theme exposes reusable color gradients and rebirth uses them", () => {
 const theme = read("src/client/ui/theme/Theme.ts");
 const rebirth = read("src/client/ui/screens/RebirthPanel.ts");
 const events = read("src/shared/network/Events.ts");
 const window = read("src/client/ui/components/Window.ts");
 assert.match(theme, /red:\s*new ColorSequence/);
 assert.match(theme, /green:\s*new ColorSequence/);
 assert.match(theme, /blue:\s*new ColorSequence/);
 assert.match(rebirth, /Theme\.gradients\.green/);
 assert.match(rebirth, /Theme\.gradients\.red/);
 assert.match(rebirth, /Theme\.gradients\.blue/);
 assert.match(rebirth, /COLOR_WAIT\.Lerp\(Color3\.fromRGB\(255, 143, 143\), insufficientPulse\(\)\)/);
 assert.match(rebirth, /task\.delay\(0\.45/);
 assert.match(rebirth, /insufficientPulseGeneration/);
 assert.match(events, /Click:\{PerSecond:30,Burst:100\}/);
 assert.match(events, /Rebirth:\{PerSecond:8,Burst:20\}/);
 assert.match(window, /strokeColor: Theme\.colors\.outline/);
});


test("Auto Click selects a mode by click without drag, and Auto Rebirth label is centered", () => {
 const autoClick = read("src/client/ui/components/AutoClickerSwitch.ts");
 const rebirth = read("src/client/ui/screens/RebirthPanel.ts");
 assert.match(autoClick, /selectMode\(MODES\[indexFromFraction\(fractionFromX\(input\.Position\.X\)\)\]\)/);
 assert.doesNotMatch(autoClick, /beginDrag|dragging|dragFraction|InputChanged\.Connect|InputEnded\.Connect|UserInputService/);
 const label = section(rebirth, 'Name: "Label",', 'Name: "State",');
 assert.match(label, /Size: UDim2\.fromScale\(1, 1\)/);
 assert.match(label, /Position: UDim2\.fromOffset\(0, 0\)/);
 assert.match(label, /TextXAlignment: Enum\.TextXAlignment\.Center/);
});


test("upgrade tree buttons support custom gradients and dark outlines", () => {
 const simButton = read("src/client/ui/components/SimButton.ts");
 const upgrades = read("src/client/ui/screens/UpgradesPanel.ts");
 assert.match(simButton, /gradient\?: ColorSequence/);
 assert.match(simButton, /Color: props\.gradient \?\?/);
 assert.match(upgrades, /gradient: Theme\.gradients\.red/);
 assert.match(upgrades, /strokeColor: Theme\.colors\.outline/);
});


test("all upgrade definitions are available without rebirth milestones", () => {
 const upgrades = read("src/shared/config/Upgrades.ts");
 assert.doesNotMatch(upgrades, /RequiredRebirths/);
});


test("rebirth sorting animates from the first visible unlocked card", () => {
 const rebirth = read("src/client/ui/screens/RebirthPanel.ts");
 assert.match(rebirth, /descending\(\) \? slots\(\) - 1 - optionIndex : optionIndex/);
 assert.match(rebirth, /delayIndex \* \(0\.5 \/ math\.max\(slots\(\) - 1, 1\)\)/);
});

test("upgrade tree uses a compact radial reveal and larger muted outlined nodes", () => {
 const panel = read("src/client/ui/screens/UpgradesPanel.ts");
 assert.match(panel, /const NODE_WIDTH = 184/);
 assert.match(panel, /const NODE_HEIGHT = 210/);
 assert.match(panel, /visibleInRevealOrder\.sort/);
 assert.match(panel, /return aDelta\.Magnitude < bDelta\.Magnitude/);
 assert.ok(panel.indexOf("const revealDelays = new Map") < panel.indexOf("for (const node of nodes) {", panel.indexOf("const revealDelays = new Map")));
 assert.match(panel, /\(index \/ \(visibleInRevealOrder\.size\(\) - 1\)\) \* 0\.5/);
 assert.match(panel, /Theme\.colors\.textOutline/);
 assert.match(panel, /const CANVAS_PADDING = 72/);
});

test("currency Price component auto-sizes and centers icon with value", () => {
 const price = read("src/client/ui/components/Price.ts");
 assert.match(price, /AutomaticSize: Enum\.AutomaticSize\.X/);
 assert.match(price, /create\("UIListLayout"\)/);
 assert.match(price, /FillDirection: Enum\.FillDirection\.Horizontal/);
 assert.match(price, /AnchorPoint: new Vector2\(0\.5, 0\.5\)/);
 assert.match(price, /AutomaticSize: Enum\.AutomaticSize\.X/);
});

test("upgrade price remains visible after purchase", () => {
 const panel = read("src/client/ui/screens/UpgradesPanel.ts");
 assert.match(panel, /name: "UpgradePrice"/);
 assert.match(panel, /visible: true/);
 assert.match(panel, /upgradeTierCost\(def, nodeLevel, previousTargetLevel\)/);
 assert.match(panel, /height: 32,[\s\S]*?iconSize: 24,[\s\S]*?textSize: 15/);
 assert.match(panel, /textSize: 20,[\s\S]*?iconSize: 28/);
 assert.doesNotMatch(panel, /Name: "Owned"|Text: "OWNED"|Text: "PURCHASED"/);
});;

test("rebirth and paid spin costs use the shared currency Price component", () => {
 const rebirth = read("src/client/ui/screens/RebirthPanel.ts");
 const spin = read("src/client/ui/screens/SpinPanel.ts");
 assert.match(rebirth, /text: \(\) => `\$\{formatCompact\(math\.min\(clicks\(\), cost\(\)\)\)\} \/ \$\{formatCompact\(cost\(\)\)\}`/);
 assert.doesNotMatch(spin, /SpinPrice|Price\(/);
 assert.match(spin, /SPIN  \(\$\{SPIN_COST\} gems\)/);
});

test("rebirth sorting changes order without changing unlocked button availability", () => {
 const rebirth = read("src/client/ui/screens/RebirthPanel.ts");
 assert.ok(rebirth.includes("Visible: () => optionIndex < slots()"));
 assert.ok(rebirth.includes("LayoutOrder: () => (descending() ? REBIRTH_OPTIONS.size() - 1 - optionIndex : optionIndex) + 2"));
 assert.ok(!rebirth.includes("Visible: () => descending()"));
});


test("upgrade tree replaces the flat list while preserving every existing upgrade definition", () => {
 const upgrades = read("src/shared/config/Upgrades.ts");
 const tree = read("src/shared/config/UpgradeTree.ts");
 const panel = read("src/client/ui/screens/UpgradesPanel.ts");
 const service = read("src/server/services/UpgradeService.ts");
 const ids = ["ClickPower", "AutoClicker", "GemBoost", "RebirthSlots", "CritChance", "CritPower", "ComboPower", "ComboKeeper", "ComboSpeed", "GemFinder"];
 for (const id of ids) {
  assert.ok(upgrades.includes(`Id: "${id}"`), `Existing upgrade ${id} must remain defined`);
 }
 assert.match(tree, /MAIN_UPGRADE_TREE/);
 assert.match(tree, /CATEGORY_UPGRADE_TREES/);
 assert.match(tree, /upgradeChain\("ComboPower"\)/);
 assert.match(tree, /upgradeChain\("ComboKeeper", "ComboPower_I"\)/);
 assert.match(tree, /upgradeChain\("ComboSpeed", "ComboPower_I"\)/);
 assert.doesNotMatch(tree, /applyManualLayout|MAIN_BRANCH_LAYOUT|MAIN_SPECIAL_POSITIONS/);
 assert.match(panel, /const HEX_STEP_X = 175/);
 assert.match(panel, /const HEX_STEP_Y = 150/);
 assert.match(panel, /Name: "LockedShade",[\s\S]*?ZIndex: 4/);
 assert.match(panel, /Name: "UpgradeName",[\s\S]*?TextYAlignment: Enum\.TextYAlignment\.Center/);
 assert.match(panel, /Name: "NodeLevel",[\s\S]*?ZIndex: 11/);
 assert.match(panel, /const NODE_WIDTH = 184/);
 assert.match(panel, /const NODE_HEIGHT = 210/);
 assert.match(panel, /function MysteryNodeCard\(/);
 assert.match(panel, /\(direction\.X \+ direction\.Y \* 0\.5\) \* HEX_STEP_X/);
 assert.match(panel, /onAppearComplete: \(\) => void/);
 assert.match(panel, /revealCompleted = true;[\s\S]*?onAppearComplete\(\)/);
 assert.match(panel, /mysteryVisible\.get\(node\.Id\)/);
 assert.doesNotMatch(panel, /MysteryNodeCard\(new Vector2\(x, y\), \(\) => parentState\?\.visible\(\)/);
 assert.doesNotMatch(panel, /TextScaled: true|UITextSizeConstraint/);
 assert.match(panel, /OverlayController\.Bind\(selectButton/);
 assert.match(panel, /overlay\.SetDynamicHolder\("Progress"/);
 assert.doesNotMatch(panel, /Name: "SkillInfo"|detailPanel|infoFollow/);
 assert.match(panel, /node\.X \+ node\.Y \* 0\.5/);
 assert.match(tree, /const TREE_ORIGINS: Record<UpgradeId, Vector2>/);
 assert.match(tree, /const TREE_DIRECTIONS: Record<UpgradeId, Vector2>/);
 assert.match(tree, /Overlapping nodes at/);
 assert.match(tree, /Non-adjacent hex edge/);
 assert.match(panel, /node\.X \+ node\.Y \* 0\.5/);
 assert.match(panel, /selectedCategory\(\) \? "BACK" : "CLOSE"/);
 assert.match(panel, /if \(selectedCategory\(\)\) \{[\s\S]*?selectedCategory\(undefined\);[\s\S]*?return;/);
 assert.doesNotMatch(panel, /MAX LEVEL REACHED|NOW:|NEXT:|PURCHASED/);
  assert.ok(panel.includes('Text: "???"'));
  assert.match(panel, /ImageColor3: Color3\.fromRGB\(0, 0, 0\)/);
  assert.doesNotMatch(panel, /Name: `Connection_\$\{node\.Parent\}_\$\{node\.Id\}`/);
  assert.match(panel, /Name: "Hub"/);
 assert.match(panel, /particle\.Name = "UpgradeBurst"/);
 assert.match(panel, /floatingText\.Name = "UpgradeFloatText"/);
 assert.match(panel, /UpgradeTreeBlur/);
 assert.match(panel, /Size: open\(\) \? 20 : 0/);
 assert.match(panel, /Theme\.gradients\.red/);
 assert.match(panel, /Name: "HubProgress"/);
 assert.match(panel, /Name: "HubBackButton"/);
 assert.match(panel, /Visible: !isMainMap/);
 assert.match(panel, /valueAlignment: Enum\.TextXAlignment\.Right/);
 assert.match(panel, /captionAlignment: Enum\.TextXAlignment\.Right/);
 assert.match(panel, /totalTierProgress\(\) \/ totalTierCount/);
 assert.match(panel, /measureRadialTree\(positions, hasHub\)/);
 assert.match(panel, /Name: "GemCounter"/);
  assert.match(panel, /const PAN_MARGIN_RATIO = 0\.45/);
 assert.match(panel, /const clampPan = \(value: number, scale: number, contentSize: number, viewportSize: number\)/);
 assert.match(panel, /AnchorPoint: new Vector2\(0\.5, 0\.5\),\s*Position: \(\) => new UDim2\(0\.5, panX\(\), 0\.5, panY\(\)\)/);
 assert.match(panel, /BackgroundTransparency: 1,\s*BorderSizePixel: 0,\s*ClipsDescendants: true/);
 assert.match(panel, /clampPan\(localMidpoint\.X - viewportCenter\.X - canvasX \* newZoom, newZoom, canvasWidth, viewport\.AbsoluteSize\.X\)/);
 assert.match(panel, /MAIN_UPGRADE_TREE/);
 assert.match(panel, /OPEN MAP/);
 assert.doesNotMatch(panel, /UPGRADES\.forEach|for \(const def of UPGRADES\)/);
 assert.match(service, /canAccessUpgradeNode\(data, node\.Id\)/);
 assert.match(service, /unlockCategory\(/);
});

test("category purchases are server-validated and stored with upgrade progress", () => {
 const events = read("src/shared/network/Events.ts");
 const service = read("src/server/services/UpgradeService.ts");
 const tree = read("src/shared/config/UpgradeTree.ts");
 assert.match(events, /UnlockUpgradeCategory/);
 assert.match(events, /isUpgradeCategoryId/);
 assert.match(service, /data\.Gems < def\.BaseCost/);
 assert.match(service, /categoryUpgradeKey\(id\)/);
 assert.match(tree, /Category_\$\{id\}/);
});

test("upgrade tree migration preserves already purchased category progress", () => {
 const playerData = read("src/shared/data/PlayerData.ts");
 const migrations = read("src/shared/data/Migrations.ts");
 assert.match(playerData, /DATA_VERSION = 9/);
 assert.match(migrations, /\[7\]: \(data\) =>/);
 assert.match(migrations, /upgrades\.Category_Precision = 1/);
 assert.match(migrations, /upgrades\.Category_Combo = 1/);
 assert.match(migrations, /upgrades\.Category_Fortune = 1/);
});


test("upgrade tiers compress only long chains and preserve legacy level values", () => {
 const tree = read("src/shared/config/UpgradeTree.ts");
 const panel = read("src/client/ui/screens/UpgradesPanel.ts");
 const service = read("src/server/services/UpgradeService.ts");
 assert.match(tree, /export function toRomanNumeral\(value: number\): string/);
 assert.match(tree, /const symbols = \["M", "CM", "D", "CD", "C", "XC", "L", "XL", "X", "IX", "V", "IV", "I"\]/);
 assert.match(tree, /export function upgradeTierTargets\(maxLevel: number\): number\[\]/);
 assert.match(tree, /const tierCount = math\.min\(maxLevel, 6\)/);
 assert.match(tree, /Id: upgradeNodeId\(id, tier\)/);
 assert.match(tree, /Level: tier/);
 assert.match(tree, /TargetLevel: targetLevel/);
 assert.match(tree, /Parent: tier === 1 \? parent : upgradeNodeId\(id, tier - 1\)/);
 assert.match(tree, /export function upgradeTierCost/);
 assert.match(panel, /\$\{def\.Name\} \$\{toRomanNumeral\(nodeLevel\)\}/);
 assert.match(panel, /const status = \(\) => \{/);
 assert.match(service, /canAccessUpgradeNode\(data, node\.Id\)/);
 assert.match(service, /const targetLevel = node\.TargetLevel/);
 assert.match(service, /upgradeTierCost\(def, node\.Level, data\.Upgrades\[def\.Id\] \?\? 0\)/);
 assert.match(service, /PlayerDataService\.set\(player, \["Upgrades", def\.Id\], targetLevel\)/);
});

test("upgrade tree only allows buying the next sequential level", () => {
 const tree = read("src/shared/config/UpgradeTree.ts");
 assert.match(tree, /currentLevel >= previousTarget && currentLevel < targetLevel/);
 assert.match(tree, /targetLevel !== targets\[node\.Level - 1\]/);
 assert.match(tree, /isUpgradeNodePurchased\(data, parent\)/);
 assert.match(tree, /upgradeChain\("AutoClicker", "ClickPower_I"\)/);
 assert.match(tree, /upgradeChain\("GemBoost", "ClickPower_I"\)/);
 assert.match(tree, /upgradeChain\("RebirthSlots", "AutoClicker_I"\)/);
});


test("shared replication is used by both data service and controller", () => {
 const shared = read("src/shared/data/DataReplication.ts");
 const server = read("src/server/services/PlayerDataService.ts");
 const client = read("src/client/controllers/PlayerDataController.ts");
 assert.match(shared, /createDataSet/);
 assert.match(shared, /applyDataSet/);
 assert.match(server, /createDataSet/);
 assert.match(client, /applyDataSet/);
});

test("player data v9 has typed upgrade keys and migration", () => {
 const data = read("src/shared/data/PlayerData.ts");
 const migrations = read("src/shared/data/Migrations.ts");
 assert.match(data, /DATA_VERSION = 9/);
 assert.match(data, /UpgradeProgress/);
 assert.match(migrations, /\[8\]: \(data\) =>/);
});

test("upgrade availability badge respects dependencies and gem costs without rebirth gates", () => {
 const tree = read("src/shared/config/UpgradeTree.ts");
 const hud = read("src/client/ui/screens/Hud.ts");
 assert.match(tree, /export function hasAffordableUpgrade\(/);
 assert.doesNotMatch(tree, /rebirths < def\.RequiredRebirths/);
 assert.match(tree, /gems < upgradeTierCost\(def, node\.Level, currentLevel\)/);
 assert.match(tree, /category\.BaseCost/);
 assert.match(hud, /canPurchaseUpgradeNode\(upgrades\(\) \?\? \{\}, gems\(\) \?\? 0, rebirths\(\) \?\? 0\)/);
});

test("upgrade tree supports touch panning without accidental purchases", () => {
 const panel = read("src/client/ui/screens/UpgradesPanel.ts");
 assert.match(panel, /UserInputType\.Touch/);
 assert.match(panel, /draggedThisPress\(true\)/);
 assert.match(panel, /if \(!canSelect\(\)\) return/);
 assert.match(panel, /UserInputService\.GetLastInputType\(\) === Enum\.UserInputType\.Touch/);
 assert.match(panel, /getSelectedNode\(\) !== node\.Id/);
 assert.match(panel, /!state\.purchased\(\) && !state\.canBuy\(\) \? state\.status\(\) : ""/);
});


test("overlay blocks restore their options and bound objects clean up automatically", () => {
 const overlay = read("src/client/controllers/OverlayController.ts");
 assert.match(overlay, /private readonly blockOptions = new Map<string, OverlayBlockOptions>/);
 assert.match(overlay, /if \(options\) this\.blockOptions\.set\(name, \{ \.\.\.options \}\)/);
 assert.match(overlay, /const resolvedOptions = this\.blockOptions\.get\(name\)/);
 assert.match(overlay, /makeBlock\(name, text, resolvedOptions\)/);
 assert.match(overlay, /this\.Object\.Destroying\.Connect\(\(\) => this\.Destroy\(\)\)/);
 assert.match(overlay, /this\.blockOptions\.clear\(\)/);
 assert.match(overlay, /const titleColor = options\?\.textColor/);
 assert.match(overlay, /RunService\.Heartbeat\.Connect/);
 assert.match(overlay, /refreshElapsed < 0\.1/);
});


test("overlay supports icon-only and icon-text blocks with configurable icon side", () => {
 const overlay = read("src/client/controllers/OverlayController.ts");
 assert.match(overlay, /icon\?: string/);
 assert.match(overlay, /iconSize\?: number/);
 assert.match(overlay, /iconSide\?: "Left" \| "Right"/);
 assert.match(overlay, /public AddIconTextBlock\(name: string, text: string, icon: string/);
 assert.match(overlay, /public AddIconBlock\(name: string, icon: string/);
 assert.match(overlay, /Name: "Icon"/);
 assert.match(overlay, /Image: options\.icon/);
 assert.match(overlay, /options\.iconSide === "Right" \? 2 : 0/);
 assert.match(overlay, /text !== ""/);
});

test("overlay is placed before it becomes visible and only then scales in", () => {
 const overlay = read("src/client/controllers/OverlayController.ts");
 assert.match(overlay, /holder\.Visible = false;[\s\S]*?holder\.Parent = getScreenGui\(\);/);
 assert.match(overlay, /if \(this\.stableLayoutFrames < 3\) return;[\s\S]*?template\.Position = UDim2\.fromOffset\(target\.position\.X, target\.position\.Y\);[\s\S]*?template\.Visible = true;[\s\S]*?TweenService\.Create\([\s\S]*?scale/);
 assert.match(overlay, /if \(instant \|\| anchorChanged\)/);
});

test("pet Exists requests share pending callbacks and reuse parallel shard snapshots", () => {
 const panel = read("src/client/ui/screens/PetsPanel.ts");
 const service = read("src/server/services/PetExistService.ts");
 const events = read("src/shared/network/Events.ts");
 assert.match(panel, /const existPending = new Map<string, Set<\(\) => void>>\(\)/);
 assert.match(panel, /if \(pending\) \{[\s\S]*?pending\.add\(onUpdate\)/);
 assert.match(panel, /requestExist\(current, refreshExist\)/);
 assert.doesNotMatch(panel, /EXIST_DELAY/);
 assert.match(service, /task\.spawn\(\(\) => \{[\s\S]*?STORE\.GetAsync\(shardName\(index\)\)/);
 assert.match(service, /const shards = getShardSnapshot\(\)/);
 assert.match(service, /shardRevision\+\+/);
 assert.match(events, /GetPetExist: \{ PerSecond: 8, Burst: 16 \}/);
});

test("data snapshot waits on PlayerService.SessionReady without polling", () => {
 const playerService = read("src/server/services/PlayerService.ts");
 const bootstrap = read("src/shared/Bootstrap.ts");
 const playerData = read("src/server/services/PlayerDataService.ts");
 const playerState = read("src/server/services/PlayerStateService.ts");

 assert.match(playerService, /DependsOn:\s*\[\s*"PlayerDataService",\s*"PlayerStateService"\s*\]/);
 assert.match(playerService, /SessionReady:\s*new Signal/);
 assert.match(playerService, /if \(!this\.isSessionReady\(player\)\)/);
 assert.match(playerService, /this\.SessionReady\.connect\(/);
 assert.match(playerService, /if \(!this\.isSessionReady\(player\) && player\.IsDescendantOf\(Players\)\)/);
 assert.match(playerService, /readyEvent\.Event\.Wait\(\)/);
 assert.match(playerService, /task\.delay\(SNAPSHOT_WAIT/);
 assert.match(playerService, /PlayerDataService\.send\(player\)/);
 assert.match(playerService, /PlayerStateService\.send\(player\)/);
 assert.doesNotMatch(playerService, /waitUntil|task\.wait\(0\.03\)/);
 assert.match(bootstrap, /for \(const entry of this\._modules\)/);
 assert.match(playerData, /createProfile\(player\)/);
 assert.match(playerState, /create\(player\)/);
});

test("snapshot retry backoff is progressive and only runs after a failed attempt", () => {
 const client = read("src/client/main.client.ts");
 const retryBlock = section(client, "for (let attempt = 1; attempt <= SNAPSHOT_ATTEMPTS; attempt++) {", "\n\twarn(`[Client] RequestDataSnapshot failed");
 assert.match(retryBlock, /if \(ok && received === true\)[\s\S]*?return;/);
 assert.match(retryBlock, /if \(attempt < SNAPSHOT_ATTEMPTS\) task\.wait\(0\.25 \* attempt\)/);
 assert.doesNotMatch(retryBlock, /task\.wait\(1\)/);
});
