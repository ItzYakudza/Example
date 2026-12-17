import { Players, UserInputService, Workspace } from "@rbxts/services";
import { derive, source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { Connector } from "shared/Connector";
import type { PetRecord } from "shared/data/PetStacks";
import type { EggBillboardProps } from "client/ui/screens/EggBillboard";
import {
	EGG_ID_ATTRIBUTE, EGG_INTERACTION_DISTANCE, PET_EGGS_FOLDER, getEgg,
} from "shared/config/Pets";
import { HATCH_BUTTON_COUNT, HatchOption, eggOpenAmount, hatchOptions, isHatchChoice } from "shared/config/EggOpening";
import { HATCH_PANEL_KEY } from "shared/config/Hatching";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PlayerStateController } from "client/controllers/PlayerStateController";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { PetInventory } from "./PetInventory";
import { revealPets } from "./PetReveal";
import { UiStore } from "client/ui/stores/UiStore";
import { SoundController } from "client/controllers/SoundController";
import { PurchaseController } from "client/controllers/PurchaseController";

const REQUEST_TIMEOUT = 6;
const MESSAGE_LIFETIME = 6;
const PROXIMITY_INTERVAL = 0.2;
const selectedEgg = source("Forest");
const activeEggId = source<string | undefined>(undefined);
const panelOpen = UiStore.isOpen("egg");
const activeEggPart = source<BasePart | undefined>(undefined);
const busy = source(false);
const revealing = source(false);
const resultPets = source<PetRecord[]>([]);
const resultMessage = source("");
const resultVersion = source(0);
const autoHatch = source(false);
const autoOpenState = PlayerStateStore.get<boolean>("AutoOpen");
const isAutoOpen = () => autoOpenState() ?? autoHatch();
const panelErrorMessage = source("");
let lifecycle = new Connector();
let initialized = false;
let started = false;
let messageTimer: (() => void) | undefined;
let requestTimeout: (() => void) | undefined;
let autoStepTimer: (() => void) | undefined;

const eggParts = new Map<string, BasePart>();
let requestToken = 0;
let autoGeneration = 0;
let revealGeneration = 0;
let messageToken = 0;
let pendingAutoStart = false;
let groupPromptAttempted = false;
/** Pet types the player owned when the current hatch was requested, used for the NEW! badge. */
let ownedPetIds = new Set<string>();

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------
function setMessage(message: string) {
	messageTimer?.();
	messageTimer = undefined;
	resultMessage(message);
	resultVersion(resultVersion() + 1);
	const token = ++messageToken;
	if (message === "") return;
	messageTimer = lifecycle.delay(MESSAGE_LIFETIME, () => {
		messageTimer = undefined;
		if (token === messageToken) resultMessage("");
	});
}

// ---------------------------------------------------------------------------
// Hatching
// ---------------------------------------------------------------------------
function freeSlots(): number {
	return PetInventory.storageLimit() - PetInventory.pets().size();
}

/**
 * Egg count, price and availability for every hatch button of the given egg. This only drives the labels: the server
 * receives just the button number and recomputes the count from the player's real data.
 */
function currentOptions(eggId: string | undefined): HatchOption[] {
	const egg = eggId ? getEgg(eggId) : undefined;
	return hatchOptions(eggOpenAmount(PetInventory.eggLevel()), freeSlots(), PetInventory.clicks(), egg?.Price ?? 0);
}

function hasPetAccess(): boolean {
	return PlayerDataController.getData() !== undefined;
}

function setAutoOpen(enabled: boolean) {
	if (!enabled) {
		pendingAutoStart = false;
		autoHatch(false);
		Network.fireServer("SetAutoOpen", false);
		return;
	}

	// Never start the local loop until the server confirms group membership.
	pendingAutoStart = true;
	autoHatch(false);
	Network.fireServer("SetAutoOpen", true);
}

function stopAutoHatch() {
	autoGeneration++;
	if (autoHatch() || PlayerStateController.getState()?.AutoOpen === true || pendingAutoStart) setAutoOpen(false);
	else autoHatch(false);
	groupPromptAttempted = false;
	autoStepTimer?.();
	autoStepTimer = undefined;
}

