import { GuiService, Players, RunService, TweenService, UserInputService, Workspace } from "@rbxts/services";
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
export type OverlayBuilder = (overlay: OverlayObject) => void;
export type DynamicTextUpdater = () => string;

const CONFIG = {
	ReferenceHeight: 1080,
	MinScale: 0.65,
	MaxScale: 1.35,
	MaxWidth: 302,
	MousePadding: 16,
	ScreenPadding: 10,
	OpenScale: 0.85,
	OpenDuration: 0.18,
	MoveDuration: 0.12,
	RotationDuration: 0.3,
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

function makeBlock(name: string, text: string, options?: OverlayBlockOptions, layoutOrder = 0): Frame {
	const isTitle = name === "Title";
	const textSize = options?.textSize ?? (isTitle ? 35 : 30);

	const block = create("Frame")({
		Name: name,
		LayoutOrder: layoutOrder,
		Size: new UDim2(1, 0, 0, name === "Div" ? 15 : 0),
		AutomaticSize: name === "Div" ? Enum.AutomaticSize.None : Enum.AutomaticSize.Y,
		BorderSizePixel: 0,
		ZIndex: 1,
		BackgroundColor3: options?.backgroundColor ?? Color3.fromRGB(255, 255, 255),
		BackgroundTransparency: options?.backgroundColor !== undefined ? 0 : 1,
	});

	if (name === "Div") {
		const divider = create("Frame")({
			Name: "Frame",
			AnchorPoint: new Vector2(0, 0.5),
			Position: UDim2.fromScale(0, 0.5),
			Size: new UDim2(1, 0, 0, 5),
			BackgroundColor3: Color3.fromRGB(0, 0, 0),
			BackgroundTransparency: 0.72,
			BorderSizePixel: 0,
			ZIndex: 2,
			[0]: create("UIGradient")({
				Transparency: new NumberSequence([
					new NumberSequenceKeypoint(0, 1),
					new NumberSequenceKeypoint(0.191, 0.387),
					new NumberSequenceKeypoint(0.502, 0),
					new NumberSequenceKeypoint(0.79, 0.369),
					new NumberSequenceKeypoint(1, 0),
				]),
			}),
		});
		divider.Parent = block;
		return block;
	}

	if (options?.icon !== undefined) {
		const iconSize = options.iconSize ?? 30;
		const row = create("Frame")({
			Name: "Content",
			Size: new UDim2(1, 0, 0, iconSize),
			AutomaticSize: text !== "" ? Enum.AutomaticSize.Y : Enum.AutomaticSize.None,
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			ZIndex: 1,
			[0]: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				SortOrder: Enum.SortOrder.LayoutOrder,
				Padding: new UDim(0, 9),
			}),
		});
		const image = create("ImageLabel")({
			Name: "Icon",
			Size: UDim2.fromOffset(iconSize, iconSize),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			Image: options.icon,
			ImageColor3: options.iconColor ?? Color3.fromRGB(255, 255, 255),
			ScaleType: Enum.ScaleType.Fit,
			LayoutOrder: options.iconSide === "Right" ? 2 : 0,
			ZIndex: 2,
		});
		image.Parent = row;
		{
			const label = create("TextLabel")({
				Name: "Title",
				Size: UDim2.fromOffset(0, iconSize),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				RichText: true,
				TextWrapped: true,
				Text: text,
				TextSize: textSize,
				Font: options.font ?? (options.bold ? Enum.Font.GothamBold : Enum.Font.SourceSansBold),
				TextColor3: options.textColor ?? (isTitle ? Color3.fromRGB(248, 249, 252) : Color3.fromRGB(218, 223, 233)),
				TextXAlignment: Enum.TextXAlignment.Center,
				TextYAlignment: Enum.TextYAlignment.Center,
				LayoutOrder: options.iconSide === "Right" ? 0 : 1,
				ZIndex: 2,
			});
			label.Parent = row;
		}
		row.Parent = block;
		return block;
	}

	const label = create("TextLabel")({
		Name: "Title", AnchorPoint: new Vector2(0, 0), Position: UDim2.fromScale(0, 0),
		Size: new UDim2(1, 0, 0, 0), BackgroundTransparency: 1, BorderSizePixel: 0,
		RichText: true, TextWrapped: true, AutomaticSize: Enum.AutomaticSize.Y, Text: text,
		TextSize: textSize, Font: options?.font ?? (options?.bold ? Enum.Font.GothamBold : Enum.Font.SourceSansBold),
		TextColor3: options?.textColor ?? (isTitle ? Color3.fromRGB(248, 249, 252) : Color3.fromRGB(218, 223, 233)),
		TextTransparency: 0, TextXAlignment: Enum.TextXAlignment.Center,
		TextYAlignment: isTitle ? Enum.TextYAlignment.Center : Enum.TextYAlignment.Top, ZIndex: 1,
	});
	if (isTitle) {
		const titleColor = options?.textColor ?? Color3.fromRGB(248, 249, 252);
		create("UIGradient")({ Color: new ColorSequence(titleColor, titleColor) }).Parent = label;
	}
	label.Parent = block;
	return block;
}

