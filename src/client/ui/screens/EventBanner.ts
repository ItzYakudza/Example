import { cleanup, create, source } from "@rbxts/vide";
import { EventsController, GlobalEventState } from "client/controllers/EventsController";
import { Theme } from "client/ui/theme/Theme";
import { usePulse } from "client/ui/utils/pulse";
import { formatTime } from "shared/utils/FormatTime";

/** Золотая плашка с обратным отсчётом, пока на сервере идёт глобальное событие (Golden Hour). */
export function EventBanner() {
	// Три простых источника вместо одного source<... | undefined>: Vide-сеттер плохо дружит с undefined
	const initial = EventsController.getEvent();
	const eventName = source(initial !== undefined ? initial.Name : "");
	const eventMultiplier = source(initial !== undefined ? initial.Multiplier : 1);
	const endsAt = source(initial !== undefined ? initial.EndsAt : 0);
	const now = source(os.clock());

	const disconnect = EventsController.onGlobalEvent.connect((newState: GlobalEventState | undefined) => {
		if (newState !== undefined) {
			eventName(newState.Name);
			eventMultiplier(newState.Multiplier);
			endsAt(newState.EndsAt);
		} else {
			endsAt(0);
		}
	});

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

	const remaining = () => math.max(0, endsAt() - now());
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
				if (remaining() <= 0) return "";
				const time = formatTime(remaining(), { style: "units", trimLeadingZeros: true });
				return `${eventName()}  x${eventMultiplier()}   ${time}`;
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