function hatch(choice: number) {
	if (!hasPetAccess()) return;
	if (busy() || revealing() || !isHatchChoice(choice)) return;
	// selectedEgg follows the nearest egg (see updateNearestEgg) and is set explicitly by openEgg.
	const eggId = selectedEgg();
	if (!getEgg(eggId)) return;

	const option = currentOptions(eggId).find((entry) => entry.Choice === choice);
	if (!option) return;
	if (!option.Enabled) {
		SoundController.play("ERROR");
		setMessage(option.Count > freeSlots() ? "Pet inventory is full." : "Not enough clicks.");
		stopAutoHatch();
		return;
	}

	ownedPetIds = new Set<string>();
	for (const pet of PetInventory.pets()) ownedPetIds.add(pet.PetId);

	UiStore.close("egg", true);
	busy(true);
	setMessage("");
	resultPets([]);
	const token = ++requestToken;
	requestTimeout?.();
	Network.fireServer("HatchPets", eggId, choice, token, isAutoOpen());
	// The server drops calls over its rate limit without replying, so never wait forever.
	requestTimeout = lifecycle.delay(REQUEST_TIMEOUT, () => {
		requestTimeout = undefined;
		if (!busy() || token !== requestToken) return;
		requestToken++;
		busy(false);
		setMessage("The egg did not respond. Please try again.");
		stopAutoHatch();
	});
}

/** Auto hatch always uses the last button: the most eggs the player can open right now. */
function autoStep(generation = autoGeneration) {
	if (!autoHatch() || generation !== autoGeneration || busy() || revealing()) return;
	const eggId = activeEggId();
	const options = eggId ? currentOptions(eggId) : [];
	const option = options[options.size() - 1];
	if (!option) {
		stopAutoHatch();
		setMessage(eggId ? "Auto hatch stopped: need clicks and free slots." : "Auto hatch stopped: you left the egg.");
		return;
	}
	hatch(option.Choice);
}

function startAutoHatch() {
	if (!hasPetAccess()) return;
	if (autoHatch() || pendingAutoStart) return;
	if (!activeEggId()) {
		setMessage("Stand next to an egg to auto hatch.");
		return;
	}
	// The server must approve group membership before the first automatic hatch.
	autoGeneration++;
	groupPromptAttempted = false;
	setAutoOpen(true);
}


function onAutoHatchAccessResult(allowed: boolean, shouldPrompt: boolean, message: string) {
	if (allowed) {
		autoHatch(true);
		if (pendingAutoStart) {
			pendingAutoStart = false;
			autoStep(autoGeneration);
		}
		if (message !== "") setMessage(message);
		return;
	}

	autoHatch(false);
	if (!pendingAutoStart) {
		if (message !== "") setMessage(message);
		return;
	}

	pendingAutoStart = false;
	if (message !== "") setMessage(message);
	if (!shouldPrompt || groupPromptAttempted) return;

	groupPromptAttempted = true;
	PurchaseController.promptAutoHatchGroup(() => {
		if (!lifecycle.isConnected() || !activeEggId()) return;
		pendingAutoStart = true;
		Network.fireServer("SetAutoOpen", true);
	});
}

function toggleAutoHatch() {
	if (autoHatch()) stopAutoHatch();
	else startAutoHatch();
}

function getPanelErrorMessage(): string {
	const eggId = activeEggId();
	const egg = eggId ? getEgg(eggId) : undefined;
	if (freeSlots() <= 0) return "Your pet inventory is full!";
	if (egg && PetInventory.clicks() < egg.Price) return "You cannot afford that egg!";
	return "";
}

function closePanelForContextChange() {
	// Once Oops is visible, changing balance or walking away must not dismiss it.
	if (panelOpen() && panelErrorMessage() !== "") return;
	UiStore.close("egg", true);
}

function openPanel() {
	if (!hasPetAccess() || panelOpen()) return;
	if (!activeEggId() || busy() || revealing()) return;
	// Snapshot the error when the user opens the panel. It remains until manual dismissal.
	panelErrorMessage(getPanelErrorMessage());
	UiStore.open("egg", true);
}

function closePanel() {
	UiStore.close("egg", true);
}

function openEgg(id: string, choice: number) {
	if (!getEgg(id)) return;
	selectedEgg(id);
	hatch(choice);
}

function scheduleAutoStep() {
	autoStepTimer?.();
	const generation = autoGeneration;
	autoStepTimer = lifecycle.delay(0.1, () => {
		autoStepTimer = undefined;
		if (autoHatch() && generation === autoGeneration) autoStep(generation);
	});
}

function revealHatchedPets(pets: PetRecord[], eggId: string) {
	const egg = getEgg(eggId);
	if (!egg) { revealing(false); stopAutoHatch(); return; }
	resultPets(pets);
	const generation = ++revealGeneration;
	const seen = new Set<string>();
	for (const id of ownedPetIds) seen.add(id);
	const [ok, err] = pcall(() =>
		revealPets(egg, pets, {
			Fast: isAutoOpen(), AutoOpen: isAutoOpen, ToggleAuto: toggleAutoHatch,
			IsCancelled: () => generation !== revealGeneration || !lifecycle.isConnected(),
			IsNew: (record) => {
				if (seen.has(record.PetId)) return false;
				seen.add(record.PetId);
				return true;
			},
		}),
	);
	if (!ok) warn(`[PetHatchController] Reveal failed: ${err}`);
	revealing(false);
	if (autoHatch()) scheduleAutoStep();
}

