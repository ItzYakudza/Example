import { Players, RunService, UserInputService, Workspace } from "@rbxts/services";
import { derive, mount, source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { PetRecord } from "shared/data/PlayerData";
import { EggBillboard } from "client/ui/screens/EggBillboard";
import {
	EGG_ID_ATTRIBUTE, EGG_INTERACTION_DISTANCE, HATCH_COUNTS, MAX_PET_INVENTORY, PET_EGGS_FOLDER, getEgg,
} from "shared/config/Pets";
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
let revealTapCount = 0;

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
	for (const count of HATCH_COUNTS) {
		if (count <= slots && egg.Price * count <= clicks && (best === undefined || count > best)) best = count;
	}
	return best;
}

function stopAutoHatch() {
	autoHatch(false);
}

function hatch(count: number) {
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
	if (!activeEggId() || busy() || revealing()) return;
	panelOpen(true);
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
		revealTapCount = 0;
		revealing(true);
		const [ok, err] = pcall(() => revealPets(eggPart, pets, { Fast: autoHatch(), GetTapCount: () => revealTapCount, ShouldSkip: () => skipRequested, StopAuto: stopAutoHatch }));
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
		// During the reveal, mouse clicks, touches, and keyboard presses crack every egg together.
		if (revealing()) {
			if (
				input.UserInputType === Enum.UserInputType.MouseButton1
				|| input.UserInputType === Enum.UserInputType.Touch
				|| input.KeyCode === Enum.KeyCode.Space
				|| input.KeyCode === Enum.KeyCode.Return
			) revealTapCount = math.min(6, revealTapCount + 1);
			return;
		}
		if (processed || busy()) return;
		if (input.KeyCode === Enum.KeyCode.E) openPanel();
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

	// derive() must be created inside mount's reactive scope.
	mount(
		() => {
			const activeEgg = derive(() => {
				const id = activeEggId();
				return id ? getEgg(id) : undefined;
			});
			const freeSlots = derive(() => MAX_PET_INVENTORY - PetInventory.pets().size());

			return EggBillboard({
				egg: activeEgg,
				adornee: activeEggPart,
				visible: () => activeEggPart() !== undefined && !busy() && !revealing(),
				panelOpen,

				clicks: PetInventory.clicks,
				freeSlots,
				autoHatch,
				onHatch: hatch,
				onToggleAuto: toggleAutoHatch,
				onOpenPanel: openPanel,
				onClosePanel: closePanel,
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
