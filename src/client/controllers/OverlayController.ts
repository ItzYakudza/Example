import { Players, RunService, TweenService, UserInputService, Workspace } from "@rbxts/services";
import { create } from "@rbxts/vide";
import { ServiceModule } from "shared/Bootstrap";
import { Theme } from "client/ui/theme/Theme";

export interface OverlayBlockOptions {
	text?: string;
	textSize?: number;
	textColor?: Color3;
	backgroundColor?: Color3;
	font?: Enum.Font;
	bold?: boolean;
	/** Image asset id (for example, rbxassetid://123). */
	icon?: string;
	iconSize?: number;
	iconSide?: "Left" | "Right";
	iconColor?: Color3;
	maxWidth?: number;
}

export type OverlayTheme = "pet" | "upgrade" | "hint";
export interface OverlayBindingOptions {
 theme?: OverlayTheme;
 accentColor?: Color3;
 accentGradient?: ColorSequence;
}
export type OverlayBuilder = (overlay: OverlayObject) => void;
export type DynamicTextUpdater = () => string;

const CONFIG = {
	ReferenceHeight: 1080,
	MinScale: 0.65,
	MaxScale: 1.35,
	MaxWidth: 302,
	MousePadding: 16,
	ScreenPadding: 10,
	OpenScale: 0.92,
	OpenDuration: 0.1,
	MoveDuration: 0.055,
};

const player = Players.LocalPlayer;
const objects = new Map<GuiObject, OverlayObject>();
let screenGui: ScreenGui | undefined;
let activeOverlay: OverlayObject | undefined;
let pointerPosition = UserInputService.GetMouseLocation();

function getScreenGui(): ScreenGui {
	if (screenGui?.Parent) return screenGui;

	const existing = player.WaitForChild("PlayerGui").FindFirstChild("OverlayDebris");
	if (existing?.IsA("ScreenGui")) {
		existing.IgnoreGuiInset = true;
		screenGui = existing;
		return existing;
	}

	const gui = create("ScreenGui")({
		Name: "OverlayDebris",
		ResetOnSpawn: false,
		IgnoreGuiInset: true,
		DisplayOrder: 1000,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
	});
	gui.Parent = player.WaitForChild("PlayerGui");
	screenGui = gui;
	return gui;
}

function getViewportScale(): number {
	const camera = Workspace.CurrentCamera;
	if (!camera) return 1;
	return math.clamp(camera.ViewportSize.Y / CONFIG.ReferenceHeight, CONFIG.MinScale, CONFIG.MaxScale);
}

function getPointerPosition(): Vector2 {
	// OverlayDebris uses IgnoreGuiInset, so pointer coordinates must stay in viewport space.
	return pointerPosition;
}