function createHolder(theme: OverlayTheme | undefined, accentColor?: Color3, accentGradient?: ColorSequence): Frame {
	const preset = theme ? Theme.overlay[theme] : undefined;
	const width = preset?.width ?? CONFIG.MaxWidth;
	const paddingX = preset?.paddingX ?? 16;
	const paddingY = preset?.paddingY ?? 6;
	const blockGap = preset?.blockGap ?? 3;
	const autoSize = theme === "pet" || theme === "upgrade";
	const isPet = theme === "pet";
	const minimumHeight = preset?.minHeight ?? 150;
	const resolvedAccent = accentColor ?? preset?.defaultAccent ?? Theme.colors.outline;
	const blocks = create("Frame")({
		Name: "Blocks",
		Size: autoSize ? UDim2.fromOffset(0, 0) : new UDim2(1, 0, 0, 0),
		AutomaticSize: autoSize ? Enum.AutomaticSize.XY : Enum.AutomaticSize.Y,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ZIndex: 99,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Vertical,
			HorizontalAlignment: isPet || theme === "upgrade" ? Enum.HorizontalAlignment.Center : Enum.HorizontalAlignment.Left,
			VerticalAlignment: Enum.VerticalAlignment.Top,
			SortOrder: Enum.SortOrder.LayoutOrder,
			Padding: new UDim(0, blockGap),
		}),
		[1]: create("UIPadding")({
			PaddingTop: new UDim(0, paddingY),
			PaddingBottom: new UDim(0, paddingY),
			PaddingLeft: new UDim(0, paddingX),
			PaddingRight: new UDim(0, paddingX),
		}),
	});

	const rarityStroke = create("UIStroke")({
		Name: "RarityStroke",
		ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		LineJoinMode: Enum.LineJoinMode.Round,
		Transparency: 0,
		Thickness: preset?.strokeThickness ?? 6,
		Color: isPet ? Theme.overlay.pet.outline : resolvedAccent,
		ZIndex: 0,
		[0]: create("UIGradient")({
			Color: isPet
				? new ColorSequence(Theme.overlay.pet.outline, Theme.overlay.pet.outline)
				: accentGradient ?? new ColorSequence(resolvedAccent, resolvedAccent),
		}),
	});

	const surface = create("Frame")({
		Name: "Frame",
		Size: autoSize ? UDim2.fromOffset(0, 0) : UDim2.fromScale(1, 1),
		AutomaticSize: autoSize ? Enum.AutomaticSize.XY : Enum.AutomaticSize.None,
		BackgroundColor3: preset?.background ?? Color3.fromRGB(25, 28, 38),
		BackgroundTransparency: 0,
		BorderSizePixel: 0,
		Interactable: false,
		ZIndex: 1,
		[0]: create("UIStroke")({
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			LineJoinMode: Enum.LineJoinMode.Round,
			Transparency: preset?.innerStrokeTransparency ?? 0,
			Thickness: 3,
			Color: Color3.fromRGB(255, 255, 255),
			ZIndex: 1,
			[0]: create("UIGradient")({
				Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(255, 255, 255)),
			}),
		}),
		[1]: create("UICorner")({ CornerRadius: new UDim(0, preset?.cornerRadius ?? 15) }),
		[2]: rarityStroke,
		[3]: blocks,
	});

	const shadow = create("ImageLabel")({
		Name: "Shadow",
		Visible: !isPet,
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: UDim2.fromScale(0.5, 0.5),
		Size: new UDim2(1, 35, 1, 35),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ZIndex: -1,
		Image: "rbxassetid://99352353272025",
		ImageColor3: Color3.fromRGB(0, 0, 0),
		ImageTransparency: 0.68,
		ScaleType: Enum.ScaleType.Slice,
		SliceCenter: new Rect(50, 50, 150, 150),
		SliceScale: 0.8,
	});

	const holder = create("Frame")({
		Name: "Holder",
		AnchorPoint: new Vector2(0, 0),
		Position: new UDim2(0.0651380941, 0, 0.4490740597, 0),
		Size: autoSize ? UDim2.fromOffset(0, 0) : UDim2.fromOffset(width, minimumHeight),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Visible: true,
		Interactable: false,
		AutomaticSize: autoSize ? Enum.AutomaticSize.XY : Enum.AutomaticSize.None,
		ZIndex: 1,
		[0]: create("UIScale")({ Scale: 1 }),
		[1]: shadow,
		[2]: surface,
	});

	const layout = blocks.FindFirstChildOfClass("UIListLayout");
	if (layout && !autoSize) {
		const updateHolderHeight = () => {
			holder.Size = new UDim2(0, width, 0, math.max(minimumHeight, layout.AbsoluteContentSize.Y + paddingY * 2));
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
	private openTween?: Tween;
	private theme?: OverlayTheme;
	private accentColor?: Color3;
	private accentGradient?: ColorSequence;
	private rotationTween?: Tween;
	private rotationTarget = 0;
	private lastPointerPosition?: Vector2;
	private destroyed = false;
	private bound = false;

	public constructor(object: GuiObject, data?: Record<string, unknown>) {
		this.Object = object;
		this.Data = data ?? {};
	}

	/** Applies a visual preset without changing the existing binding or block lifecycle. */
	public SetTheme(theme: OverlayTheme, accentColor?: Color3, accentGradient?: ColorSequence): this {
		this.theme = theme;
		this.accentColor = accentColor;
		this.accentGradient = accentGradient;
		return this;
	}

	private applyBlockTheme(block: Frame, name: string, options?: OverlayBlockOptions): void {
		const theme = this.theme;
		if (!theme) return;

		const preset = Theme.overlay[theme];
		const label = block.FindFirstChild("Title", true);
		if (name === "Div") {
			if (theme === "hint") {
				block.Visible = false;
				return;
			}
			block.Size =
				theme === "pet" || theme === "upgrade"
					? UDim2.fromOffset(0, preset.dividerHeight)
					: new UDim2(1, 0, 0, preset.dividerHeight);
			const divider = block.FindFirstChild("Frame");
			if (divider?.IsA("Frame")) {
				divider.Size = UDim2.fromScale(1, 1);
				divider.BackgroundColor3 = theme === "pet" ? Theme.overlay.pet.divider : Theme.overlay.upgrade.divider;
				divider.BackgroundTransparency = 0;
				divider.FindFirstChildOfClass("UIGradient")?.Destroy();
			}
			return;
		}

		if (theme === "upgrade" && name === "Cost" && label?.IsA("TextLabel")) {
			let gradient = label.FindFirstChildOfClass("UIGradient");
			if (!gradient) {
				gradient = create("UIGradient")({});
				gradient.Parent = label;
			}
			gradient.Color = Theme.gradients.gems;
			gradient.Rotation = 90;
		}

		if (theme === "pet") {
			if (label?.IsA("TextLabel")) {
				label.TextColor3 =
					options?.textColor ??
					(name === "Status"
						? Theme.overlay.pet.status
						: name === "Rarity"
							? this.accentColor ?? Theme.overlay.pet.defaultAccent
							: name === "Multiplier"
								? Theme.overlay.pet.statIcon
								: Theme.overlay.pet.text);
				label.TextXAlignment = Enum.TextXAlignment.Center;
				label.TextYAlignment = Enum.TextYAlignment.Center;
				if (name === "Title") {
					label.Font = options?.font ?? Enum.Font.GothamBlack;
					label.FindFirstChildOfClass("UIGradient")?.Destroy();
				}
			}
			const icon = block.FindFirstChild("Icon", true);
			if (icon?.IsA("ImageLabel") && options?.iconColor === undefined) {
				icon.ImageColor3 = name === "Multiplier" ? Theme.overlay.pet.statIcon : this.accentColor ?? Theme.overlay.pet.defaultAccent;
			}
		} else if (theme === "upgrade") {
			if (label?.IsA("TextLabel") && name === "Title") {
				label.TextColor3 = options?.textColor ?? preset.text;
				if (!label.FindFirstChildOfClass("UIStroke")) {
					create("UIStroke")({
						Color: Theme.colors.textOutline,
						Thickness: Theme.sizes.textStroke,
						LineJoinMode: Enum.LineJoinMode.Round,
					}).Parent = label;
				}
			}
		} else if (theme === "hint" && label?.IsA("TextLabel")) {
			label.TextSize = options?.textSize ?? preset.textSize;
			label.TextColor3 = options?.textColor ?? preset.text;
			label.TextXAlignment = Enum.TextXAlignment.Center;
			label.TextYAlignment = Enum.TextYAlignment.Center;
			label.TextWrapped = false;
			label.TextTruncate = Enum.TextTruncate.AtEnd;
		}

		if (label?.IsA("TextLabel")) this.applyTextOutline(label);
	}

	private applyTextOutline(label: TextLabel): void {
		const textColor = label.TextColor3;
		const isBlack =
			textColor.R <= 0.2 &&
			textColor.G <= 0.2 &&
			textColor.B <= 0.2;
		label.TextStrokeColor3 = this.theme === "pet" ? Theme.overlay.pet.outline : Theme.colors.textOutline;
		label.TextStrokeTransparency = isBlack ? 1 : 0;
	}

	private updateDividerWidths(container: Frame): void {
		const theme = this.theme;
		if (theme !== "pet" && theme !== "upgrade") return;
		const preset = Theme.overlay[theme];

		const scaleObject = this.Template?.FindFirstChildOfClass("UIScale");
		const scale = scaleObject?.IsA("UIScale") ? math.max(scaleObject.Scale, 0.01) : 1;
		let widestBlock = 0;

		for (const child of container.GetChildren()) {
			if (child.IsA("Frame") && child.Name !== "Div" && child.Visible) {
				widestBlock = math.max(widestBlock, child.AbsoluteSize.X / scale);
			}
		}

		if (widestBlock <= 0) return;

		for (const child of container.GetChildren()) {
			if (child.IsA("Frame") && child.Name === "Div") {
				child.Size = UDim2.fromOffset(widestBlock, preset.dividerHeight);
				child.Visible = true;
			}
		}
	}

	private configureContentSize(block: Frame): void {
		const theme = this.theme;
		if ((theme !== "pet" && theme !== "upgrade") || block.Name === "Div") return;

		const preset = Theme.overlay[theme];
		const maxWidth = preset.width - preset.paddingX * 2;
		block.Size = UDim2.fromOffset(0, 0);
		block.AutomaticSize = Enum.AutomaticSize.XY;

		const row = block.FindFirstChild("Content");
		if (row?.IsA("Frame")) {
			row.Size = UDim2.fromOffset(0, 0);
			row.AutomaticSize = Enum.AutomaticSize.XY;
		}
		const label = block.FindFirstChild("Title", true);
		if (label?.IsA("TextLabel")) {
			label.Size = UDim2.fromOffset(0, label.AbsoluteSize.Y);
			label.AutomaticSize = Enum.AutomaticSize.XY;
			label.TextWrapped = true;
			let constraint = label.FindFirstChildOfClass("UISizeConstraint");
			if (!constraint) {
				constraint = create("UISizeConstraint")({});
				constraint.Parent = label;
			}
			const icon = block.FindFirstChild("Icon", true);
			const iconWidth = icon?.IsA("ImageLabel") ? icon.AbsoluteSize.X + 9 : 0;
			constraint.MaxSize = new Vector2(math.max(1, maxWidth - iconWidth), 10000);
		}

		const container = block.Parent;
		if (container?.IsA("Frame")) {
			this.updateDividerWidths(container);
			this.visibleConnections.push(
				block.GetPropertyChangedSignal("AbsoluteSize").Connect(() => this.updateDividerWidths(container)),
			);
		}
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
				if (this.theme) this.applyTextOutline(label);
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

		if (!this.Template) {
			const block = makeBlock(name, text, resolvedOptions);
			this.applyBlockTheme(block, name, resolvedOptions);
			this.configureContentSize(block);
			return block;
		}

		const container = this.Template.FindFirstChild("Blocks", true);
		if (!container?.IsA("Frame")) {
			const block = makeBlock(name, text, resolvedOptions);
			this.applyBlockTheme(block, name, resolvedOptions);
			this.configureContentSize(block);
			return block;
		}

		const block = makeBlock(name, text, resolvedOptions, this.blocks.size());
		this.applyBlockTheme(block, name, resolvedOptions);
		block.Parent = container;
		this.blocks.set(name, block);
		this.configureContentSize(block);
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

		const container = this.Template?.FindFirstChild("Blocks", true);
		if (container?.IsA("Frame")) {
			task.defer(() => {
				if (this.Template && container.Parent) this.updateDividerWidths(container);
			});
		}
		return this;
	}

	public Show(): this {
		if (this.destroyed || this.Template) return this;
		if (activeOverlay && activeOverlay !== this) activeOverlay.Hide();
		activeOverlay = this;

		const template = createHolder(this.theme, this.accentColor, this.accentGradient);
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

		// Tooltips are visual-only: they must never steal hover or pointer input from their source control.
		template.Interactable = false;
		for (const descendant of template.GetDescendants()) {
			if (descendant.IsA("GuiObject")) descendant.Interactable = false;
		}

		template.Visible = true;
		this.UpdatePosition(true);

		const scale = template.FindFirstChildOfClass("UIScale");
		if (scale?.IsA("UIScale")) {
			const openScale = this.theme ? Theme.overlay.motion.openScale : CONFIG.OpenScale;
			const openDuration = this.theme ? Theme.overlay.motion.openDuration : CONFIG.OpenDuration;
			scale.Scale = openScale;
			this.openTween?.Cancel();
			this.openTween = TweenService.Create(
				scale,
				new TweenInfo(
					openDuration,
					this.theme ? Enum.EasingStyle.Quad : Enum.EasingStyle.Back,
					Enum.EasingDirection.Out,
				),
				{ Scale: getViewportScale() },
			);
			this.openTween.Play();
		}

		this.visibleConnections.push(UserInputService.InputChanged.Connect((input) => {
			if (input.UserInputType === Enum.UserInputType.MouseMovement) {
				pointerPosition = UserInputService.GetMouseLocation();
				this.UpdatePosition(false, true);
			} else if (input.UserInputType === Enum.UserInputType.Touch) {
				pointerPosition = new Vector2(input.Position.X, input.Position.Y);
				this.UpdatePosition(false, true);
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
		if (scale && scale.IsA("UIScale")) this.visibleConnections.push(scale.GetPropertyChangedSignal("Scale").Connect(() => this.UpdatePosition(true)));
		return this;
	}

	public Hide(): this {
		for (const connection of this.visibleConnections) connection.Disconnect();
		while (this.visibleConnections.size() > 0) this.visibleConnections.pop();
		this.moveTween?.Cancel();
		this.openTween?.Cancel();
		this.openTween = undefined;
		this.rotationTween?.Cancel();
		this.moveTween = undefined;
		this.rotationTween = undefined;
		this.rotationTarget = 0;
		this.Template?.Destroy();
		this.Template = undefined;
		this.blocks.clear();
		this.lastPointerPosition = undefined;
		if (activeOverlay === this) activeOverlay = undefined;
		return this;
	}

	public Bind(): this {
		if (this.destroyed || this.bound) return this;
		this.bound = true;
		this.bindingConnections.push(this.Object.MouseEnter.Connect(() => {
			pointerPosition = UserInputService.GetMouseLocation();
			this.Show();
		}));
		this.bindingConnections.push(this.Object.MouseLeave.Connect(() => {
			task.defer(() => {
				if (this.destroyed || !this.Template) return;

				const pointer = UserInputService.GetMouseLocation();
				const position = this.Object.AbsolutePosition;
				const size = this.Object.AbsoluteSize;
				const stillInside =
					pointer.X >= position.X &&
					pointer.X <= position.X + size.X &&
					pointer.Y >= position.Y &&
					pointer.Y <= position.Y + size.Y;
				if (!stillInside) this.Hide();
			});
		}));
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

	public UpdatePosition(instant = false, pointerMoved = false): this {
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
		if (instant) template.Position = target;
		this.moveTween?.Cancel();
		this.moveTween = TweenService.Create(template, new TweenInfo(CONFIG.MoveDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Position: target,
		});
		this.moveTween.Play();

		if (pointerMoved && this.lastPointerPosition) {
			const delta = pointer.X - this.lastPointerPosition.X;
			const targetRotation = math.abs(delta) > 0.25 ? (delta > 0 ? 5 : -5) : 0;
			if (targetRotation !== this.rotationTarget) {
				this.rotationTarget = targetRotation;
				this.rotationTween?.Cancel();
				this.rotationTween = TweenService.Create(template, new TweenInfo(CONFIG.RotationDuration, Enum.EasingStyle.Quad), {
					Rotation: targetRotation,
				});
				this.rotationTween.Play();
			}
		}
		this.lastPointerPosition = pointer;
		return this;
	}

	public Destroy(): void {
		if (this.destroyed) return;
		this.Hide();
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
	Bind(object: GuiObject, builder?: OverlayBuilder, data?: Record<string, unknown>): OverlayObject;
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

	Bind(object, builder, data) {
		const overlay = this.Create(object, data);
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