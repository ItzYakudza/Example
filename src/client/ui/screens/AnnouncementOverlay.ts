import { tween } from "client/ui/utils/tween";
import { cleanup, create, source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { Theme } from "client/ui/theme/Theme";
import { Connector } from "shared/Connector";

interface AnnouncementSlot {
	admin: ReturnType<typeof source<string | undefined>>;
	message: ReturnType<typeof source<string | undefined>>;
	visible: ReturnType<typeof source<boolean | undefined>>;
	sequence: number;
	scale: () => number;
}

export function AnnouncementOverlay() {
	const slots: AnnouncementSlot[] = [];
	const children: Record<number, Instance> = {
		[0]: create("UIListLayout")({
			SortOrder: Enum.SortOrder.LayoutOrder,
			Padding: new UDim(0, 9),
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
		}),
	};

	for (let index = 0; index < 3; index++) {
		const admin = source<string | undefined>("");
		const message = source<string | undefined>("");
		const visible = source<boolean | undefined>(false);
		const [animatedScale] = tween(() => visible() === true ? 1 : 0, 0.16);
		const slot: AnnouncementSlot = {
			admin,
			message,
			visible,
			sequence: 0,
			scale: () => math.max(0, animatedScale()),
		};
		slots.push(slot);

		children[index + 1] = create("Frame")({
			Name: `Announcement${index + 1}`,
			Size: UDim2.fromOffset(650, 82),
			BackgroundColor3: Color3.fromRGB(25, 28, 48),
			BackgroundTransparency: () => 1 - slot.scale() * 0.92,
			BorderSizePixel: 0,
			Visible: () => slot.scale() > 0.01,
			LayoutOrder: index,
			[0]: create("UIScale")({ Scale: slot.scale }),
			[1]: create("UICorner")({ CornerRadius: new UDim(0, 14) }),
			[2]: create("UIStroke")({
				Color: Color3.fromRGB(10, 12, 25),
				Thickness: 4,
				Transparency: () => 1 - slot.scale(),
			}),
			[3]: create("UIGradient")({
				Color: new ColorSequence(Color3.fromRGB(67, 75, 125), Color3.fromRGB(29, 33, 61)),
				Rotation: 90,
			}),
			[4]: create("TextLabel")({
				Name: "AdminName",
				Size: new UDim2(1, -28, 0, 24),
				Position: UDim2.fromOffset(14, 4),
				BackgroundTransparency: 1,
				Text: () => slot.admin() ?? "",
				TextColor3: Color3.fromRGB(255, 215, 105),
				TextTransparency: () => 1 - slot.scale(),
				TextSize: 18,
				FontFace: Theme.fonts.display,
				TextXAlignment: Enum.TextXAlignment.Left,
				TextTruncate: Enum.TextTruncate.AtEnd,
			}),
			[5]: create("TextLabel")({
				Name: "AnnouncementText",
				Size: new UDim2(1, -28, 0, 48),
				Position: UDim2.fromOffset(14, 29),
				BackgroundTransparency: 1,
				Text: () => slot.message() ?? "",
				TextColor3: Color3.fromRGB(245, 247, 255),
				TextTransparency: () => 1 - slot.scale(),
				TextSize: 17,
				FontFace: Theme.fonts.bold,
				TextWrapped: true,
				TextXAlignment: Enum.TextXAlignment.Left,
				TextYAlignment: Enum.TextYAlignment.Center,
			}),
		});
	}

	let nextSlot = 0;
	const lifecycle = new Connector();
	const slotTimers = new Map<number, () => void>();
	const connection = Network.onClient("Announce", (adminName, message) => {
		const slot = slots[nextSlot];
		nextSlot = (nextSlot + 1) % slots.size();
		slotTimers.get(nextSlot === 0 ? slots.size() - 1 : nextSlot - 1)?.();
		slot.sequence++;
		const sequence = slot.sequence;
		slot.admin(adminName);
		slot.message(message);
		slot.visible(true);
		const slotIndex = nextSlot === 0 ? slots.size() - 1 : nextSlot - 1;
		slotTimers.set(slotIndex, lifecycle.delay(4, () => {
			slotTimers.delete(slotIndex);
			if (slot.sequence === sequence) slot.visible(false);
		}));
	});
	cleanup(() => {
		connection.Disconnect();
		lifecycle.dispose();
		slotTimers.clear();
	});

	return create("Frame")({
		Name: "AnnouncementOverlay",
		Size: UDim2.fromOffset(680, 290),
		Position: new UDim2(0.5, 0, 0, 18),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		...children,
	});
}
