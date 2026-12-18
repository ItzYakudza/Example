import { cleanup, create, source } from "@rbxts/vide";
import { Connector } from "shared/Connector";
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
	const lifecycle = new Connector();
	cleanup(() => lifecycle.dispose());
	const status = source("");
	const statusColor = source(COLOR_OK);
	let busy = false;

	const box = create("TextBox")({
		Name: "CodeInput",
		Size: new UDim2(1, 0, 0, 72),
		Position: UDim2.fromOffset(0, 0),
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
		lifecycle.spawn(() => {
			const result = CodesController.redeem(box.Text);
			status(result.Message);
			statusColor(result.Success ? COLOR_OK : COLOR_ERROR);
			if (result.Success) box.Text = "";
			busy = false;
		});
	};

	return Window({
		name: "CodesPanel",
		title: "ARENA CODES",
		size: UDim2.fromOffset(640, 336),
		visible: UiStore.isOpen("codes"),
		onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("codes"),
		children: [
			box,

			SimButton({
				name: "Redeem",
				text: "REDEEM",
				size: new UDim2(1, 0, 0, 68),
				position: UDim2.fromOffset(0, 84),
				anchorPoint: new Vector2(0, 0),
				color: Color3.fromRGB(70, 200, 100),
				textSize: 34,
				onClick: () => submit(),
			}),

			create("TextLabel")({
				Name: "Status",
				Size: new UDim2(1, 0, 0, 40),
				Position: UDim2.fromOffset(0, 164),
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