function makeBlock(
	name: string,
	text: string,
	options: OverlayBlockOptions | undefined,
	layoutOrder: number,
	theme: OverlayTheme,
	accentColor: Color3,
): Frame {
	const isTitle = name === "Title";
	const isDivider = name === "Div";
	const isPet = theme === "pet";
	const isHint = theme === "hint";
	const isPill = isPet && (name === "Rarity" || name === "Variant");
	const white = Color3.fromRGB(255, 255, 255);
	const darkText = Color3.fromRGB(30, 34, 48);
	const defaultTextColor = isPet
		? name === "Status" ? Color3.fromRGB(125, 133, 148) : darkText
		: isHint ? Color3.fromRGB(248, 250, 255) : isTitle ? white : Color3.fromRGB(218, 223, 233);
	const textSize = options?.textSize ?? (isHint ? 16 : isTitle ? 35 : isPet ? 17 : 30);
	const font = options?.font ?? (
		isPet && isTitle ? Enum.Font.GothamBlack
		: options?.bold || isTitle ? Enum.Font.GothamBold
		: Enum.Font.SourceSansBold
	);
	const block = create("Frame")({
		Name: name,
		LayoutOrder: layoutOrder,
		Size: new UDim2(1, 0, 0, isDivider ? (isPet ? 2 : 1) : 0),
		AutomaticSize: isDivider ? Enum.AutomaticSize.None : Enum.AutomaticSize.Y,
		BorderSizePixel: 0,
		ZIndex: 1,
		BackgroundColor3: options?.backgroundColor ?? (
			isPill ? (name === "Rarity" ? accentColor.Lerp(white, 0.84) : accentColor.Lerp(white, 0.91)) : white
		),
		BackgroundTransparency: options?.backgroundColor !== undefined || isPill ? 0 : 1,
	});
	if (isDivider) {
		block.BackgroundColor3 = isPet ? Color3.fromRGB(225, 230, 240)
			: theme === "upgrade" ? Color3.fromRGB(85, 105, 145) : white;
		block.BackgroundTransparency = theme === "hint" ? 1 : 0;
		return block;
	}
	if (isPill) {
		create("UICorner")({ CornerRadius: new UDim(0, 8) }).Parent = block;
		create("UIPadding")({
			PaddingTop: new UDim(0, 4), PaddingBottom: new UDim(0, 4),
			PaddingLeft: new UDim(0, 10), PaddingRight: new UDim(0, 10),
		}).Parent = block;
	}
	if (options?.icon !== undefined) {
		const iconSize = options.iconSize ?? 30;
		const row = create("Frame")({
			Name: "Content",
			Size: new UDim2(1, 0, 0, iconSize),
			AutomaticSize: text !== "" ? Enum.AutomaticSize.Y : Enum.AutomaticSize.None,
			BackgroundTransparency: 1, BorderSizePixel: 0, ZIndex: 1,
			[0]: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				SortOrder: Enum.SortOrder.LayoutOrder,
				Padding: new UDim(0, 9),
			}),
		});
		create("ImageLabel")({
			Name: "Icon", Size: UDim2.fromOffset(iconSize, iconSize),
			BackgroundTransparency: 1, BorderSizePixel: 0, Image: options.icon,
			ImageColor3: options.iconColor ?? (isPet ? accentColor : white),
			ScaleType: Enum.ScaleType.Fit, LayoutOrder: options.iconSide === "Right" ? 2 : 0, ZIndex: 2,
		}).Parent = row;
		const label = create("TextLabel")({
			Name: "Title", Size: UDim2.fromOffset(0, iconSize), AutomaticSize: Enum.AutomaticSize.X,
			BackgroundTransparency: 1, BorderSizePixel: 0, RichText: true,
			TextWrapped: !isHint, TextTruncate: isHint ? Enum.TextTruncate.AtEnd : Enum.TextTruncate.None,
			Text: text, TextSize: textSize, Font: font,
			TextColor3: options.textColor ?? (isPet ? darkText : defaultTextColor),
			TextXAlignment: Enum.TextXAlignment.Center, TextYAlignment: Enum.TextYAlignment.Center,
			LayoutOrder: options.iconSide === "Right" ? 0 : 1, ZIndex: 2,
		});
		label.Parent = row;
		row.Parent = block;
		return block;
	}
	const label = create("TextLabel")({
		Name: "Title", AnchorPoint: new Vector2(0, 0), Position: UDim2.fromScale(0, 0),
		Size: new UDim2(1, 0, 0, 0), BackgroundTransparency: 1, BorderSizePixel: 0,
		RichText: true, TextWrapped: !isHint,
		TextTruncate: isHint ? Enum.TextTruncate.AtEnd : Enum.TextTruncate.None,
		AutomaticSize: Enum.AutomaticSize.Y, Text: text, TextSize: textSize, Font: font,
		TextColor3: options?.textColor ?? defaultTextColor, TextTransparency: 0,
		TextXAlignment: isHint || isPill ? Enum.TextXAlignment.Center : isPet ? Enum.TextXAlignment.Left : Enum.TextXAlignment.Center,
		TextYAlignment: isTitle ? Enum.TextYAlignment.Center : Enum.TextYAlignment.Top, ZIndex: 1,
	});
	if (theme === "upgrade" && isTitle) {
		create("UIStroke")({
			Color: Theme.colors.textOutline, Thickness: 2, Transparency: 0, LineJoinMode: Enum.LineJoinMode.Round,
		}).Parent = label;
	}
	label.Parent = block;
	return block;
}

