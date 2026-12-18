import { Workspace } from "@rbxts/services";
import { cleanup, create, effect, source } from "@rbxts/vide";
import { ArenaController } from "client/controllers/ArenaController";
import { UpgradeController } from "client/controllers/UpgradeController";
import { ArenaText } from "client/ui/components/ArenaText";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { CLICK_AREA_WIDTH, CLICK_BUTTON_HEIGHT, clickAreaPosition } from "client/ui/utils/ClickAreaPosition";
import { onFrame } from "client/ui/utils/frameLoop";
import { usePulse } from "client/ui/utils/pulse";
import { ARENA } from "shared/config/Arena";
import type { BattleView } from "shared/data/PlayerState";

function rollButton() {
	const rolls = PlayerDataStore.get<number>(["Rolls"]);
	const nextRoll = PlayerStateStore.get<number>("NextRoll");
	const tenths = source(0);
	const scale = source(1);
	// usePulse registers a frame callback in the current Vide scope. Create it
	// once at component construction, never from inside an effect callback.
	const pulse = usePulse(4, 0.025);
	effect(() => {
		if ((rolls() ?? 0) >= 2 || tenths() > 0) {
			scale(1);
			return;
		}
		scale(pulse());
	});
	effect(() => {
		const deadline = nextRoll() ?? 0;
		const update = () => math.max(0, math.ceil((deadline - Workspace.GetServerTimeNow()) * 10));
		const remaining = update();
		tenths(remaining);
		if (remaining <= 0) return;
		const stop = onFrame(() => {
			const time = update();
			tenths(time);
			if (time <= 0) stop();
		});
		cleanup(stop);
	});
	const rainbow = () => ARENA.RainbowEvery - (rolls() ?? 0) % ARENA.RainbowEvery <= ARENA.GoldenEvery;
	return create("Frame")({
		Name: "RollArea",
		Size: UDim2.fromScale(1, 1),
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: UDim2.fromScale(0.5, 0.5),
		BackgroundTransparency: 1,
		[0]: create("UIScale")({ Scale: scale }),
		[1]: FeatureButton({
			name: "RollButton", size: UDim2.fromScale(1, 1), sound: false, shine: true,
			gradient: () => rainbow() ? Theme.gradients.rainbow : Theme.gradients.arenaRoll,
			disabled: () => tenths() > 0,
			content: create("Frame")({
				Name: "Content", BackgroundTransparency: 1, Size: UDim2.fromScale(1, 1), ZIndex: 5,
				[0]: ArenaText({
					name: "Action", text: () => tenths() > 0 ? string.format("%.1fs", tenths() / 10) : "ROLL",
					position: UDim2.fromOffset(10, 4), size: new UDim2(1, -20, 0, 76), fontSize: 64,
				}),
				[1]: ArenaText({
					name: "Guarantee", fontSize: 27,
					position: UDim2.fromOffset(10, 80), size: new UDim2(1, -20, 0, 34),
					text: () => {
						const total = rolls() ?? 0;
						const goal = rainbow() ? ARENA.RainbowEvery : ARENA.GoldenEvery;
						return `${total % goal} / ${goal}   ${rainbow() ? "Rainbow" : "Golden"}`;
					},
				}),
			}),
			onClick: () => ArenaController.roll(),
		}),
	});
}

export function ArenaControls(battle: () => BattleView | undefined, amount: () => 1 | 5, toggle: () => void) {
	const passes = PlayerDataStore.get<Record<string, { Owned: boolean }>>(["GamePasses"]);
	const owned = () => passes()?.AutoRoll?.Owned === true;
	const enabled = PlayerDataStore.get<boolean>(["AutoRoll"]);
	const cooldown = () => battle()?.StrikeIn ?? 0;
	return create("Frame")({
		Name: "Controls",
		AnchorPoint: new Vector2(0.5, 1),
		Position: clickAreaPosition,
		Size: UDim2.fromOffset(CLICK_AREA_WIDTH, CLICK_BUTTON_HEIGHT),
		BackgroundTransparency: 1,
		[0]: rollButton(),
		[1]: FeatureButton({
			name: "AutoRoll", sound: false,
			size: UDim2.fromOffset(164, 58), position: new UDim2(1, 24, 0, 0),
			gradient: () => enabled() ? Theme.gradients.green : Theme.gradients.blue,
			text: () => !owned() ? "Auto Roll" : enabled() ? "Auto ON" : "Auto OFF", textSize: 24,
			onClick: () => {
				if (owned()) UpgradeController.setAuto(!enabled());
				else UiStore.open("rebirth");
			},
		}),
		[2]: FeatureButton({
			name: "LevelAmount", visible: () => battle()?.Defeat === "", sound: false, gradient: Theme.gradients.gems,
			size: UDim2.fromOffset(164, 58), position: new UDim2(1, 24, 0, 74),
			text: () => "Train  +" + amount(), textSize: 24, onClick: toggle,
		}),
		[3]: FeatureButton({
			name: "Strike", sound: false, gradient: Theme.gradients.red,
			size: UDim2.fromOffset(148, 106), position: new UDim2(1, 212, 0, 13),
			text: () => cooldown() > 0 ? string.format("%.1fs", cooldown()) : "Strike",
			disabled: () => battle()?.Defeat !== "" || cooldown() > 0 || (battle()?.Team.size() ?? 0) === 0,
			onClick: () => ArenaController.strike(),
		}),
	});
}
