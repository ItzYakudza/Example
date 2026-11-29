import { create } from "@rbxts/vide";
import { IconButton } from "client/ui/components/IconButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { MAX_REBIRTHS, rebirthCost } from "shared/config/Economy";

/** Кнопки Rebirth и Stats слева. На Rebirth горит «!», когда можно сделать хотя бы один реберт. */
export function Hud() {
	const clicks = PlayerDataStore.get<number>(["Clicks"]);
	const rebirths = PlayerDataStore.get<number>(["Rebirths"]);

	const canRebirth = () => {
		const done = rebirths() ?? 0;
		return done < MAX_REBIRTHS && (clicks() ?? 0) >= rebirthCost(done);
	};

	return create("Frame")({
		Name: "Hud",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		[0]: create("Frame")({
			Name: "SideButtons",
			Size: UDim2.fromOffset(120, 280),
			Position: new UDim2(0, 32, 0.5, 0),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,

			[0]: create("UIListLayout")({
				Padding: new UDim(0, 16),
				SortOrder: Enum.SortOrder.LayoutOrder,
				VerticalAlignment: Enum.VerticalAlignment.Center,
			}),

			[1]: IconButton({
				name: "RebirthButton",
				image: Assets.rebirth,
				label: "Rebirth",
				layoutOrder: 1,
				badge: canRebirth,
				onClick: () => UiStore.toggle("rebirth"),
			}),
			[2]: IconButton({
				name: "StatsButton",
				image: Assets.stats,
				label: "Stats",
				layoutOrder: 2,
				onClick: () => UiStore.toggle("stats"),
			}),
		}),
	});
}
