import { create, source, spring } from "@rbxts/vide";
import { ClicksController } from "client/controllers/ClicksController";
import { Assets } from "client/ui/theme/Assets";
import { usePulse } from "client/ui/utils/pulse";

/** Нижняя часть: большая кнопка клика по центру (счётчик теперь в TopBar). */
export function Clicks() {
	// Нажатие и наведение
	const buttonTarget = source(1);
	const [buttonScale] = spring(buttonTarget, 0.1, 0.6);
	// Лёгкое «дыхание» в покое, чтобы кнопка казалась живой
	const idle = usePulse(2.2, 0.025);

	return create("Frame")({
		Name: "Clicks",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		[0]: create("Frame")({
			Name: "ClickArea",
			Size: UDim2.fromOffset(220, 220),
			Position: new UDim2(0.5, 0, 1, -40),
			AnchorPoint: new Vector2(0.5, 1),
			BackgroundTransparency: 1,

			[0]: create("UIScale")({
				Scale: () => buttonScale() * idle(),
			}),

			// Небольшая тень под кнопкой
			[1]: create("Frame")({
				Name: "Shadow",
				Size: UDim2.fromOffset(110, 14),
				Position: new UDim2(0.5, 0, 1, -2),
				AnchorPoint: new Vector2(0.5, 1),
				BackgroundColor3: Color3.fromRGB(0, 0, 0),
				BackgroundTransparency: 0.75,
				BorderSizePixel: 0,
				ZIndex: 1,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),

			[2]: create("ImageButton")({
				Name: "ClickButton",
				Size: UDim2.fromOffset(200, 200),
				Position: new UDim2(0.5, 0, 0, 0),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundTransparency: 1,
				Image: Assets.clickButton,
				ScaleType: Enum.ScaleType.Fit,
				AutoButtonColor: false,
				ZIndex: 2,

				Activated: () => ClicksController.fireClick(),
				MouseEnter: () => buttonTarget(1.08),
				MouseLeave: () => buttonTarget(1),
				MouseButton1Down: () => buttonTarget(0.9),
				MouseButton1Up: () => buttonTarget(1.08),
			}),
		}),
	});
}