function createHolder(theme: OverlayTheme, accentColor: Color3, accentGradient?: ColorSequence): Frame {
	const isPet = theme === "pet";
	const isHint = theme === "hint";
	const width = isHint ? 238 : CONFIG.MaxWidth;
	const horizontalPadding = isHint ? 10 : isPet ? 14 : 16;
	const verticalPadding = isHint ? 6 : isPet ? 11 : 9;
	const rowGap = isHint ? 0 : isPet ? 5 : 3;
	const minimumHeight = isHint ? 34 : isPet ? 72 : 150;
	const cameraWidth = Workspace.CurrentCamera?.ViewportSize.X ?? width;
	const holderWidth = math.max(160, math.min(width, cameraWidth - CONFIG.ScreenPadding * 2));
	const blocks = create("Frame")({
		Name: "Blocks", Size: UDim2.fromScale(1, 1), BackgroundTransparency: 1, BorderSizePixel: 0, ZIndex: 99,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Vertical, HorizontalAlignment: Enum.HorizontalAlignment.Left,
			VerticalAlignment: Enum.VerticalAlignment.Top, SortOrder: Enum.SortOrder.LayoutOrder,
			Padding: new UDim(0, rowGap),
		}),
		[1]: create("UIPadding")({
			PaddingTop: new UDim(0, verticalPadding), PaddingBottom: new UDim(0, verticalPadding),
			PaddingLeft: new UDim(0, horizontalPadding), PaddingRight: new UDim(0, horizontalPadding),
		}),
	});
	const outline = create("UIStroke")({
		Name: "ThemeStroke", ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		LineJoinMode: Enum.LineJoinMode.Round, Transparency: 0,
		Thickness: isPet ? 4 : isHint ? 1.5 : 3,
		Color: isHint ? Color3.fromRGB(105, 125, 160) : accentColor, ZIndex: 0,
		[0]: create("UIGradient")({
			Color: accentGradient ?? new ColorSequence(
				isHint ? Color3.fromRGB(105, 125, 160) : accentColor,
				isHint ? Color3.fromRGB(105, 125, 160) : accentColor,
			),
		}),
	});
	const surface = create("Frame")({
		Name: "Frame", Size: UDim2.fromScale(1, 1),
		BackgroundColor3: isPet ? Color3.fromRGB(255, 255, 255)
			: isHint ? Color3.fromRGB(25, 30, 44) : Color3.fromRGB(16, 20, 34),
		BackgroundTransparency: 0, BorderSizePixel: 0, Interactable: true, ZIndex: 1,
		[0]: outline,
		[1]: create("UICorner")({ CornerRadius: new UDim(0, isPet ? 16 : isHint ? 13 : 14) }),
		[2]: blocks,
	});
	const shadow = create("ImageLabel")({
		Name: "Shadow", AnchorPoint: new Vector2(0.5, 0.5), Position: UDim2.fromScale(0.5, 0.5),
		Size: new UDim2(1, 35, 1, 35), BackgroundTransparency: 1, BorderSizePixel: 0, ZIndex: -1,
		Image: "rbxassetid://99352353272025", ImageColor3: Color3.fromRGB(0, 0, 0),
		ImageTransparency: isPet ? 0.76 : 0.68, ScaleType: Enum.ScaleType.Slice,
		SliceCenter: new Rect(50, 50, 150, 150), SliceScale: 0.8,
	});
	const holder = create("Frame")({
		Name: "Holder", AnchorPoint: new Vector2(0, 0), Position: UDim2.fromOffset(0, 0),
		Size: UDim2.fromOffset(holderWidth, minimumHeight), BackgroundTransparency: 1,
		BorderSizePixel: 0, Visible: true, ZIndex: 1,
		[0]: create("UIScale")({ Scale: 1 }), [1]: shadow, [2]: surface,
	});
	const layout = blocks.FindFirstChildOfClass("UIListLayout");
	if (layout) {
		const updateHolderHeight = () => {
			holder.Size = UDim2.fromOffset(holderWidth, math.max(minimumHeight, layout.AbsoluteContentSize.Y + verticalPadding * 2));
		};
		layout.GetPropertyChangedSignal("AbsoluteContentSize").Connect(updateHolderHeight);
		updateHolderHeight();
	}
	return holder;
}

