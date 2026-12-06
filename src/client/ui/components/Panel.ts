import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface PanelProps {
	title?: string | (() => string);
	size?: UDim2 | (() => UDim2);
	position?: UDim2 | (() => UDim2);
	backgroundColor?: Color3 | (() => Color3);
	/** Child instances (parented under Content) */
	children?: Instance[];
	layoutOrder?: number;
}

/**
 * Primitive panel with optional title bar.
 */
export function Panel(props: PanelProps) {
	const hasTitle = props.title !== undefined;

	const contentChildren: Record<number, Instance> = {
		[0]: create("UIListLayout")({
			Padding: new UDim(0, 10),
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		[1]: create("UIPadding")({
			PaddingTop: new UDim(0, Theme.sizes.padding),
			PaddingBottom: new UDim(0, Theme.sizes.padding),
			PaddingLeft: new UDim(0, Theme.sizes.padding),
			PaddingRight: new UDim(0, Theme.sizes.padding),
		}),
	};

	if (props.children) {
		let i = 2;
		for (const child of props.children) {
			contentChildren[i] = child;
			i++;
		}
	}

	const content = create("Frame")({
		Name: "Content",
		Size: hasTitle ? new UDim2(1, 0, 1, -36) : UDim2.fromScale(1, 1),
		Position: hasTitle ? UDim2.fromOffset(0, 36) : undefined,
		BackgroundTransparency: 1,
		...contentChildren,
	});

	const rootChildren: Record<number, Instance> = {
		[0]: create("UICorner")({
			CornerRadius: new UDim(0, Theme.sizes.cornerPanel),
		}),
	};

	let childIndex = 1;
	if (hasTitle) {
		rootChildren[childIndex] = create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, 0, 0, 36),
			BackgroundColor3: Theme.colors.backgroundAlt,
			BorderSizePixel: 0,
			Text: props.title,
			TextColor3: Theme.colors.title,
			FontFace: Theme.fonts.bold,
			TextSize: Theme.sizes.title,
			TextXAlignment: Enum.TextXAlignment.Left,
			[0]: create("UICorner")({
				CornerRadius: new UDim(0, Theme.sizes.cornerPanel),
			}),
			[1]: create("UIPadding")({
				PaddingLeft: new UDim(0, 14),
			}),
		});
		childIndex++;
	}
	rootChildren[childIndex] = content;

	return create("Frame")({
		Name: "Panel",
		Size: props.size ?? UDim2.fromOffset(280, 180),
		Position: props.position,
		BackgroundColor3: props.backgroundColor ?? Theme.colors.background,
		BorderSizePixel: 0,
		LayoutOrder: props.layoutOrder,
		...rootChildren,
	});
}
