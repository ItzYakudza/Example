import { cleanup, create, source } from "@rbxts/vide";
import { EventsController, GlobalEventState } from "client/controllers/EventsController";
import { Theme } from "client/ui/theme/Theme";
import { usePulse } from "client/ui/utils/pulse";
import { formatTime } from "shared/utils/FormatTime";

/** Золотая плашка с обратным отсчётом, пока на сервере идёт глобальное событие (Golden Hour). */
export function EventBanner() {
	const state = source<GlobalEventState | undefined>(EventsController.getEvent());
	const now = source(os.clock());

	const disconnect = EventsController.onGlobalEvent.connect((next) => state(next));

	// Раз в четверть секунды обновляем «сейчас», чтобы пересчитывался отсчёт
	let alive = true;
	task.spawn(() => {
		while (alive) {
			now(os.clock());
			task.wait(0.25);
		}
	});

	cleanup(() => {
		alive = false;
		disconnect();
	});

	const remaining = () => {
		const current = state();
		return current !== undefined ? math.max(0, current.EndsAt - now()) : 0;
	};
	const breathing = usePulse(3, 0.025);

	return create("Frame")({
		Name: "EventBanner",
		Size: UDim2.fromOffset(500, 64),
		Position: new UDim2(0.5, 0, 0, 148),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		Visible: () => remaining() > 0,

		[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(90, 50, 0),
			Thickness: 5,
		}),
		[2]: create("UIGradient")({
			Color: new ColorSequence(Color3.fromRGB(255, 236, 120), Color3.fromRGB(255, 150, 30)),
			Rotation: 90,
		}),
		[3]: create("UIScale")({ Scale: breathing }),

		[4]: create("TextLabel")({
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Text: () => {
				const current = state();
				if (current === undefined) return "";
				const time = formatTime(remaining(), { style: "units", trimLeadingZeros: true });
				return `${current.Name}  x${current.Multiplier}   ${time}`;
			},
			TextSize: 30,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(90, 50, 0),
				Thickness: 4,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	});
}
