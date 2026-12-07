import { cleanup } from "@rbxts/vide";
import { EventsController } from "client/controllers/EventsController";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { Effects } from "client/ui/effects/Effects";
import { TOP_BAR_ANCHORS } from "client/ui/screens/TopBar";
import { Assets } from "client/ui/theme/Assets";
import { clickAreaShift } from "client/ui/utils/ClickAreaPosition";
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
			Effects.clickImpact(new UDim2(0.5, shift.X, 1, 22 + shift.Y));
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

	// Крит-клик: большая красная надпись над кнопкой.
	// priority=true, чтобы она не терялась в потоке обычных «+N» при быстрых кликах.
	const disconnectCrit = EventsController.onCrit.connect((amount) => {
		const shift = clickAreaShift();
		Effects.floatText(
			`CRIT! +${formatCompact(amount)}`,
			new UDim2(0.5, shift.X, 1, -370 + shift.Y),
			Color3.fromRGB(255, 90, 90),
			60,
			true,
		);
	});

	cleanup(() => {
		disconnect();
		disconnectCrit();
	});
}
