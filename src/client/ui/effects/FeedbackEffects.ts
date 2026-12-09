import { cleanup } from "@rbxts/vide";
import { EventsController } from "client/controllers/EventsController";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { Effects } from "client/ui/effects/Effects";
import { TOP_BAR_ANCHORS } from "client/ui/screens/TopBar";
import { Assets } from "client/ui/theme/Assets";
import { clickAreaPosition } from "client/ui/utils/ClickAreaPosition";
import { formatCompact } from "shared/utils/FormatNumber";

/**
 * Реакция интерфейса на данные: «+клики» над кнопкой, «+гемы» у плашки,
 * большой баннер, вспышка и дождь гемов при реберте.
 * Вызывать один раз из App (внутри Vide-scope).
 */
export function connectFeedback() {
	const disconnect = PlayerDataController.onChanged.connect((_data, action) => {
		if (action.Type !== "Set") return;

		const delta = action.Delta;
		if (delta === undefined || delta <= 0) return;

		const key = action.Path[0];

		if (key === "Clicks") {
			const shift = clickAreaShift();
			Effects.floatText(
				`+${formatCompact(delta)}`,
				new UDim2(0.5, shift.X + math.random(-70, 70), 1, -300 + shift.Y),
				Color3.fromRGB(255, 232, 110),
				38,
			);
		} else if (key === "Gems") {
			Effects.floatText(
				`+${formatCompact(delta)}`,
				new UDim2(TOP_BAR_ANCHORS.gems.X.Scale, TOP_BAR_ANCHORS.gems.X.Offset, 0, 170),
				Color3.fromRGB(130, 240, 255),
				36,
			);
		} else if (key === "Rebirths") {
			Effects.flash();
			Effects.burst(Assets.gem, new UDim2(0.5, 0, 0.5, -60), 16);
		}
	});


	// Manual clicks use a random point in the central play area; auto clicks flank the button.
	const disconnectClickPopups = EventsController.onClickPopup.connect((amount, auto, crit) => {
		const value = `+${formatCompact(amount)}`;
		if (auto) {
			const button = clickAreaPosition();
			const y = button.Y.Offset - 120;
			Effects.clickPopup(value, new UDim2(button.X.Scale, button.X.Offset - 145, button.Y.Scale, y));
			Effects.clickPopup(value, new UDim2(button.X.Scale, button.X.Offset + 145, button.Y.Scale, y));
			return;
		}
		const x = math.random(28, 72) / 100;
		const y = math.random(25, 66) / 100;
		Effects.clickPopup(value, UDim2.fromScale(x, y), crit);
	});

	cleanup(() => {
		disconnect();
		disconnectClickPopups();
	});
}
