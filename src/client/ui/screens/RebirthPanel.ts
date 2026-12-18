import { create } from "@rbxts/vide";
import { RebirthController } from "client/controllers/RebirthController";
import { PurchaseController } from "client/controllers/PurchaseController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Window } from "client/ui/components/Window";
import { ArenaText } from "client/ui/components/ArenaText";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { ProgressBar } from "client/ui/components/ProgressBar";
import { Theme } from "client/ui/theme/Theme";
import { arenaGems, targetWave } from "shared/config/Economy";
import { TOKEN_PERKS } from "shared/config/Monetization";
import { formatCompact } from "shared/utils/FormatNumber";
import type { PassRecord } from "shared/data/PlayerData";

export function RebirthPanel() {
	const open = UiStore.isOpen("rebirth");
	const rank = PlayerDataStore.getWhen<number>(open, ["Rebirths"]);
	const best = PlayerDataStore.getWhen<number>(open, ["RunBest"]);
	const tokens = PlayerDataStore.getWhen<number>(open, ["Tokens"]);
	const boost = PlayerDataStore.getWhen<number>(open, ["Upgrades", "GemBoost"]);
	const auto = PlayerDataStore.getWhen<boolean>(open, ["AutoRebirth"]);
	const perks = PlayerDataStore.getWhen<Record<string, PassRecord>>(open, ["GamePasses"]);
	const goal = () => targetWave(rank() ?? 0);
	const reward = () => arenaGems(rank() ?? 0, boost() ?? 0, perks()?.VIP?.Owned === true);
	const canRebirth = () => (best() ?? 0) >= goal();
	const buttons = TOKEN_PERKS.map((perk, i) => {
		const owned = () => perks()?.[perk.Id]?.Owned === true;
		const affordable = () => (tokens() ?? 0) >= perk.Cost;
		return FeatureButton({
			name: perk.Id, sound: false,
			size: UDim2.fromOffset(237, 64),
			position: UDim2.fromOffset(12 + (i % 3) * 253, 350 + math.floor(i / 3) * 82),
			textSize: 21,
			gradient: () => owned() ? Theme.gradients.green : Theme.gradients.blue,
			text: () => owned() ? perk.Id === "AutoRebirth" ? "Auto Rebirth " + (auto() ? "ON" : "OFF") : perk.Name + " ✓"
				: perk.Name + "  •  " + perk.Cost + " T",
			disabled: () => !owned() && !affordable(),
			onClick: () => {
				if (!owned()) PurchaseController.unlockPerk(perk.Id);
				else if (perk.Id === "AutoRebirth") RebirthController.setAutoRebirth(!auto());
			},
		});
	});
	return Window({
		name: "RebirthPanel",
		title: "REBIRTH",
		size: UDim2.fromOffset(816, 626),
		visible: open,
		onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("rebirth"),
		children: [
			ArenaText({
				name: "Goal", size: UDim2.fromOffset(768, 42), position: UDim2.fromOffset(0, 0), fontSize: 32,
				text: () => canRebirth() ? "Ready for rebirth!" : "Clear wave " + goal() + " to rebirth",
			}),
			ProgressBar({
				fraction: () => (best() ?? 0) / goal(),
				top: () => Theme.colors.arenaMint, bottom: () => Color3.fromRGB(25, 167, 193),
				size: UDim2.fromOffset(684, 36), position: UDim2.fromOffset(42, 56),
				text: () => `${best() ?? 0} / ${goal()} waves`, textSize: 24,
			}),
			ArenaText({
				name: "Keep", size: UDim2.fromOffset(768, 38), position: UDim2.fromOffset(0, 106), fontSize: 23,
				text: "Reset waves, Shards and pet levels. Keep pets, variants, boosts and tree.",
			}),
			FeatureButton({
				name: "Rebirth1", sound: false, size: UDim2.fromOffset(614, 78), position: UDim2.fromOffset(77, 158),
				gradient: Theme.gradients.green, disabled: () => !canRebirth(),
				text: () => `REBIRTH    +${formatCompact(reward())} Gems    +1 Token`, textSize: 32,
				onClick: () => {
					if (!canRebirth()) return;
					RebirthController.fireRebirth(1);
					UiStore.close();
				},
			}),
			ArenaText({
				name: "Perks", size: UDim2.fromOffset(768, 40), position: UDim2.fromOffset(0, 264), fontSize: 29,
				text: () => `Permanent perks    •    ${tokens() ?? 0} Tokens`, color: Theme.colors.arenaGold,
			}),
			ArenaText({
				name: "Hint", size: UDim2.fromOffset(768, 29), position: UDim2.fromOffset(0, 304), fontSize: 19,
				text: "Spend Tokens earned in battle. Tap Auto Rebirth again to switch it on or off.",
			}),
			...buttons,
		],
	});
}
