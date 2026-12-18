import { create } from "@rbxts/vide";
import { ArenaController } from "client/controllers/ArenaController";
import { ArenaText } from "client/ui/components/ArenaText";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { ProgressBar } from "client/ui/components/ProgressBar";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { ARENA, type Role } from "shared/config/Arena";
import { levelPrice } from "shared/config/Economy";
import { getPet, MAX_EQUIPPED_PETS } from "shared/config/Pets";
import type { BattleView, FighterView } from "shared/data/PlayerState";
import { formatCompact } from "shared/utils/FormatNumber";

const skills: Record<Role, string> = {
	Warrior: "Shield", Mage: "Meteor", Archer: "Snipe", Support: "Heal",
};

function fighterCard(index: number, fighter: () => FighterView | undefined, amount: () => 1 | 5) {
	const wallet = PlayerDataStore.get<number>(["Shards"]);
	const auto = PlayerDataStore.get<number>(["Upgrades", "AutoSkills"]);
	const level = () => fighter()?.Level ?? 1;
	const price = () => levelPrice(level(), amount());
	const maxed = () => level() + amount() > ARENA.MaxLevel;
	const knockedOut = () => (fighter()?.Health ?? 0) <= 0;
	const ready = () => !knockedOut() && (fighter()?.Energy ?? 0) >= ARENA.ChargeTime;
	const name = () => getPet(fighter()?.PetId ?? "")?.Name ?? "";
	const manual = () => (auto() ?? 0) === 0;
	return create("Frame")({
		Name: "Fighter" + tostring(index + 1),
		Size: UDim2.fromOffset(150, 178),
		LayoutOrder: index,
		Visible: () => fighter() !== undefined,
		BackgroundColor3: Theme.colors.arenaInk,
		BackgroundTransparency: 0.06,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 19) }),
		[1]: create("UIStroke")({
			Thickness: Theme.sizes.stroke,
			Color: () => ready() ? Theme.colors.arenaGold : Theme.colors.outline,
		}),
		[2]: ArenaText({
			name: "Pet", text: () => name() + "  Lv." + level(), fontSize: 22,
			position: UDim2.fromOffset(7, 4), size: UDim2.fromOffset(136, 26),
		}),
		[3]: ArenaText({
			name: "Role", text: () => knockedOut() ? "K.O." : `${fighter()?.Role}  ${formatCompact(fighter()?.Dps ?? 0)} DPS`,
			color: Theme.colors.arenaMint, fontSize: 17,
			position: UDim2.fromOffset(7, 29), size: UDim2.fromOffset(136, 21),
		}),
		[4]: ProgressBar({
			fraction: () => (fighter()?.Health ?? 0) / (fighter()?.MaxHealth ?? 1),
			top: () => Theme.colors.arenaMint, bottom: () => Theme.gradients.green.Keypoints[1].Value,
			position: UDim2.fromOffset(10, 54), size: UDim2.fromOffset(130, 12),
		}),
		[5]: FeatureButton({
			name: "Cast", sound: false, textSize: 18,
			size: UDim2.fromOffset(130, 33), position: UDim2.fromOffset(10, 77),
			gradient: () => ready() ? Theme.gradients.arenaRoll : Theme.gradients.blue,
			text: () => {
				const skill = skills[fighter()?.Role ?? "Warrior"];
				if (knockedOut()) return "K.O.";
				if (!manual()) return "Auto " + skill;
				return ready() ? "Use " + skill : `${skill}  ${math.ceil(ARENA.ChargeTime - (fighter()?.Energy ?? 0))}s`;
			},
			onClick: () => {
				const pet = fighter();
				if (pet && ready() && manual()) ArenaController.cast(pet.Id);
			},
		}),
		[6]: ProgressBar({
			fraction: () => (fighter()?.Energy ?? 0) / ARENA.ChargeTime,
			top: () => Theme.colors.arenaGold, bottom: () => Theme.gradients.arenaRoll.Keypoints[1].Value,
			position: UDim2.fromOffset(12, 118), size: UDim2.fromOffset(126, 6),
		}),
		[7]: FeatureButton({
			name: "Train", sound: false, textSize: 17, gradient: Theme.gradients.green,
			icon: Assets.baseCurrency, iconSize: 20,
			text: () => maxed() ? (level() === ARENA.MaxLevel ? "Max level" : "Use +1") : `+${amount()}   ${formatCompact(price())}`,
			disabled: () => maxed() || (wallet() ?? 0) < price(),
			size: UDim2.fromOffset(130, 33), position: UDim2.fromOffset(10, 134),
			onClick: () => {
				const pet = fighter();
				if (pet) ArenaController.train(pet.Id, amount());
			},
		}),
	});
}

export function ArenaTeam(battle: () => BattleView | undefined, amount: () => 1 | 5) {
	const cards: Record<number, Instance> = {};
	for (let i = 0; i < MAX_EQUIPPED_PETS; i++) {
		cards[i + 1] = fighterCard(i, () => battle()?.Team[i], amount);
	}
	return create("Frame")({
		Name: "Team",
		Visible: () => battle()?.Defeat === "",
		AnchorPoint: new Vector2(0.5, 1),
		Position: new UDim2(0.5, 0, 1, -204),
		Size: UDim2.fromOffset(1300, 178),
		BackgroundTransparency: 1,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			SortOrder: Enum.SortOrder.LayoutOrder,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			Padding: new UDim(0, 10),
		}),
		...cards,
	});
}
