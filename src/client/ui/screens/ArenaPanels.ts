import { create, derive } from "@rbxts/vide";
import { ArenaController } from "client/controllers/ArenaController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { UiStore } from "client/ui/stores/UiStore";
import { ArenaText } from "client/ui/components/ArenaText";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Window } from "client/ui/components/Window";
import { Theme } from "client/ui/theme/Theme";
import { useClock } from "client/ui/utils/clock";
import { ARENA, PLAYTIME_DROPS, POTIONS, petRole } from "shared/config/Arena";
import { PETS, type PetVariant } from "shared/config/Pets";
import { petStackId } from "shared/data/PetStacks";
import type { PotionCounts, PlayerData } from "shared/data/PlayerData";
import { formatUnits } from "shared/utils/FormatTime";

export function SuppliesPanel() {
	const open = UiStore.isOpen("supplies");
	const stock = PlayerDataStore.getWhen<PotionCounts>(open, ["Potions"]);
	const active = PlayerDataStore.getWhen<PotionCounts>(open, ["BoostUntil"]);
	const rewards = PlayerDataStore.getWhen<PlayerData["PlaytimeRewards"]>(open, ["PlaytimeRewards"]);
	const serverLuck = PlayerStateStore.get<number>("ServerLuckUntil");
	const clock = useClock(open);
	const luckPercent = math.round((ARENA.ServerLuckFactor - 1) * 100);
	const schedule = PLAYTIME_DROPS.map(drop => tostring(drop.Minutes)).join(" / ");
	const cards = POTIONS.map((kind, index) => {
		const amount = () => stock()?.[kind] ?? 0;
		const left = () => math.max(0, (active()?.[kind] ?? 0) - clock());
		return create("Frame")({
			Name: kind,
			Position: UDim2.fromOffset(10 + index * 246, 60),
			Size: UDim2.fromOffset(226, 194),
			BackgroundColor3: Theme.colors.arenaInk,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cardCorner) }),
			[1]: ArenaText({
				name: "Effect", text: "2x " + kind, fontSize: 31, color: Theme.colors.arenaGold,
				size: UDim2.fromOffset(226, 46), position: UDim2.fromOffset(0, 15),
			}),
			[2]: ArenaText({
				name: "Expiry", text: () => left() > 0 ? formatUnits(left(), true) : "Inactive", fontSize: 22,
				size: UDim2.fromOffset(226, 38), position: UDim2.fromOffset(0, 64),
			}),
			[3]: FeatureButton({
				name: "Drink", sound: false, text: () => "Use   ×" + amount(), textSize: 26, gradient: Theme.gradients.green,
				size: UDim2.fromOffset(184, 60), position: UDim2.fromOffset(21, 112),
				disabled: () => amount() <= 0, onClick: () => ArenaController.drink(kind),
			}),
		});
	});
	return Window({
		name: "SuppliesPanel", title: "BOOSTS", size: UDim2.fromOffset(800, 550),
		visible: open, onClose: () => UiStore.close(), instantClose: UiStore.isInstantClosing("supplies"),
		children: [
			ArenaText({
				name: "Duration", text: `Each potion adds ${ARENA.PotionTime / 60} minutes. Timers continue while offline.`, fontSize: 23,
				size: UDim2.fromOffset(752, 38), position: UDim2.fromOffset(0, 0),
			}),
			...cards,
			ArenaText({
				name: "Playtime", fontSize: 26, color: Theme.colors.arenaMint,
				size: UDim2.fromOffset(752, 40), position: UDim2.fromOffset(0, 278),
				text: () => {
					const state = rewards();
					const upcoming = PLAYTIME_DROPS[state?.Claimed ?? 0];
					return upcoming ? "Next " + upcoming.Kind + " potion in " + formatUnits(math.max(0, upcoming.Minutes * 60 - (state?.Seconds ?? 0)), true)
						: "All playtime potions collected today!";
				},
			}),
			ArenaText({
				name: "Schedule", text: `Free drops at ${schedule} minutes each day`, fontSize: 21,
				size: UDim2.fromOffset(752, 38), position: UDim2.fromOffset(0, 322),
			}),
			ArenaText({
				name: "ServerLuck", fontSize: 23, color: Theme.colors.arenaGold,
				size: UDim2.fromOffset(752, 42), position: UDim2.fromOffset(0, 376),
				text: () => (serverLuck() ?? 0) > clock() ? `Server Luck +${luckPercent}%   •   ` + formatUnits((serverLuck() ?? 0) - clock(), true)
					: `Every ${ARENA.ServerLuckEvery} rebirths grant everyone +${luckPercent}% Luck for ${ARENA.LuckSeconds / 60} minutes.`,
			}),
		],
	});
}