export class OverlayObject {
	public readonly Object: GuiObject;
	public Data: Record<string, unknown>;
	public Template?: Frame;

	private readonly blocks = new Map<string, Frame>();
	private readonly holders = new Map<string, string>();
	private blockOrder: string[] = [];
	private readonly textSizes = new Map<string, number>();
	private readonly blockOptions = new Map<string, OverlayBlockOptions>();
	private readonly dynamicText = new Map<string, DynamicTextUpdater>();
	private readonly bindingConnections: RBXScriptConnection[] = [];
	private readonly visibleConnections: RBXScriptConnection[] = [];
	private builder?: OverlayBuilder;
	private moveTween?: Tween;
	private animationTween?: Tween;
	private animationConnection?: RBXScriptConnection;
	private theme: OverlayTheme = "hint";
	private accentColor = Color3.fromRGB(100, 190, 255);
	private accentGradient?: ColorSequence;
	private isHiding = false;
	private destroyed = false;
	private bound = false;

	public constructor(object: GuiObject, data?: Record<string, unknown>) {
		this.Object = object;
		this.Data = data ?? {};
	}

	public SetTheme(theme: OverlayTheme, accentColor?: Color3, accentGradient?: ColorSequence): this {
		this.theme = theme;
		this.accentGradient = accentGradient;
		this.accentColor = accentColor ?? (
			theme === "pet" ? Color3.fromRGB(155, 165, 185)
				: theme === "upgrade" ? Color3.fromRGB(65, 190, 255) : Color3.fromRGB(105, 125, 160)
		);
		if (this.Template) {
			this.Hide(true);
			this.Show();
		}
		return this;
	}

	public SetData(data: Record<string, unknown>): this {
		this.Data = data;
		return this;
	}

	public UpdateData(patch: Record<string, unknown>): this {
		for (const [key, value] of pairs(patch)) this.Data[key] = value;
		return this;
	}

	public SetBuilder(builder: OverlayBuilder): this {
		this.builder = builder;
		return this;
	}

	public AddBlock(name: string, text = name, options?: OverlayBlockOptions): Frame {
		if (!this.holders.has(name)) this.blockOrder.push(name);
		this.holders.set(name, text);
		if (options) this.blockOptions.set(name, { ...options });
		const resolvedOptions = this.blockOptions.get(name);
		const existing = this.blocks.get(name);
		if (existing) {
			const label = existing.FindFirstChild("Title", true);
			if (label?.IsA("TextLabel")) {
				label.Text = text;
				if (resolvedOptions?.textSize !== undefined) label.TextSize = resolvedOptions.textSize;
				if (resolvedOptions?.textColor !== undefined) label.TextColor3 = resolvedOptions.textColor;
				if (resolvedOptions?.font !== undefined) label.Font = resolvedOptions.font;
			}
			const icon = existing.FindFirstChild("Icon", true);
			if (icon?.IsA("ImageLabel") && resolvedOptions?.icon !== undefined) {
				icon.Image = resolvedOptions.icon;
				if (resolvedOptions.iconColor !== undefined) icon.ImageColor3 = resolvedOptions.iconColor;
				icon.Size = UDim2.fromOffset(resolvedOptions.iconSize ?? 30, resolvedOptions.iconSize ?? 30);
				icon.LayoutOrder = resolvedOptions.iconSide === "Right" ? 2 : 0;
			}
			if (resolvedOptions?.backgroundColor !== undefined) {
				existing.BackgroundColor3 = resolvedOptions.backgroundColor;
				existing.BackgroundTransparency = 0;
			}
			return existing;
		}

		if (!this.Template) return makeBlock(name, text, resolvedOptions, this.blocks.size(), this.theme, this.accentColor);

		const container = this.Template.FindFirstChild("Blocks", true);
		if (!container?.IsA("Frame")) return makeBlock(name, text, resolvedOptions, this.blocks.size(), this.theme, this.accentColor);

		const block = makeBlock(name, text, resolvedOptions, this.blocks.size(), this.theme, this.accentColor);
		block.Parent = container;
		this.blocks.set(name, block);
		if (resolvedOptions?.textSize !== undefined) this.textSizes.set(name, resolvedOptions.textSize);
		return block;
	}

