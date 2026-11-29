import { create, source, cleanup } from "@rbxts/vide";
import { ClicksController } from "client/controllers/ClicksController";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { animateNumber } from "client/ui/utils/animateNumber";
import { Theme } from "client/ui/theme/Theme";
import { formatCompact } from "shared/utils/FormatNumber";

/**
 * Clicks UI: label rolls using real old/new click values for duration.
 * Listens to Init (snapshot) and Set (clicks / rewards).
 */
export function Clicks() {
	const display = source(0);
	let cancelAnim: (() => void) | undefined;

	const applyDisplay = (from: number, to: number, animate: boolean) => {
		cancelAnim?.();
		if (!animate || from === to) {
			display(to);
			return;
		}
		cancelAnim = animateNumber(from, to, (v) => display(v));
	};

	const disconnect = PlayerDataController.onChanged.connect((_data, action) => {
		// Snapshot / first load — show value immediately
		if (action.Type === "Init") {
			applyDisplay(display(), action.Data.Clicks, false);
			return;
		}

		if (action.Path[0] !== "Clicks") return;

		const newValue = typeIs(action.Value, "number") ? action.Value : display();
		const oldValue = typeIs(action.OldValue, "number") ? action.OldValue : display();

		applyDisplay(oldValue, newValue, true);
	});

	cleanup(() => {
		disconnect();
		cancelAnim?.();
	});

	// Already had snapshot before mount
	if (PlayerDataController.isReady()) {
		display(ClicksController.getClicks());
	}

	return create("Frame")({
		Name: "Clicks",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		[0]: create("Frame")({
			Name: "Panel",
			Size: UDim2.fromOffset(280, 160),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(30, 30, 38),
			BorderSizePixel: 0,

			[0]: create("UICorner")({
				CornerRadius: new UDim(0, 16),
			}),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(60, 60, 75),
				Thickness: 2,
			}),

			[2]: create("TextLabel")({
				Name: "ClicksLabel",
				Size: new UDim2(1, -24, 0, 48),
				Position: UDim2.fromOffset(12, 24),
				BackgroundTransparency: 1,
				Text: () => formatCompact(display()),
				TextSize: 36,
				FontFace: Theme.fonts.bold,
				TextColor3: Color3.fromRGB(255, 220, 90),
			}),

			[3]: create("TextLabel")({
				Name: "Hint",
				Size: new UDim2(1, -24, 0, 18),
				Position: UDim2.fromOffset(12, 70),
				BackgroundTransparency: 1,
				Text: "Clicks",
				TextSize: 14,
				FontFace: Theme.fonts.light,
				TextColor3: Color3.fromRGB(160, 160, 175),
			}),

			[4]: create("TextButton")({
				Name: "ClickButton",
				Size: new UDim2(1, -48, 0, 40),
				Position: new UDim2(0.5, 0, 1, -20),
				AnchorPoint: new Vector2(0.5, 1),
				BackgroundColor3: Color3.fromRGB(50, 130, 255),
				Text: "Click",
				TextSize: 18,
				FontFace: Theme.fonts.bold,
				TextColor3: Color3.fromRGB(255, 255, 255),
				AutoButtonColor: true,
				Activated: () => ClicksController.fireClick(),

				[0]: create("UICorner")({
					CornerRadius: new UDim(0, 10),
				}),
			}),
		}),
	});
}