export function CollectionPanel() {
	const open = UiStore.isOpen("collection");
	const index = derive(PlayerDataStore.getWhen<PlayerData["Collection"]>(open, ["Collection"]));
	const variants: PetVariant[] = ["Normal", "Gold", "Rainbow"];
	const count = () => {
		let found = 0;
		for (const [, seen] of pairs(index() ?? {})) if (seen) found++;
		return found;
	};
	const list = create("ScrollingFrame")({
		Name: "Bestiary", Position: UDim2.fromOffset(0, 94), Size: new UDim2(1, 0, 1, -104),
		CanvasSize: UDim2.fromOffset(0, 0), AutomaticCanvasSize: Enum.AutomaticSize.Y,
		ScrollingDirection: Enum.ScrollingDirection.Y, ScrollBarThickness: 7, BackgroundTransparency: 1,
		[0]: create("UIListLayout")({ Padding: new UDim(0, 6), SortOrder: Enum.SortOrder.LayoutOrder }),
	});
	PETS.forEach((pet, order) => {
		const row = create("Frame")({
			Name: pet.Id, Size: new UDim2(1, -14, 0, 54), LayoutOrder: order,
			BackgroundColor3: Theme.colors.arenaInk, BackgroundTransparency: 0.1,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerPanel) }),
			[1]: ArenaText({
				name: "Species", text: pet.Name + "  •  " + petRole(pet.Id), fontSize: 22,
				size: UDim2.fromOffset(346, 48), position: UDim2.fromOffset(14, 3), align: Enum.TextXAlignment.Left,
			}),
		});
		for (let i = 0; i < 6; i++) {
			const key = petStackId({ PetId: pet.Id, Variant: variants[i % 3], Shiny: i >= 3 });
			ArenaText({
				name: key, text: () => index()?.[key] ? "✓" : "–", fontSize: 26,
				position: UDim2.fromOffset(370 + i * 84, 5), size: UDim2.fromOffset(80, 44),
				color: () => index()?.[key] ? Theme.colors.arenaMint : Color3.fromRGB(116, 131, 167),
			}).Parent = row;
		}
		row.Parent = list;
	});
	return Window({
		name: "Index", title: "PET INDEX", size: UDim2.fromOffset(960, 720),
		visible: open, onClose: () => UiStore.close(), instantClose: UiStore.isInstantClosing("collection"),
		children: [
			ArenaText({
				name: "Bonus", text: () => `${count()} / ${PETS.size() * 6} discovered    •    +${count() * ARENA.IndexBonus * 100}% team damage`,
				fontSize: 28, size: UDim2.fromOffset(912, 38), position: UDim2.fromOffset(0, 0), color: Theme.colors.arenaGold,
			}),
			ArenaText({
				name: "ShinyKey", text: `★ Shiny     •     +${ARENA.IndexBonus * 100}% per discovery`, fontSize: 19,
				size: UDim2.fromOffset(354, 36), position: UDim2.fromOffset(0, 49),
			}),
			...["Base", "Gold", "Rainbow", "★ Base", "★ Gold", "★ Rainbow"].map((text, i) => ArenaText({
				name: "Variant", text, fontSize: 18, size: UDim2.fromOffset(80, 36), position: UDim2.fromOffset(370 + i * 84, 49),
			})),
			list,
		],
	});
}
