import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface ButtonProps {
	text: string | (() => string);
	onClick?: () => void;
	size?: UDim2 | (() => UDim2);
	position?: UDim2 | (() => UDim2);
	backgroundColor?: Color3 | (() => Color3);
	textColor?: Color3 | (() => Color3);
	layoutOrder?: number;
	disabled?: boolean | (() => boolean);
}

function readBool(value: boolean | (() => boolean) | undefined, fallback = false): boolean {
	if (value === undefined) return fallback;
	return typeIs(value, "function") ? (value as () => boolean)() : value;
}

function readColor(value: Color3 | (() => Color3) | undefined, fallback: Color3): Color3 {
	if (value === undefined) return fallback;
	return typeIs(value, "function") ? (value as () => Color3)() : value;
}

/**
 * Primitive button.
 * Props accept plain values or reactive getters (Vide sources).
 */
export function Button(props: ButtonProps) {
	const disabled = () => readBool(props.disabled);

	return create("TextButton")({
		Name: "Button",
		Size: props.size ?? UDim2.fromOffset(160, Theme.sizes.buttonHeight),
		Position: props.position,
		BackgroundColor3: () =>
			disabled()
				? Theme.colors.primaryDisabled
				: readColor(props.backgroundColor, Theme.colors.primary),
		TextColor3: props.textColor ?? Theme.colors.text,
		Text: props.text,
		FontFace: Theme.fonts.regular,
		TextSize: Theme.sizes.text,
		AutoButtonColor: () => !disabled(),
		Active: () => !disabled(),
		LayoutOrder: props.layoutOrder,
		Activated: () => {
			if (!disabled() && props.onClick) {
				props.onClick();
			}
		},
		[0]: create("UICorner")({
			CornerRadius: new UDim(0, Theme.sizes.corner),
		}),
		[1]: create("UIPadding")({
			PaddingLeft: new UDim(0, Theme.sizes.padding),
			PaddingRight: new UDim(0, Theme.sizes.padding),
		}),
	});
}
