import { cleanup } from "@rbxts/vide";
import { EventsController } from "client/controllers/EventsController";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { Effects } from "client/ui/effects/Effects";
import { Notifications } from "client/ui/notifications/Notifications";
import { TOP_BAR_ANCHORS } from "client/ui/screens/TopBar";
import { Assets } from "client/ui/theme/Assets";
import { clickAreaShift } from "client/ui/utils/ClickAreaPosition";
import { ACHIEVEMENTS } from "shared/config/Achievements";
import { rebirthBatchGems } from "shared/config/Economy";
import { getUpgradeLevel } from "shared/config/Upgrades";
import { formatCompact } from "shared/utils/FormatNumber";

/**
 * Реакция интерфейса на данные: «+клики» над кнопкой, «+гемы» у плашки,
 * большой баннер, вспышка и дождь гемов при реберте.
 * Вызывать один раз из App (внутри Vide-scope).
 */
export function connectFeedback() {
	const disconnect = PlayerDataController.onChanged.connect((data, action) => {
		if (action.Type !== "Set") return;

		// Новая ачивка: сервер ставит Achievements[id] = true
		if (action.Path[0] === "Achievements" && action.Path.size() === 2 && action.Value === true) {
			for (const def of ACHIEVEMENTS) {
				if (def.Id === action.Path[1]) {
					Notifications.push({
						Title: "ACHIEVEMENT!",
						Text: `${def.Name}  +${def.Gems} gems`,
						Icon: Assets.gem,
						Color: Color3.fromRGB(255, 215, 80),
					});
				}
			}
			return;
		}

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
			const before = typeIs(action.OldValue, "number") ? action.OldValue : 0;
			const gems = rebirthBatchGems(before, delta, getUpgradeLevel(data, "GemBoost"));

			Effects.flash();
			Notifications.push({
				Title: `REBIRTH x${formatCompact(delta)}!`,
				Text: `+${formatCompact(gems)} gems`,
				Icon: Assets.gem,
				Color: Color3.fromRGB(190, 120, 255),
			});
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
