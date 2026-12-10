import { cleanup } from "@rbxts/vide";
import { EventsController } from "client/controllers/EventsController";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { Effects } from "client/ui/effects/Effects";
import { TOP_BAR_ANCHORS } from "client/ui/screens/TopBar";
import { Assets } from "client/ui/theme/Assets";
import { clickAreaPosition } from "client/ui/utils/ClickAreaPosition";
import { formatCompact } from "shared/utils/FormatNumber";

let lastManualClickPosition = new Vector2(0, 0);
const popupRandom = new Random();

/** Сохранить экранную точку последнего ручного нажатия. */
export function setManualClickPosition(position: Vector2) {
	lastManualClickPosition = position;
}

/**
 * Реакция интерфейса на данные: «+клики» над кнопкой, «+гемы» у плашки,
 * большой баннер, вспышка и дождь гемов при реберте.
 * Вызывать один раз из App (внутри Vide-scope).
 */
export function connectFeedback() {
	let autoPopupLeft = true;
	const disconnect = PlayerDataController.onChanged.connect((_data, action) => {
		if (action.Type !== "Set") return;

		const delta = action.Delta;
		if (delta === undefined || delta <= 0) return;

		const key = action.Path[0];

		if (key === "Gems") {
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
		const value = `${crit ? '<font color="#FF5555">CRIT!</font> ' : ""}+${formatCompact(amount)}`;
		if (auto) {
			const button = clickAreaPosition();
			const side = autoPopupLeft ? -1 : 1;
			autoPopupLeft = !autoPopupLeft;
			// Keep auto feedback well clear of the click button, but vary each spawn.
			const horizontalOffset = popupRandom.NextNumber(400, 520);
			const verticalOffset = popupRandom.NextNumber(-110, -30);
			const ripplePosition = new UDim2(
				button.X.Scale,
				button.X.Offset + side * horizontalOffset,
				button.Y.Scale,
				button.Y.Offset + verticalOffset,
			);
			Effects.clickRipple(ripplePosition);
			Effects.clickPopup(value, new UDim2(ripplePosition.X.Scale, ripplePosition.X.Offset, ripplePosition.Y.Scale, ripplePosition.Y.Offset - 58));
			return;
		}
		const angle = popupRandom.NextNumber(0, math.pi * 2);
		const distance = popupRandom.NextNumber(52, 104);
		const popupScreenPosition = lastManualClickPosition.add(
			new Vector2(math.cos(angle) * distance, math.sin(angle) * distance),
		);
		Effects.clickPopup(value, Effects.screenPosition(popupScreenPosition));
	});

	cleanup(() => {
		disconnect();
		disconnectClickPopups();
	});
}