	/** Adds a row with an image and text. The icon is placed on the left by default. */
	public AddIconTextBlock(name: string, text: string, icon: string, options?: Omit<OverlayBlockOptions, "icon">): Frame {
		return this.AddBlock(name, text, { ...options, icon });
	}

	/** Adds an image-only block. */
	public AddIconBlock(name: string, icon: string, options?: Omit<OverlayBlockOptions, "icon">): Frame {
		return this.AddBlock(name, "", { ...options, icon });
	}

	public GetBlock(name: string, childName?: string): Instance | undefined {
		const block = this.blocks.get(name);
		if (!block) return undefined;
		return childName ? block.FindFirstChild(childName, true) ?? undefined : block;
	}

	public SetHolder(name: string, text: string): this {
		this.holders.set(name, text);
		let block = this.blocks.get(name);
		if (!block && this.Template) block = this.AddBlock(name, text);
		const label = block?.FindFirstChild("Title", true);
		if (label?.IsA("TextLabel")) {
			label.Text = text;
		}
		return this;
	}

	public SetTextSize(name: string, size: number): this {
		this.textSizes.set(name, size);
		const label = this.GetBlock(name, "Title");
		if (label?.IsA("TextLabel")) label.TextSize = size;
		return this;
	}

	public SetDynamicHolder(name: string, updater: DynamicTextUpdater): this {
		this.dynamicText.set(name, updater);
		this.RefreshHolder(name);
		return this;
	}

	public RefreshHolder(name: string): this {
		const updater = this.dynamicText.get(name);
		if (!updater) return this;
		const [success, result] = pcall(updater);
		if (!success || !typeIs(result, "string")) return this;
		return this.SetHolder(name, result);
	}

	public RefreshAll(): this {
		for (const [name] of this.dynamicText) this.RefreshHolder(name);
		return this;
	}

	private cancelAnimation(): void {
		this.animationConnection?.Disconnect();
		this.animationConnection = undefined;
		this.animationTween?.Cancel();
		this.animationTween = undefined;
	}

	private disconnectVisibleConnections(): void {
		for (const connection of this.visibleConnections) connection.Disconnect();
		while (this.visibleConnections.size() > 0) this.visibleConnections.pop();
	}

	private connectVisibleConnections(template: Frame): void {
		this.disconnectVisibleConnections();
		this.visibleConnections.push(UserInputService.InputChanged.Connect((input) => {
			if (input.UserInputType === Enum.UserInputType.MouseMovement) {
				pointerPosition = UserInputService.GetMouseLocation();
				this.UpdatePosition();
			} else if (input.UserInputType === Enum.UserInputType.Touch) {
				pointerPosition = new Vector2(input.Position.X, input.Position.Y);
				this.UpdatePosition();
			}
		}));
		let refreshElapsed = 0;
		this.visibleConnections.push(RunService.Heartbeat.Connect((deltaTime) => {
			refreshElapsed += deltaTime;
			if (refreshElapsed < 0.1) return;
			refreshElapsed = 0;
			this.RefreshAll();
		}));
		this.visibleConnections.push(template.GetPropertyChangedSignal("AbsoluteSize").Connect(() => this.UpdatePosition()));
		const scale = template.FindFirstChildOfClass("UIScale");
		if (scale?.IsA("UIScale")) {
			this.visibleConnections.push(scale.GetPropertyChangedSignal("Scale").Connect(() => this.UpdatePosition(true)));
		}
	}

	private finishHide(template: Frame): void {
		if (this.Template !== template) return;
		this.cancelAnimation();
		template.Destroy();
		this.Template = undefined;
		this.blocks.clear();
		this.isHiding = false;
	}