function onHatchResult(success: boolean, message: string, pets: PetRecord[], eggId: string, token: number) {
	if (token !== requestToken || !busy()) return;
	requestTimeout?.();
	requestTimeout = undefined;
	busy(false);
	setMessage(message);
	if (!success) {
		SoundController.play("ERROR");
		resultPets([]);
		stopAutoHatch();
		revealing(false);
		return;
	}
	if (!getEgg(eggId) || pets.size() === 0) {
		resultPets([]);
		if (autoHatch()) scheduleAutoStep();
		return;
	}
	revealing(true);
	revealHatchedPets(pets, eggId);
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
	if (!id) return;

	// Prefer the currently registered instance unless it has already left the world.
	const existing = eggParts.get(id);
	if (!existing || !existing.IsDescendantOf(Workspace)) eggParts.set(id, child);
}

function unregisterEgg(child: Instance) {
	for (const [id, part] of eggParts) {
		if (part !== child) continue;
		eggParts.delete(id);
		if (activeEggPart() === child) {
			activeEggId(undefined);
			activeEggPart(undefined);
			closePanelForContextChange();
			stopAutoHatch();
		}
	}
}

/** Rebuild the cache from descendants as well as listening for streamed-in eggs. */
function scanEggs(folder: Folder) {
	for (const child of folder.GetDescendants()) registerEgg(child);
	for (const child of folder.GetChildren()) registerEgg(child);
}

function updateNearestEgg() {
	if (!hasPetAccess()) {
		activeEggId(undefined);
		activeEggPart(undefined);
		closePanelForContextChange();
		stopAutoHatch();
		return;
	}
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
	closePanelForContextChange();
	if (nearestId) selectedEgg(nearestId);
	setMessage("");
	if (autoHatch()) stopAutoHatch();
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
/** Registers listeners only. Anything that yields lives in start(). */
function init() {
	if (initialized) return;
	initialized = true;
	PetInventory.init();
	lifecycle.add(PlayerStateController.onChanged.connect((_state, action) => {
		if (action.Type === "Init" || action.Path[0] === "AutoOpen") {
			autoHatch(PlayerStateController.getState()?.AutoOpen === true);
		}
	}));
	lifecycle.own(Network.onClient("PetHatchResult", onHatchResult));
	lifecycle.own(Network.onClient("AutoHatchAccessResult", onAutoHatchAccessResult));

	lifecycle.connect(UserInputService.InputBegan, (input, processed) => {
		if (revealing() || processed || busy()) return;
		if (input.KeyCode === HATCH_PANEL_KEY) openPanel();
	});

	lifecycle.every(PROXIMITY_INTERVAL, updateNearestEgg);
}

function destroy() {
	messageToken++;
	requestToken++;
	autoGeneration++;
	revealGeneration++;
	messageTimer?.();
	requestTimeout?.();
	autoStepTimer?.();
	messageTimer = undefined;
	requestTimeout = undefined;
	autoStepTimer = undefined;
	lifecycle.dispose();
	lifecycle = new Connector();
	eggParts.clear();
	ownedPetIds.clear();
	busy(false);
	revealing(false);
	autoHatch(false);
	activeEggId(undefined);
	activeEggPart(undefined);
	panelErrorMessage("");
	resultPets([]);
	resultMessage("");
	initialized = false;
	started = false;
}

function createUiProps(): EggBillboardProps {
	const activeEgg = derive(() => {
		const id = activeEggId();
		return id ? getEgg(id) : undefined;
	});
	

	return {
		egg: activeEgg,
		adornee: activeEggPart,
		// Keep the proximity prompt independent from profile replication; actions still validate access.
		visible: () => activeEggPart() !== undefined && !busy() && !revealing(),
		panelOpen,
		options: () => currentOptions(activeEggId()),
		errorMessage: panelErrorMessage,
		autoHatch: isAutoOpen,
		onHatch: hatch,
		onToggleAuto: toggleAutoHatch,
		onOpenPanel: openPanel,
		onClosePanel: closePanel,
	};
}

function start() {
	if (started) return;
	started = true;
	// Wait until the server-created folder replicates. Subscribe before scanning so
	// eggs added during startup cannot be missed.
	const folder = Workspace.WaitForChild(PET_EGGS_FOLDER);
	if (!folder.IsA("Folder")) {
		warn(`[PetHatchController] ${PET_EGGS_FOLDER} exists but is not a Folder.`);
		return;
	}
	lifecycle.connect(folder.DescendantAdded, registerEgg);
	lifecycle.connect(folder.DescendantRemoving, unregisterEgg);
	scanEggs(folder);
}

export const PetHatchController = {
	selectedEgg, busy, revealing, resultPets, resultMessage, resultVersion, autoHatch, panelOpen,
	init, start, destroy, createUiProps, openEgg, hatch, startAutoHatch, stopAutoHatch, setMessage,
};
