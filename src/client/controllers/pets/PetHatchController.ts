import { Players, RunService, UserInputService, Workspace } from "@rbxts/services";
import { derive, mount, source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { PetRecord } from "shared/data/PlayerData";
import { EggHatchPanel, EggPrompt } from "client/ui/screens/EggBillboard";
import {
	EGG_ID_ATTRIBUTE, EGG_INTERACTION_DISTANCE, HATCH_COUNTS, MAX_PET_INVENTORY, PET_EGGS_FOLDER, getEgg,
} from "shared/config/Pets";
import {
	HATCH_AUTO_KEY, HATCH_COUNT_KEYS, HATCH_PANEL_COUNTS, HATCH_PANEL_KEY, HATCH_SKIP_KEY, HATCH_TEXT,
} from "shared/config/Hatching";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { isFeatureUnlocked } from "shared/config/Progression";
import { PetInventory } from "./PetInventory";
import { revealPets } from "./PetReveal";

const REQUEST_TIMEOUT = 6;
const MESSAGE_LIFETIME = 6;
const PROXIMITY_INTERVAL = 0.2;
const selectedEgg = source("Forest");
const activeEggId = source<string | undefined>(undefined);
const panelOpen = source(false);
const activeEggPart = source<BasePart | undefined>(undefined);
const busy = source(false);
const revealing = source(false);
const resultPets = source<PetRecord[]>([]);
const resultMessage = source("");
const resultVersion = source(0);
const autoHatch = source(false);

const eggParts = new Map<string, BasePart>();
let requestToken = 0;
let messageToken = 0;
let skipRequested = false;
/** Pet types the player owned when the current hatch was requested, used for the NEW! badge. */
let ownedPetIds = new Set<string>();

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------
function setMessage(message: string) {
	resultMessage(message);
	resultVersion(resultVersion() + 1);
	const token = ++messageToken;
	if (message === "") return;
	task.delay(MESSAGE_LIFETIME, () => {
		if (token === messageToken) resultMessage("");
	});
}

// ---------------------------------------------------------------------------
// Hatching
// ---------------------------------------------------------------------------
function largestAffordableCount(eggId: string): number | undefined {
	const egg = getEgg(eggId);
	if (!egg) return undefined;
	const slots = MAX_PET_INVENTORY - PetInventory.pets().size();
	const clicks = PetInventory.clicks();
	let best: number | undefined;
	for (const count of HATCH_PANEL_COUNTS) {
		if (count <= slots && egg.Price * count <= clicks && (best === undefined || count > best)) best = count;
	}
	return best;
}

function hasPetAccess(): boolean { return isFeatureUnlocked(PlayerDataController.getData(), "Pets"); }

function stopAutoHatch() {
	autoHatch(false);
}

function hatch(count: number) {
	if (!hasPetAccess()) return;
	if (busy() || revealing() || !HATCH_COUNTS.includes(count as (typeof HATCH_COUNTS)[number])) return;
	// selectedEgg follows the nearest egg (see updateNearestEgg) and is set explicitly by openEgg.
	const eggId = selectedEgg();
	const egg = getEgg(eggId);
	if (!egg) return;

	if (PetInventory.pets().size() + count > MAX_PET_INVENTORY) {
		setMessage("Pet inventory is full.");
		stopAutoHatch();
		return;
	}
	if (PetInventory.clicks() < egg.Price * count) {
		setMessage("Not enough clicks.");
		stopAutoHatch();
		return;
	}

	ownedPetIds = new Set<string>();
	for (const pet of PetInventory.pets()) ownedPetIds.add(pet.PetId);

	panelOpen(false);
	busy(true);
	setMessage("");
	resultPets([]);
	const token = ++requestToken;
	Network.fireServer("HatchPets", eggId, count);
	// The server drops calls over its rate limit without replying, so never wait forever.
	task.delay(REQUEST_TIMEOUT, () => {
		if (!busy() || token !== requestToken) return;
		busy(false);
		setMessage("The egg did not respond. Please try again.");
		stopAutoHatch();
	});
}

function autoStep() {
	if (!autoHatch() || busy() || revealing()) return;
	const eggId = activeEggId();
	const count = eggId ? largestAffordableCount(eggId) : undefined;
	if (count === undefined) {
		stopAutoHatch();
		setMessage(eggId ? "Auto hatch stopped: need clicks and free slots." : "Auto hatch stopped: you left the egg.");
		return;
	}
	hatch(count);
}

function startAutoHatch() {
	if (!hasPetAccess()) return;
	if (autoHatch()) return;
	if (!activeEggId()) {
		setMessage("Stand next to an egg to auto hatch.");
		return;
	}
	// Enabling auto only arms it. The loop starts after the next successful manual hatch.
	autoHatch(true);
}

function toggleAutoHatch() {
	if (autoHatch()) stopAutoHatch();
	else startAutoHatch();
}

function openPanel() {
	if (!hasPetAccess()) return;
	if (!activeEggId() || busy() || revealing()) return;
	panelOpen(true);
}

function togglePanel() {
	if (panelOpen()) closePanel();
	else openPanel();
}

function closePanel() {
	panelOpen(false);
}

function openEgg(id: string, count: number) {
	if (!getEgg(id)) return;
	selectedEgg(id);
	hatch(count);
}

function onHatchResult(success: boolean, message: string, pets: PetRecord[], eggId: string) {
	busy(false);
	resultPets(pets);
	setMessage(message);
	if (!success) {
		stopAutoHatch();
		return;
	}

	const eggPart = eggParts.get(eggId);
	if (eggPart) {
		skipRequested = false;
		revealing(true);
		const seen = new Set<string>();
		for (const id of ownedPetIds) seen.add(id);
		const [ok, err] = pcall(() =>
			revealPets(eggPart, pets, {
				Fast: autoHatch(),
				ShouldSkip: () => skipRequested,
				StopAuto: stopAutoHatch,
				IsNew: record => {
					if (seen.has(record.PetId)) return false;
					seen.add(record.PetId);
					return true;
				},
			}));
		if (!ok) warn(`[PetHatchController] Reveal failed: ${err}`);
		revealing(false);
		skipRequested = false;
	}
	if (autoHatch()) task.delay(0.1, autoStep);
}

// ---------------------------------------------------------------------------
// Egg discovery and proximity
// ---------------------------------------------------------------------------
function eggIdOf(part: Instance): string | undefined {
	const attribute = part.GetAttribute(EGG_ID_ATTRIBUTE);
	if (typeIs(attribute, "string") && getEgg(attribute)) return attribute;
	const [name] = string.gsub(part.Name, "Egg$", "");
	return getEgg(name) ? name : undefined;
}

function registerEgg(child: Instance) {
	if (!child.IsA("BasePart")) return;
	const id = eggIdOf(child);
	if (id) eggParts.set(id, child);
}

function unregisterEgg(child: Instance) {
	for (const [id, part] of eggParts) {
		if (part !== child) continue;
		eggParts.delete(id);
		if (activeEggPart() === child) {
			activeEggId(undefined);
			activeEggPart(undefined);
			panelOpen(false);
			stopAutoHatch();
		}
	}
}

function updateNearestEgg() {
	if (!hasPetAccess()) { activeEggId(undefined); activeEggPart(undefined); panelOpen(false); stopAutoHatch(); return; }
	const root = Players.LocalPlayer.Character?.FindFirstChild("HumanoidRootPart");
	let nearestId: string | undefined;
	let nearestDistance = EGG_INTERACTION_DISTANCE;

	if (root && root.IsA("BasePart")) {
		// Hysteresis: keep the current egg slightly past the boundary so the menu does not flicker.
		const current = activeEggId();
		const currentPart = current ? eggParts.get(current) : undefined;
		if (current && currentPart) {
			const distance = root.Position.sub(currentPart.Position).Magnitude;
			if (distance <= EGG_INTERACTION_DISTANCE + 1) {
				nearestId = current;
				nearestDistance = distance;
			}
		}
		for (const [id, part] of eggParts) {
			const distance = root.Position.sub(part.Position).Magnitude;
			if (distance < nearestDistance) {
				nearestDistance = distance;
				nearestId = id;
			}
		}
	}

	const nearestPart = nearestId ? eggParts.get(nearestId) : undefined;
	if (nearestId === activeEggId() && nearestPart === activeEggPart()) return;
	activeEggId(nearestId);
	activeEggPart(nearestPart);
	panelOpen(false);
	if (nearestId) selectedEgg(nearestId);
	setMessage("");
	if (autoHatch()) stopAutoHatch();
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
/** Registers listeners only. Anything that yields lives in start(). */
function init() {
	PetInventory.init();
	Network.onClient("PetHatchResult", onHatchResult);

	UserInputService.InputBegan.Connect((input, processed) => {
		const key = input.KeyCode;
		// During the reveal, the panel and skip keys end the animation early.
		if (revealing()) {
			if (key === HATCH_PANEL_KEY || key === HATCH_SKIP_KEY) skipRequested = true;
			return;
		}
		if (processed || busy() || !activeEggId()) return;
		if (key === HATCH_PANEL_KEY) {
			togglePanel();
			return;
		}
		if (!panelOpen()) return;
		if (key === HATCH_AUTO_KEY) {
			toggleAutoHatch();
			return;
		}
		const index = HATCH_COUNT_KEYS.indexOf(key);
		if (index >= 0 && index < HATCH_PANEL_COUNTS.size()) hatch(HATCH_PANEL_COUNTS[index]);
	});

	let elapsed = 0;
	RunService.Heartbeat.Connect(deltaTime => {
		elapsed += deltaTime;
		if (elapsed < PROXIMITY_INTERVAL) return;
		elapsed = 0;
		updateNearestEgg();
	});
}

function start() {
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;

	const hasEgg = () => hasPetAccess() && activeEggPart() !== undefined && !busy() && !revealing();

	// derive() must be created inside mount's reactive scope, so each screen builds its own.
	mount(
		() => {
			const activeEgg = derive(() => {
				const id = activeEggId();
				return id ? getEgg(id) : undefined;
			});
			return EggPrompt({
				egg: activeEgg,
				adornee: activeEggPart,
				visible: () => hasEgg() && !panelOpen(),
				onOpen: openPanel,
			});
		},
		playerGui,
	);

	mount(
		() => {
			const activeEgg = derive(() => {
				const id = activeEggId();
				return id ? getEgg(id) : undefined;
			});
			const freeSlots = derive(() => MAX_PET_INVENTORY - PetInventory.pets().size());
			return EggHatchPanel({
				egg: activeEgg,
				adornee: activeEggPart,
				visible: () => hasEgg() && panelOpen(),
				clicks: PetInventory.clicks,
				freeSlots,
				autoHatch,
				onHatch: hatch,
				onToggleAuto: toggleAutoHatch,
				onClose: closePanel,
				status: () => {
					if (busy()) return HATCH_TEXT.Opening;
					if (resultMessage() !== "") return resultMessage();
					if (freeSlots() <= 0) return HATCH_TEXT.Full;
					const egg = activeEgg();
					if (egg && PetInventory.clicks() < egg.Price) return HATCH_TEXT.NotEnough;
					return autoHatch() ? HATCH_TEXT.AutoArmed : HATCH_TEXT.Choose;
				},
			});
		},
		playerGui,
	);

	// Wait until the server-created folder replicates. Subscribe before scanning so
	// eggs added during startup cannot be missed.
	const folder = Workspace.WaitForChild(PET_EGGS_FOLDER);
	if (!folder.IsA("Folder")) {
		warn(`[PetHatchController] ${PET_EGGS_FOLDER} exists but is not a Folder.`);
		return;
	}
	folder.ChildAdded.Connect(registerEgg);
	folder.ChildRemoved.Connect(unregisterEgg);
	for (const child of folder.GetChildren()) registerEgg(child);
}

export const PetHatchController = {
	selectedEgg, busy, revealing, resultPets, resultMessage, resultVersion, autoHatch, panelOpen,
	init, start, openEgg, hatch, startAutoHatch, stopAutoHatch, setMessage,
};
