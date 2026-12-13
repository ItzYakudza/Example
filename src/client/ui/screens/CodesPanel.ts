import { create, source } from "@rbxts/vide";
import { CodesController } from "client/controllers/CodesController";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { formatCompact } from "shared/utils/FormatNumber";

const COLOR_OK = Color3.fromRGB(110, 235, 130);
const COLOR_ERROR = Color3.fromRGB(255, 110, 110);

/** Ввод промокода. Награды и проверку делает сервер, клиент только показывает ответ. */
export function CodesPanel() {
	const status = source("");
	const statusColor = source(COLOR_OK);
	let busy = false;

	const box = create("TextBox")({
		Name: "CodeInput",
		Size: new UDim2(1, 0, 0, 72),
		LayoutOrder: 1,
		BackgroundColor3: Color3.fromRGB(20, 22, 44),
		Text: "",
		PlaceholderText: "Enter code",
		PlaceholderColor3: Color3.fromRGB(130, 135, 170),
		TextColor3: Color3.fromRGB(255, 255, 255),
		TextSize: 32,
		FontFace: Theme.fonts.display,
		ClearTextOnFocus: false,

		FocusLost: (enterPressed) => {
			if (enterPressed) submit();
		},

		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.inputCorner) }),
		[1]: create("UIStroke")({
			Color: Theme.colors.outline,
			Thickness: 4,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
	});

	const submit = () => {
		if (busy) return;
		busy = true;

		// Ответ сервера приходит с задержкой: ждём в отдельном потоке
		task.spawn(() => {
			const result = CodesController.redeem(box.Text);
			status(result.Message);
			statusColor(result.Success ? COLOR_OK : COLOR_ERROR);
			if (result.Success) box.Text = "";
			busy = false;
		});
	};

	return Window({
		name: "CodesPanel",
		title: "CODES",
		size: UDim2.fromOffset(640, 400),
		visible: UiStore.isOpen("codes"),
		onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("codes"),
		children: [
			create("UIListLayout")({
				Padding: new UDim(0, Theme.sizes.padding),
				SortOrder: Enum.SortOrder.LayoutOrder,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Top,
			}),
			box,

			SimButton({
				name: "Redeem",
				layoutOrder: 2,
				text: "REDEEM",
				size: new UDim2(1, 0, 0, 68),
				color: Color3.fromRGB(70, 200, 100),
				textSize: 34,
				onClick: () => submit(),
			}),

			create("TextLabel")({
				Name: "Status",
				Size: new UDim2(1, 0, 0, 40),
				LayoutOrder: 3,
				BackgroundTransparency: 1,
				Text: status,
				TextSize: 24,
				TextWrapped: true,
				FontFace: Theme.fonts.bold,
				TextColor3: statusColor,
			}),
		],
	});
}
