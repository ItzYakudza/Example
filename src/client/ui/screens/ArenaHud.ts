import { cleanup, create, source } from "@rbxts/vide";
import { ArenaController } from "client/controllers/ArenaController";
import { EventsController } from "client/controllers/EventsController";
import { ArenaText } from "client/ui/components/ArenaText";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { ProgressBar } from "client/ui/components/ProgressBar";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { Connector } from "shared/Connector";
import { ARENA, retryWave, waveKind } from "shared/config/Arena";
import { levelPrice, targetWave } from "shared/config/Economy";
import { getPet, rarityRank } from "shared/config/Pets";
import type { BattleView } from "shared/data/PlayerState";
import { formatCompact } from "shared/utils/FormatNumber";
import { ArenaControls } from "./ArenaControls";
import { ArenaTeam } from "./ArenaTeam";

export function ArenaNotice() {
	const message = source("");
	const scope = new Connector();
	let cancel: (() => void) | undefined;
	scope.add(EventsController.onNotice.connect(text => {
		cancel?.();
		message(text);
		cancel = scope.delay(4, () => message(""));
	}));
	cleanup(() => scope.dispose());
	return create("Frame")({
		Name: "ArenaNotice",
		ZIndex: Theme.layers.overlays,
		Visible: () => message() !== "",
		Size: UDim2.fromOffset(740, 56),
		AnchorPoint: new Vector2(0.5, 0),
		Position: () => new UDim2(0.5, 0, 0, UiStore.active() === undefined ? 352 : 18),
		BackgroundColor3: Theme.colors.arenaInk,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
		[1]: ArenaText({
			name: "Message", text: message, fontSize: 24, color: Theme.colors.arenaGold,
			position: UDim2.fromOffset(14, 4), size: UDim2.fromOffset(712, 48),
		}),
	});
}

function rollNotice() {
	const message = source("");
	const gradient = source<ColorSequence>(Theme.gradients.gems);
	const scope = new Connector();
	let cancel: (() => void) | undefined;
	const show = (text: string, colors: ColorSequence, duration: number) => {
		cancel?.();
		gradient(colors);
		message(text);
		cancel = scope.delay(duration, () => message(""));
	};
	scope.add(EventsController.onRoll.connect((pets, kept) => {
		const names: string[] = [];
		let best = 0;
		let colors: ColorSequence = Theme.rarity.Common;
		for (const pet of pets) {
			const definition = getPet(pet.PetId);
			if (!definition) continue;
			const variant = pet.Variant === "Gold" ? "Golden " : pet.Variant === "Rainbow" ? "Rainbow " : "";
			names.push((pet.Shiny ? "Shiny " : "") + variant + definition.Name);
			const score = rarityRank(definition.Rarity) + (variant !== "" ? 5 : 0) + (pet.Shiny ? 10 : 0);
			if (score < best) continue;
			best = score;
			colors = pet.Variant === "Rainbow" ? Theme.gradients.rainbow
				: pet.Variant === "Gold" ? Theme.gradients.arenaRoll : Theme.rarity[definition.Rarity];
		}
		const filtered = pets.size() - kept;
		show(names.join("   •   ") + (filtered > 0 ? `   (${filtered} filtered)` : ""), colors, 2.2);
	}));
	cleanup(() => scope.dispose());
	const label = ArenaText({
		name: "RollResult", text: message, fontSize: 33,
		position: new UDim2(0.5, 0, 0, 295), anchor: new Vector2(0.5, 0),
		size: UDim2.fromOffset(850, 44),
	});
	create("UIGradient")({ Color: gradient, Rotation: 90, Parent: label });
	return label;
}

