import { ReplicatedStorage } from "@rbxts/services";
import { create, source } from "@rbxts/vide";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { showConfirm } from "client/ui/modals/Modals";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { Network } from "shared/network/Network";

/** Панель сброса данных. */
export function ResetDataPanel() {
	const status = source("");
	const statusColor = source(Color3.fromRGB(255, 110, 110));
	let busy = false;

	const reset = () => {
		if (busy) return;

		// Необратимое действие — только через явное подтверждение
		showConfirm(
			"RESET EVERYTHING?",
			"This permanently deletes all your progress: clicks, gems, rebirths and upgrades. There is no undo.",
			(accepted) => {
				if (!accepted || busy) return;
				busy = true;

				status("Resetting...");
				statusColor(Color3.fromRGB(255, 200, 80));

				Network.fireServer("ResetData");

				task.delay(0.6, () => {
					status("Data has been reset");
					statusColor(Color3.fromRGB(110, 235, 130));
					busy = false;
				});
			},
			"YES, RESET",
		);
	};

	return Window({
		name: "ResetDataPanel",
		title: "RESET DATA",
		size: UDim2.fromOffset(520, 280),
		visible: UiStore.isOpen("resetdata"),
		onClose: () => UiStore.close(),
		children: [
			create("TextLabel")({
				Name: "Warning",
				Size: new UDim2(1, 0, 0, 70),
				LayoutOrder: 1,
				BackgroundTransparency: 1,
				Text: "This will permanently delete\nall your progress!",
				TextSize: 26,
				TextWrapped: true,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 140, 140),
			}),

			SimButton({
				name: "ResetButton",
				layoutOrder: 2,
				text: "RESET DATA",
				size: new UDim2(1, 0, 0, 68),
				color: Color3.fromRGB(220, 60, 70),
				textSize: 32,
				onClick: () => reset(),
			}),

			create("TextLabel")({
				Name: "Status",
				Size: new UDim2(1, 0, 0, 36),
				LayoutOrder: 3,
				BackgroundTransparency: 1,
				Text: status,
				TextSize: 22,
				FontFace: Theme.fonts.bold,
				TextColor3: statusColor,
			}),
		],
	});
}