	public Show(): this {
		if (this.destroyed) return this;
		const reopening = this.Template !== undefined && this.isHiding;
		if (this.Template && !reopening) return this;
		if (activeOverlay && activeOverlay !== this) activeOverlay.Hide();
		activeOverlay = this;
		let template = this.Template;
		if (!template) {
			template = createHolder(this.theme, this.accentColor, this.accentGradient);
			template.Name = "Overlay_" + this.Object.Name;
			template.Visible = false;
			template.Parent = getScreenGui();
			this.Template = template;
			for (const name of this.blockOrder) {
				const text = this.holders.get(name);
				if (text !== undefined) this.AddBlock(name, text);
			}
			for (const [name, size] of this.textSizes) this.SetTextSize(name, size);
			this.builder?.(this);
			this.RefreshAll();
			template.Visible = true;
			const initialScale = template.FindFirstChildOfClass("UIScale");
			if (initialScale?.IsA("UIScale")) initialScale.Scale = CONFIG.OpenScale;
		} else {
			this.cancelAnimation();
			this.isHiding = false;
		}
		this.connectVisibleConnections(template);
		this.UpdatePosition(true);
		const scale = template.FindFirstChildOfClass("UIScale");
		if (scale?.IsA("UIScale")) {
			this.cancelAnimation();
			this.isHiding = false;
			this.animationTween = TweenService.Create(
				scale,
				new TweenInfo(CONFIG.OpenDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
				{ Scale: getViewportScale() },
			);
			this.animationTween.Play();
		}
		return this;
	}

	public Hide(immediate = false): this {
		const template = this.Template;
		if (!template || (this.isHiding && !immediate)) return this;
		this.disconnectVisibleConnections();
		this.moveTween?.Cancel();
		this.moveTween = undefined;
		this.cancelAnimation();
		this.isHiding = true;
		if (activeOverlay === this) activeOverlay = undefined;
		const scale = template.FindFirstChildOfClass("UIScale");
		if (immediate || !scale?.IsA("UIScale")) {
			this.finishHide(template);
			return this;
		}
		this.animationTween = TweenService.Create(
			scale,
			new TweenInfo(CONFIG.OpenDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
			{ Scale: CONFIG.OpenScale },
		);
		this.animationConnection = this.animationTween.Completed.Connect((playbackState) => {
			if (playbackState === Enum.PlaybackState.Completed) this.finishHide(template);
		});
		this.animationTween.Play();
		return this;
	}

	public Bind(): this {
		if (this.destroyed || this.bound) return this;
		this.bound = true;
		this.bindingConnections.push(this.Object.MouseEnter.Connect(() => {
			pointerPosition = UserInputService.GetMouseLocation();
			this.Show();
		}));
		this.bindingConnections.push(this.Object.MouseLeave.Connect(() => this.Hide()));
		this.bindingConnections.push(this.Object.SelectionGained.Connect(() => {
			pointerPosition = this.Object.AbsolutePosition.add(this.Object.AbsoluteSize.mul(0.5));
			this.Show();
		}));
		this.bindingConnections.push(this.Object.SelectionLost.Connect(() => this.Hide()));
		this.bindingConnections.push(this.Object.InputBegan.Connect((input) => {
			if (input.UserInputType !== Enum.UserInputType.Touch) return;
			pointerPosition = new Vector2(input.Position.X, input.Position.Y);
			this.Show();
		}));
		this.bindingConnections.push(this.Object.Destroying.Connect(() => this.Destroy()));
		return this;
	}

	public UpdatePosition(instant = false): this {
		const template = this.Template;
		const camera = Workspace.CurrentCamera;
		if (!template || !camera) return this;

		const viewport = camera.ViewportSize;
		const pointer = getPointerPosition();
		const size = template.AbsoluteSize;
		const padding = CONFIG.ScreenPadding;
		const gap = CONFIG.MousePadding;
		const minX = padding;
		const minY = padding;
		const maxX = math.max(minX, viewport.X - size.X - padding);
		const maxY = math.max(minY, viewport.Y - size.Y - padding);

		// Prefer right/below. Flip to the opposite side when it fits; if neither
		// side fits completely, use the side with more room and clamp inside it.
		const rightSpace = viewport.X - padding - (pointer.X + gap);
		const leftSpace = pointer.X - gap - padding;
		let x: number;
		if (size.X <= rightSpace) x = pointer.X + gap;
		else if (size.X <= leftSpace) x = pointer.X - size.X - gap;
		else if (rightSpace >= leftSpace) x = pointer.X + gap;
		else x = pointer.X - size.X - gap;
		x = math.clamp(x, minX, maxX);

		const belowSpace = viewport.Y - padding - (pointer.Y + gap);
		const aboveSpace = pointer.Y - gap - padding;
		let y: number;
		if (size.Y <= belowSpace) y = pointer.Y + gap;
		else if (size.Y <= aboveSpace) y = pointer.Y - size.Y - gap;
		else if (belowSpace >= aboveSpace) y = pointer.Y + gap;
		else y = pointer.Y - size.Y - gap;
		y = math.clamp(y, minY, maxY);

		const target = UDim2.fromOffset(x, y);
		if (instant) {
			this.moveTween?.Cancel();
			this.moveTween = undefined;
			template.Position = target;
			return this;
		}
		this.moveTween?.Cancel();
		this.moveTween = TweenService.Create(template, new TweenInfo(CONFIG.MoveDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Position: target,
		});
		this.moveTween.Play();

		return this;
	}

	public Destroy(): void {
		if (this.destroyed) return;
		this.Hide(true);
		for (const connection of this.bindingConnections) connection.Disconnect();
		while (this.bindingConnections.size() > 0) this.bindingConnections.pop();
		this.destroyed = true;
		this.holders.clear();
		this.blockOrder = [];
		this.textSizes.clear();
		this.blockOptions.clear();
		this.dynamicText.clear();
		objects.delete(this.Object);
	}
}

export const OverlayController: ServiceModule & {
	Create(object: GuiObject, data?: Record<string, unknown>): OverlayObject;
	Bind(object: GuiObject, builder?: OverlayBuilder, options?: OverlayBindingOptions): OverlayObject;
	HideAll(): void;
	GetHoverGui(): ScreenGui;
} = {
	Id: "OverlayController",

	Init() {
		UserInputService.InputChanged.Connect((input) => {
			if (input.UserInputType === Enum.UserInputType.MouseMovement) {
				pointerPosition = UserInputService.GetMouseLocation();
			} else if (input.UserInputType === Enum.UserInputType.Touch) {
				pointerPosition = new Vector2(input.Position.X, input.Position.Y);
			}
		});
		UserInputService.InputBegan.Connect((input) => {
			if (input.UserInputType !== Enum.UserInputType.Touch) return;
			const active = activeOverlay;
			if (!active) return;

			const point = new Vector2(input.Position.X, input.Position.Y);
			pointerPosition = point;
			const object = active.Object;
			const position = object.AbsolutePosition;
			const size = object.AbsoluteSize;
			const inside =
				point.X >= position.X &&
				point.X <= position.X + size.X &&
				point.Y >= position.Y &&
				point.Y <= position.Y + size.Y;
			if (!inside) active.Hide();
		});
		UserInputService.WindowFocusReleased.Connect(() => this.HideAll());
	},

	Create(object: GuiObject, data?: Record<string, unknown>) {
		const existing = objects.get(object);
		if (existing) {
			if (data) existing.SetData(data);
			return existing;
		}
		const overlay = new OverlayObject(object, data);
		objects.set(object, overlay);
		return overlay;
	},

	Bind(object, builder, options) {
		const overlay = this.Create(object);
		overlay.SetTheme(options?.theme ?? "hint", options?.accentColor, options?.accentGradient);
		if (builder) overlay.SetBuilder(builder);
		overlay.Bind();
		return overlay;
	},

	HideAll() {
		activeOverlay?.Hide();
	},

	GetHoverGui() {
		return getScreenGui();
	},
};