function waveStatus(battle: () => BattleView | undefined) {
	const rank = PlayerDataStore.get<number>(["Rebirths"]);
	const best = PlayerDataStore.get<number>(["RunBest"]);
	const goal = () => targetWave(rank() ?? 0);
	const record = PlayerDataStore.get<number>(["MaxWave"]);
	return create("Frame")({
		Name: "Wave",
		AnchorPoint: new Vector2(0.5, 0),
		Position: new UDim2(0.5, 0, 0, 178),
		Size: UDim2.fromOffset(536, 110),
		BackgroundColor3: Theme.colors.arenaInk,
		BackgroundTransparency: 0.08,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 22) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.stroke }),
		[2]: ArenaText({
			name: "WaveNumber", color: Theme.colors.arenaGold, fontSize: 30,
			position: UDim2.fromOffset(16, 5), size: UDim2.fromOffset(252, 36), align: Enum.TextXAlignment.Left,
			text: () => {
				const state = battle();
				if (!state) return "Arena";
				const time = state.Remaining > 0 ? `   ${math.ceil(state.Remaining)}s` : "";
				return waveKind(state.Wave) + " " + state.Wave + time;
			},
		}),
		[3]: ArenaText({
			name: "Target", fontSize: 22,
			position: UDim2.fromOffset(268, 8), size: UDim2.fromOffset(252, 32), align: Enum.TextXAlignment.Right,
			text: () => (best() ?? 0) >= goal() ? "Rebirth ready!" : `Rebirth at wave ${goal()}`,
		}),
		[4]: ProgressBar({
			fraction: () => (battle()?.Health ?? 0) / (battle()?.MaxHealth ?? 1),
			top: () => Theme.gradients.red.Keypoints[0].Value, bottom: () => Theme.gradients.red.Keypoints[1].Value,
			text: () => `${formatCompact(battle()?.Health ?? 0)} / ${formatCompact(battle()?.MaxHealth ?? 0)} HP`,
			position: UDim2.fromOffset(16, 45), size: UDim2.fromOffset(504, 26),
		}),
		[5]: ArenaText({
			name: "TeamPower", fontSize: 21, color: Theme.colors.arenaMint,
			position: UDim2.fromOffset(16, 77), size: UDim2.fromOffset(504, 27),
			text: () => {
				const state = battle();
				if (!state || state.Team.isEmpty()) return "Equip a pet to fight";
				const replay = state.Wave <= (record() ?? 0) ? `    ${ARENA.ReplayPower}x replay` : "";
				return `Team  ${formatCompact(state.Dps)} DPS${replay}    ${state.Buff}`;
			},
		}),
	});
}

function results(battle: () => BattleView | undefined) {
	const best = PlayerDataStore.get<number>(["RunBest"]);
	return create("Frame")({
		Name: "Results", Size: UDim2.fromOffset(540, 306),
		Position: UDim2.fromScale(0.5, 0.5), AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Theme.colors.arenaInk,
		Visible: () => (battle()?.Defeat ?? "") !== "",
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 28) }),
		[1]: create("UIStroke")({ Thickness: 5, Color: Theme.colors.arenaGold }),
		[2]: ArenaText({
			name: "Reason", text: () => battle()?.Defeat ?? "", fontSize: 42, color: Theme.colors.arenaGold,
			position: UDim2.fromOffset(20, 20), size: UDim2.fromOffset(500, 60),
		}),
		[3]: ArenaText({
			name: "Damage", text: () => `Wave ${battle()?.Wave}    •    ${formatCompact(battle()?.Damage ?? 0)} damage`, fontSize: 32,
			position: UDim2.fromOffset(20, 88), size: UDim2.fromOffset(500, 45),
		}),
		[4]: ArenaText({
			name: "Retry", text: () => string.format("Keep levels  •  Wave %d  •  %.2fx retry power", retryWave(best() ?? 0), battle()?.NextRetryPower ?? 1),
			fontSize: 23, color: Theme.colors.arenaMint,
			position: UDim2.fromOffset(20, 140), size: UDim2.fromOffset(500, 39),
		}),
		[5]: FeatureButton({
			name: "RetryWave", text: "OK", sound: false, gradient: Theme.gradients.green,
			position: UDim2.fromOffset(140, 202), size: UDim2.fromOffset(260, 74),
			onClick: () => ArenaController.retry(),
		}),
	});
}

export function ArenaHud() {
	const battle = PlayerStateStore.get<BattleView>("Battle");
	const amount = source<1 | 5>(1);
	const trained = PlayerDataStore.get<number>(["Levels"]);
	const shards = PlayerDataStore.get<number>(["Shards"]);
	const showTrainingTip = () => {
		const state = battle();
		return (trained() ?? 0) === 0 && state?.Defeat === "" && !state.Team.isEmpty()
			&& (shards() ?? 0) >= levelPrice(1, amount());
	};
	return create("Frame")({
		Name: "ArenaHud", Size: UDim2.fromScale(1, 1),
		Visible: () => UiStore.active() === undefined,
		BackgroundTransparency: 1,
		[0]: waveStatus(battle),
		[1]: rollNotice(),
		[2]: ArenaTeam(battle, amount),
		[3]: ArenaControls(battle, amount, () => amount(amount() === 1 ? 5 : 1)),
		[4]: results(battle),
		[5]: ArenaText({
			name: "TrainingTip", visible: showTrainingTip, fontSize: 24, color: Theme.colors.arenaGold,
			position: new UDim2(0.5, 0, 1, -396), size: UDim2.fromOffset(630, 36), anchor: new Vector2(0.5, 1),
			text: "Spend Shards on a green button to train your pet.",
		}),
	});
}
