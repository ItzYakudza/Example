import { GuiService, Players, RunService, UserInputService, Workspace } from "@rbxts/services";
import { create } from "@rbxts/vide";
import { ServiceModule } from "shared/Bootstrap";
import { Theme } from "client/ui/theme/Theme";
import { Rainbow } from "client/ui/utils/Rainbow";
import { ShineEffect } from "client/ui/utils/ShineEffect";
import { advanceSpring, SpringState } from "client/ui/utils/spring";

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
	/** Aligns text inside an icon/text row. */
	alignment?: "Left" | "Center" | "Right";
	/** Plays a diagonal shine sweep while this overlay is visible. */
	shineAnimation?: boolean;
	maxWidth?: number;
	/** Tints the text with a gradient (the text color should stay white/neutral for a true gradient). */
	gradient?: ColorSequence;
	/** Overrides the default text outline color. */
	strokeColor?: Color3;
	/** Overrides the text outline thickness. 0 disables the outline. */
	strokeThickness?: number;
	/** Animates the text with the shared rainbow gradient. */
	rainbow?: boolean;
}

export type OverlayBuilder = (overlay: OverlayObject) => void;
export type DynamicTextUpdater = () => string;

const CONFIG = {
	ReferenceHeight: 1080,
	MinScale: 0.65,
	MaxScale: 1.35,
	DefaultWidth: 302,
	PointerGap: 14,
	ScreenPadding: 10,
<<<<<<< HEAD
	/** Pop-in starts small and springs past 1.0 before settling (the bouncy Pet Simulator feel). */
	OpenScale: 0.55,
	SwitchScale: 0.9,
	/** A tooltip shown within this window after another one reuses its position and skips the exit animation. */
	SwitchWindow: 0.12,
	OpenTilt: 4,
	FollowOmega: 30,
	FollowRatio: 0.82,
	ScaleOmega: 34,
	ScaleRatio: 0.46,
	TiltOmega: 22,
	TiltRatio: 0.55,
	/** Degrees of tilt per px/s of horizontal pointer speed, so the card leans into the movement. */
	TiltPerSpeed: 0.0035,
	MaxTilt: 7,
	/** Impulse that makes the card "bump" when its content changes while it is open. */
	BumpImpulse: 0.9,
	BumpCooldown: 0.5,
	ExitDuration: 0.1,
	ExitScale: 0.78,
	ExitTilt: 3,
=======
	OpenScale: 0.9,
	OpenDuration: 0.09,
	SwitchScale: 0.94,
	SwitchDuration: 0.075,
	FollowDuration: 0.08,
>>>>>>> b2c3563afc54031aebf907085c1c0b0fe4fbce4e
	ValidateInterval: 0.15,
	Offscreen: -10000,
};

const WHITE = Color3.fromRGB(255, 255, 255);
const BLACK = Color3.fromRGB(0, 0, 0);

type PointerMode = "Mouse" | "Touch" | "Selection";

interface OverlayStyle {
	background: Color3;
	backgroundBottom?: Color3;
	strokeColor: Color3;
	strokeThickness: number;
	rarityColor: Color3;
	shadow: boolean;
	corner: number;
	paddingX: number;
	paddingY: number;
	gap: number;
	maxWidth: number;
	dividerColor: Color3;
	dividerHeight: number;
	textColor: Color3;
	textSize: number;
	titleSize: number;
	textStroke?: Color3;

	wrap: boolean;
	truncate: boolean;
	centered: boolean;
	font: Font;
	titleFont: Font;
}

interface BlockEntry {
	name: string;
	text: string;
	options?: OverlayBlockOptions;
	frame?: Frame;
	label?: TextLabel;
}

const player = Players.LocalPlayer;
const objects = new Map<GuiObject, OverlayObject>();
let screenGui: ScreenGui | undefined;
let activeOverlay: OverlayObject | undefined;
let pointerPosition = UserInputService.GetMouseLocation();
let lastPointerMode: PointerMode = "Mouse";
let lastHiddenAt = -math.huge;
let lastHiddenPosition = Vector2.zero;

// ---------------------------------------------------------------------------
// Exit animation: a hidden tooltip is detached and shrinks away instead of vanishing in one frame.
// ---------------------------------------------------------------------------
interface Ghost {
	holder: Frame;
	scale: UIScale;
	startScale: number;
	startTilt: number;
	tiltDirection: number;
	startedAt: number;
}
const ghosts: Ghost[] = [];
let ghostConnection: RBXScriptConnection | undefined;

function destroyGhost(ghost: Ghost): void {
	ghost.holder.Destroy();
}

function clearGhosts(): void {
	for (const ghost of ghosts) destroyGhost(ghost);
	while (ghosts.size() > 0) ghosts.pop();
	ghostConnection?.Disconnect();
	ghostConnection = undefined;
}

function stepGhosts(): void {
	const now = os.clock();
	for (let index = ghosts.size() - 1; index >= 0; index--) {
		const ghost = ghosts[index];
		const alpha = math.clamp((now - ghost.startedAt) / CONFIG.ExitDuration, 0, 1);
		if (alpha >= 1 || !ghost.holder.Parent) {
			destroyGhost(ghost);
			ghosts.remove(index);
			continue;
		}
		const eased = alpha * alpha;
		ghost.scale.Scale = ghost.startScale * (1 - (1 - CONFIG.ExitScale) * eased);
		ghost.holder.Rotation = ghost.startTilt + ghost.tiltDirection * CONFIG.ExitTilt * eased;
	}
	if (ghosts.size() === 0) {
		ghostConnection?.Disconnect();
		ghostConnection = undefined;
	}
}

function spawnGhost(holder: Frame, scale: UIScale, tilt: number, tiltDirection: number): void {
	holder.Interactable = false;
	ghosts.push({ holder, scale, startScale: scale.Scale, startTilt: tilt, tiltDirection, startedAt: os.clock() });
	if (!ghostConnection) ghostConnection = RunService.RenderStepped.Connect(stepGhosts);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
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

/** Checks the source object's bounds. GetMouseLocation uses screen coordinates;
 * GuiBase2d.AbsolutePosition uses CoreUISafeInsets coordinates. */
function pointInside(object: GuiObject, point: Vector2, fromMouseLocation = false): boolean {
	const relative = fromMouseLocation ? point.sub(GuiService.GetGuiInset()[0]) : point;
	const position = object.AbsolutePosition;
	const size = object.AbsoluteSize;
	const pad = 6;

	return (
		relative.X >= position.X - pad &&
		relative.X <= position.X + size.X + pad &&
		relative.Y >= position.Y - pad &&
		relative.Y <= position.Y + size.Y + pad
	);
}

/** False when the source control was destroyed or one of its ancestors is hidden (for example, a closed window). */
function isObjectShown(object: GuiObject): boolean {
	if (!object.IsDescendantOf(player)) return false;
	let current: Instance | undefined = object;
	while (current !== undefined && !current.IsA("PlayerGui")) {
		if (current.IsA("GuiObject") && !current.Visible) return false;
		if (current.IsA("ScreenGui") && !current.Enabled) return false;
		current = current.Parent;
	}
	return true;
}

function resolveStyle(background: Color3, outline: Color3, rarity: Color3, backgroundBottom?: Color3, shadow = true, textOutlineColor?: Color3): OverlayStyle {
	return {
		background,
		backgroundBottom,
		strokeColor: outline,
		strokeThickness: 3,
		rarityColor: rarity,
		shadow,
		corner: 14,
		paddingX: 16,
		paddingY: 9,
		gap: 3,
		maxWidth: CONFIG.DefaultWidth,
		dividerColor: Color3.fromRGB(196, 203, 224),
		dividerHeight: 2,
		textColor: Color3.fromRGB(40, 40, 40),
		textSize: 20,
		titleSize: 28,
		textStroke: textOutlineColor,
		wrap: true,
		truncate: false,
		centered: true,
		font: Theme.fonts.bold,
		titleFont: Theme.fonts.display,
	};
}

// ---------------------------------------------------------------------------
// View construction
// ---------------------------------------------------------------------------
function buildDivider(style: OverlayStyle): Frame {
	const lineHeight = math.max(1, style.dividerHeight);
	return create("Frame")({
		Name: "Div",
		Size: UDim2.fromOffset(140, lineHeight + 4),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ZIndex: 2,
		[0]: create("Frame")({
			Name: "Line",
			AnchorPoint: new Vector2(0.5, 0.5),
			Position: UDim2.fromScale(0.5, 0.5),
			Size: new UDim2(1, 0, 0, lineHeight),
			BackgroundColor3: style.dividerColor,
			BorderSizePixel: 0,
			ZIndex: 2,
			[0]: create("UICorner")({ CornerRadius: new UDim(0.5, 0) }),
		}),
	});
}

function buildLabel(entry: BlockEntry, style: OverlayStyle, maxTextWidth: number): TextLabel {
	const options = entry.options;
	const isTitle = entry.name === "Title";
	const size = options?.textSize ?? (isTitle ? style.titleSize : style.textSize);
	const font = options?.font !== undefined ? Font.fromEnum(options.font) : isTitle ? style.titleFont : style.font;
	const textColor = options?.textColor ?? style.textColor;

	const gradient = options?.gradient;

	const strokeColor = options?.strokeColor ?? style.textStroke;
	const defaultThickness = style.textStroke !== undefined ? math.max(1.5, size * 0.1) : 0;
	const strokeThickness = options?.strokeThickness ?? defaultThickness;
	const hasStroke = strokeColor !== undefined && strokeThickness > 0;

	const label = create("TextLabel")({
		Name: "Title",
		Size: UDim2.fromOffset(0, 0),
		AutomaticSize: Enum.AutomaticSize.XY,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		RichText: true,
		TextWrapped: style.wrap,
		TextTruncate: style.truncate ? Enum.TextTruncate.AtEnd : Enum.TextTruncate.None,
		Text: entry.text,
		TextSize: size,
		FontFace: font,
		TextColor3: textColor,
		TextXAlignment: options?.alignment === "Left" ? Enum.TextXAlignment.Left : options?.alignment === "Right" ? Enum.TextXAlignment.Right : Enum.TextXAlignment.Center,
		TextYAlignment: Enum.TextYAlignment.Center,
		ZIndex: 2,
		[0]: create("UISizeConstraint")({ MaxSize: new Vector2(math.max(1, options?.maxWidth ?? maxTextWidth), 10000) }),
	});
	if (hasStroke) {
		create("UIStroke")({
			Color: strokeColor,
			Thickness: strokeThickness,
			LineJoinMode: Enum.LineJoinMode.Bevel,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
		}).Parent = label;
	}
	if (gradient !== undefined) {
		create("UIGradient")({ Color: gradient, Rotation: 90 }).Parent = label;
	}
	if (options?.rainbow) Rainbow.Apply(label, 0.35);
	return label;
}

function buildBlock(entry: BlockEntry, style: OverlayStyle, order: number): Frame {
	if (entry.name === "Div") {
		const divider = buildDivider(style);
		divider.LayoutOrder = order;
		return divider;
	}

	const options = entry.options;
	const maxTextWidth = style.maxWidth - style.paddingX * 2;
	const block = create("Frame")({
		Name: entry.name,
		LayoutOrder: order,
		Size: UDim2.fromOffset(0, 0),
		AutomaticSize: Enum.AutomaticSize.XY,
		BorderSizePixel: 0,
		BackgroundColor3: options?.backgroundColor ?? WHITE,
		BackgroundTransparency: options?.backgroundColor !== undefined ? 0 : 1,
		ZIndex: 2,
	});

	if (options?.icon !== undefined) {
		const iconSize = options.iconSize ?? 30;
		const iconWidth = iconSize + 8;
		const row = create("Frame")({
			Name: "Content",
			Size: UDim2.fromOffset(0, 0),
			AutomaticSize: Enum.AutomaticSize.XY,
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			ZIndex: 2,
			[0]: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalAlignment: options.alignment === "Left" ? Enum.HorizontalAlignment.Left : options.alignment === "Right" ? Enum.HorizontalAlignment.Right : Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				SortOrder: Enum.SortOrder.LayoutOrder,
				Padding: new UDim(0, 8),
			}),
			[1]: create("ImageLabel")({
				Name: "Icon",
				Size: UDim2.fromOffset(iconSize, iconSize),
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				Image: options.icon,
				ImageColor3: options.iconColor ?? WHITE,
				ScaleType: Enum.ScaleType.Fit,
				LayoutOrder: options.iconSide === "Right" ? 2 : 0,
				ZIndex: 2,
			}),
		});
		const label = buildLabel(entry, style, maxTextWidth - iconWidth);
		// Keep the label content-sized. The fixed-width row handles alignment, while the
		// layout centers/anchors the compact icon+text group instead of stretching it left.
		label.LayoutOrder = options.iconSide === "Right" ? 0 : 1;
		label.Parent = row;
		row.Parent = block;

		entry.label = label;
	} else {
		const label = buildLabel(entry, style, maxTextWidth);
		label.Parent = block;
		entry.label = label;

	}

	entry.frame = block;
	return block;
}

function buildHolder(style: OverlayStyle): { holder: Frame; blocks: Frame; scale: UIScale } {
	const layout = create("UIListLayout")({
		FillDirection: Enum.FillDirection.Vertical,
		HorizontalAlignment: style.centered ? Enum.HorizontalAlignment.Center : Enum.HorizontalAlignment.Left,
		VerticalAlignment: Enum.VerticalAlignment.Top,
		SortOrder: Enum.SortOrder.LayoutOrder,
		Padding: new UDim(0, style.gap),
	});
	const padding = create("UIPadding")({
		PaddingTop: new UDim(0, style.paddingY),
		PaddingBottom: new UDim(0, style.paddingY),
		PaddingLeft: new UDim(0, style.paddingX),
		PaddingRight: new UDim(0, style.paddingX),
	});

	const outlineStroke = create("UIStroke")({
		Name: "Outline",
		ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		LineJoinMode: Enum.LineJoinMode.Round,
		Color: style.strokeColor,
		Thickness: 3,
		ZIndex: 1,
	});
	const rarityStroke = create("UIStroke")({
		Name: "RarityOutline",
		ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		LineJoinMode: Enum.LineJoinMode.Round,
		Color: style.rarityColor,
		Thickness: 6,
		ZIndex: 0,
	});

	const surface = create("Frame")({
		Name: "Surface",
		Size: UDim2.fromOffset(0, 0),
		AutomaticSize: Enum.AutomaticSize.XY,
		BackgroundColor3: WHITE,
		BorderSizePixel: 0,
		ZIndex: 1,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, style.corner) }),
		[1]: outlineStroke,
		[2]: rarityStroke,
		[3]: create("UIGradient")({ Color: new ColorSequence(style.background, style.backgroundBottom ?? style.background), Rotation: 90 }),
	});

	// Children live in their own transparent frame so the surface gradient never tints text.
	const blocks = create("Frame")({
		Name: "Blocks",
		Size: UDim2.fromOffset(0, 0),
		AutomaticSize: Enum.AutomaticSize.XY,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ZIndex: 2,
		[0]: layout,
		[1]: padding,
	});

	const shadow = create("ImageLabel")({
		Name: "Shadow",
		Visible: style.shadow,
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: UDim2.fromScale(0.5, 0.5),
		Size: new UDim2(1, 35, 1, 35),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ZIndex: 0,
		Image: "rbxassetid://99352353272025",
		ImageColor3: BLACK,
		ImageTransparency: 0.68,
		ScaleType: Enum.ScaleType.Slice,
		SliceCenter: new Rect(50, 50, 150, 150),
		SliceScale: 0.8,
	});

	const scale = create("UIScale")({ Scale: 1 });
	const holder = create("Frame")({
		Name: "Holder",
		AnchorPoint: Vector2.zero,
		Position: UDim2.fromOffset(CONFIG.Offscreen, CONFIG.Offscreen),
		Size: UDim2.fromOffset(0, 0),
		AutomaticSize: Enum.AutomaticSize.XY,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Interactable: false,
		ZIndex: 1,
		[0]: scale,
		[1]: shadow,
		[2]: surface,
	});
	blocks.Parent = surface;
	return { holder, blocks, scale };
}

// ---------------------------------------------------------------------------
// OverlayObject
// ---------------------------------------------------------------------------
export class OverlayObject {
	public readonly Object: GuiObject;
	public Data: Record<string, unknown>;
	public Template?: Frame;

	private entries: BlockEntry[] = [];
	private dynamicText = new Map<string, DynamicTextUpdater>();
	private readonly bindingConnections: RBXScriptConnection[] = [];
	private readonly visibleConnections: RBXScriptConnection[] = [];
	private builder?: OverlayBuilder;
	private backgroundColor = WHITE;
	private outlineColor = BLACK;
	private rarityColor = WHITE;
	private backgroundBottom?: Color3;
	private shadowEnabled = true;
	private textOutlineColor?: Color3;
	private container?: Frame;
	private uiScale?: UIScale;
<<<<<<< HEAD
=======
	private shineClip?: Frame;
	private openTween?: Tween;
	private positionTween?: Tween;
	private positionTweenTarget?: Vector2;
>>>>>>> b2c3563afc54031aebf907085c1c0b0fe4fbce4e
	private style: OverlayStyle = resolveStyle(WHITE, BLACK, WHITE);
	private pointerMode: PointerMode = "Mouse";
	private ready = false;
	private quickSwitch = false;
<<<<<<< HEAD
	private currentPosition = Vector2.zero;
	private anchorX = 0;
	private lastBumpAt = -math.huge;
	private anchorY = 0;
	private readonly posX: SpringState = { value: 0, velocity: 0, target: 0 };
	private readonly posY: SpringState = { value: 0, velocity: 0, target: 0 };
	private readonly scaleSpring: SpringState = { value: 1, velocity: 0, target: 1 };
	private readonly tiltSpring: SpringState = { value: 0, velocity: 0, target: 0 };
=======
>>>>>>> b2c3563afc54031aebf907085c1c0b0fe4fbce4e
	private validateElapsed = 0;
	private waitFrames = 0;
	private destroyed = false;
	private bound = false;

	public constructor(object: GuiObject, data?: Record<string, unknown>) {
		this.Object = object;
		this.Data = data ?? {};
	}

	/** Sets the tooltip surface color. Defaults to white. */
	public SetBackgroundColor(color: Color3 = WHITE): this {
		this.backgroundColor = color;
		return this;
	}

	/** Sets an optional vertical background gradient without changing the base color. */
	public SetBackgroundGradient(bottomColor?: Color3): this {
		this.backgroundBottom = bottomColor;
		return this;
	}

	/** Enables or disables the tooltip shadow. */
	public SetShadowEnabled(enabled: boolean): this {
		this.shadowEnabled = enabled;
		return this;
	}

	/** Sets the default outline color for tooltip text. Individual blocks can override it. */
	public SetTextOutlineColor(color: Color3 = BLACK): this {
		this.textOutlineColor = color;
		return this;
	}

	/** Sets the standard outer outline color. Defaults to black and clears the rarity override. */
	public SetOutlineColor(color: Color3 = BLACK): this {
		this.outlineColor = color;
		return this;
	}

	/** Overrides the outer outline with a rarity color. Defaults to white. */
	public SetRarityColor(color: Color3 = WHITE): this {
		this.rarityColor = color;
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

	/** The builder runs on every Show and fully defines the content: blocks from earlier shows are discarded first. */
	public SetBuilder(builder: OverlayBuilder): this {
		this.builder = builder;
		return this;
	}

	// ---- Blocks ----------------------------------------------------------
	private findEntry(name: string): BlockEntry | undefined {
		for (const entry of this.entries) if (entry.name === name) return entry;
		return undefined;
	}

	private entryVisible(entry: BlockEntry): boolean {
		return entry.text !== "" || entry.options?.icon !== undefined;
	}

	private instantiate(entry: BlockEntry): Frame {
		entry.frame?.Destroy();
		entry.frame = undefined;
		entry.label = undefined;
		const index = this.entries.indexOf(entry);
		const block = buildBlock(entry, this.style, index);
		if (entry.name !== "Div") block.Visible = this.entryVisible(entry);
		if (this.container) block.Parent = this.container;
		return block;
	}

	/** Dividers only appear between two visible content blocks, so empty rows never leave stray lines. */
	private refreshDividers(): void {
		let pending: BlockEntry | undefined;
		let hasContent = false;
		let maxRowWidth = 140;
		const scale = math.max(this.uiScale?.Scale ?? getViewportScale(), 0.01);

		for (const entry of this.entries) {
			if (entry.name !== "Div" && this.entryVisible(entry) && entry.frame) {
				maxRowWidth = math.max(maxRowWidth, entry.frame.AbsoluteSize.X / scale);
			}
		}

		for (const entry of this.entries) {
			if (entry.name === "Div") {
				if (entry.frame) {
					entry.frame.Visible = false;
					entry.frame.Size = UDim2.fromOffset(maxRowWidth, entry.frame.Size.Y.Offset);
				}
				pending = entry;
				continue;
			}
			if (!this.entryVisible(entry)) continue;
			if (pending?.frame && hasContent) pending.frame.Visible = true;
			pending = undefined;
			hasContent = true;
		}
	}

	public AddBlock(name: string, text = name, options?: OverlayBlockOptions): Frame {
		let entry = name === "Div" ? undefined : this.findEntry(name);
		if (entry) {
			entry.text = text;
			if (options) entry.options = { ...options };
			return this.instantiate(entry);
		}
		entry = { name, text, options: options ? { ...options } : undefined };
		this.entries.push(entry);
		if (!this.Template) return buildBlock(entry, this.style, this.entries.size() - 1);
		const block = this.instantiate(entry);
		this.refreshDividers();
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
		const frame = this.findEntry(name)?.frame;
		if (!frame) return undefined;
		return childName ? frame.FindFirstChild(childName, true) ?? undefined : frame;
	}

	public SetHolder(name: string, text: string): this {
		let entry = this.findEntry(name);
		if (!entry) {
			entry = { name, text };
			this.entries.push(entry);
			if (this.Template) this.instantiate(entry);
		}
		if (entry.text !== text || (entry.label && entry.label.Text !== text)) {
			const changedWhileOpen = this.ready && entry.text !== text;
			entry.text = text;
			if (entry.label && entry.label.Text !== text) entry.label.Text = text;
			if (entry.frame && name !== "Div") entry.frame.Visible = this.entryVisible(entry);
			this.refreshDividers();
			// Late data (for example the Exist counter arriving) makes the card pulse so the change is noticed.
			if (changedWhileOpen && os.clock() - this.lastBumpAt > CONFIG.BumpCooldown) {
				this.lastBumpAt = os.clock();
				this.scaleSpring.velocity += CONFIG.BumpImpulse;
			}
		}
		return this;
	}

	public SetTextSize(name: string, size: number): this {
		const entry = this.findEntry(name);
		if (!entry) return this;
		entry.options = { ...(entry.options ?? {}), textSize: size };
		if (entry.label) entry.label.TextSize = size;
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

	// ---- Lifecycle -------------------------------------------------------
	public Show(): this {
		if (this.destroyed || this.Template) return this;
		if (activeOverlay && activeOverlay !== this) activeOverlay.Hide(true);
		activeOverlay = this;

		this.style = resolveStyle(this.backgroundColor, this.outlineColor, this.rarityColor, this.backgroundBottom, this.shadowEnabled, this.textOutlineColor);
		const { holder, blocks, scale } = buildHolder(this.style);
		holder.Name = "Overlay_" + this.Object.Name;
		holder.Parent = getScreenGui();
		this.Template = holder;
		this.container = blocks;
		this.uiScale = scale;
		this.ready = false;
		this.validateElapsed = 0;
		this.waitFrames = 0;
		this.pointerMode = lastPointerMode;
		if (this.pointerMode === "Mouse") pointerPosition = UserInputService.GetMouseLocation();
		this.quickSwitch = os.clock() - lastHiddenAt < CONFIG.SwitchWindow;
		if (this.quickSwitch) clearGhosts();
		// Stay offscreen until AutomaticSize has produced the real size; the first visible frame is already placed correctly.
		holder.AnchorPoint = Vector2.zero;
		holder.Position = UDim2.fromOffset(CONFIG.Offscreen, CONFIG.Offscreen);
		const viewportScale = getViewportScale();
		this.scaleSpring.value = viewportScale * (this.quickSwitch ? CONFIG.SwitchScale : CONFIG.OpenScale);
		this.scaleSpring.target = viewportScale;
		this.scaleSpring.velocity = 0;
		this.tiltSpring.value = 0;
		this.tiltSpring.target = 0;
		this.tiltSpring.velocity = 0;
		scale.Scale = this.scaleSpring.value;

		if (this.builder) {
			this.entries = [];
			this.dynamicText.clear();
			this.builder(this);
		} else {
			for (const entry of this.entries) this.instantiate(entry);
		}
		this.RefreshAll();
		this.refreshDividers();

		if (this.entries.some(entry => entry.options?.shineAnimation === true)) {
			const surface = holder.FindFirstChild("Surface");
			if (surface?.IsA("Frame")) {
				// Keep the animated sweep outside the AutomaticSize hierarchy.
				const clip = create("Frame")({
					Name: "ShineClip",
					Size: UDim2.fromOffset(surface.AbsoluteSize.X, surface.AbsoluteSize.Y),
					BackgroundTransparency: 1,
					BorderSizePixel: 0,
					ClipsDescendants: true,
					Interactable: false,
					Active: false,
					ZIndex: 4,
				});
				clip.Parent = getScreenGui();
				const shine = ShineEffect({ visible: true, duration: 1.35, delay: 0.1 });
				shine.Size = new UDim2(0.42, 0, 1, 0);
				shine.ZIndex = 1;
				shine.Interactable = false;
				shine.Active = false;
				shine.Parent = clip;
				this.shineClip = clip;
			}
		}

		// Tooltips are visual-only: they must never steal hover or pointer input from their source control.
		for (const descendant of holder.GetDescendants()) {
			if (descendant.IsA("GuiObject")) descendant.Interactable = false;
		}

		this.visibleConnections.push(RunService.RenderStepped.Connect((deltaTime) => this.step(deltaTime)));
		return this;
	}

	/** `instant` skips the exit animation (used when another tooltip takes over or the source is gone). */
	public Hide(instant = false): this {
		for (const connection of this.visibleConnections) connection.Disconnect();
		while (this.visibleConnections.size() > 0) this.visibleConnections.pop();
<<<<<<< HEAD
		const template = this.Template;
		const scale = this.uiScale;
		if (template && this.ready) {
			lastHiddenPosition = this.currentPosition;
			lastHiddenAt = os.clock();
		}
		if (template && scale && this.ready && !instant) {
			spawnGhost(template, scale, template.Rotation, this.tiltSpring.velocity >= 0 ? 1 : -1);
		} else {
			template?.Destroy();
		}
=======
		this.openTween?.Cancel();
		this.openTween = undefined;
		if (this.Template && this.ready) {
			const position = this.Template.Position;
			lastHiddenPosition = new Vector2(position.X.Offset, position.Y.Offset);
			lastHiddenAt = os.clock();
		}
		this.positionTween?.Cancel();
		this.positionTween?.Destroy();
		this.positionTween = undefined;
		this.positionTweenTarget = undefined;
		this.shineClip?.Destroy();
		this.shineClip = undefined;
		this.Template?.Destroy();
>>>>>>> b2c3563afc54031aebf907085c1c0b0fe4fbce4e
		this.Template = undefined;
		this.container = undefined;
		this.uiScale = undefined;
		this.ready = false;
		for (const entry of this.entries) {
			entry.frame = undefined;
			entry.label = undefined;
		}
		if (activeOverlay === this) activeOverlay = undefined;
		return this;
	}

	public Bind(): this {
		if (this.destroyed || this.bound) return this;
		this.bound = true;
		const object = this.Object;

		this.bindingConnections.push(object.MouseEnter.Connect(() => {
			lastPointerMode = "Mouse";
			pointerPosition = UserInputService.GetMouseLocation();
			this.Show();
		}));
		this.bindingConnections.push(object.MouseLeave.Connect(() => {
			// A child control can steal the hover from its parent; only hide when the pointer really left.
			task.defer(() => {
				if (this.destroyed || !this.Template || this.pointerMode !== "Mouse") return;
				if (!pointInside(object, UserInputService.GetMouseLocation(), true)) this.Hide(!isObjectShown(object));
			});
		}));
		this.bindingConnections.push(object.SelectionGained.Connect(() => {
			lastPointerMode = "Selection";
			pointerPosition = object.AbsolutePosition.add(object.AbsoluteSize.mul(0.5));
			this.Show();
		}));
		this.bindingConnections.push(object.SelectionLost.Connect(() => this.Hide()));
		this.bindingConnections.push(object.InputBegan.Connect((input) => {
			if (input.UserInputType !== Enum.UserInputType.Touch) return;
			lastPointerMode = "Touch";
			pointerPosition = new Vector2(input.Position.X, input.Position.Y);
			this.Show();
		}));
		this.bindingConnections.push(object.Destroying.Connect(() => this.Destroy()));
		return this;
	}

	private currentPointer(): Vector2 {
		if (this.pointerMode === "Mouse") pointerPosition = UserInputService.GetMouseLocation();
		return pointerPosition;
	}

	/** Returns the anchor corner and its screen position, keeping that corner beside the pointer. */
	private computeTarget(unscaledSize: Vector2): { position: Vector2; anchorPoint: Vector2 } {
		const camera = Workspace.CurrentCamera;
		const pointer = this.currentPointer();
		if (!camera) return { position: pointer, anchorPoint: Vector2.zero };

		const viewport = camera.ViewportSize;
		const size = unscaledSize.mul(getViewportScale());
		const padding = CONFIG.ScreenPadding;
		const gap = CONFIG.PointerGap;
		const rightSpace = viewport.X - padding - (pointer.X + gap);
		const leftSpace = pointer.X - gap - padding;
		const belowSpace = viewport.Y - padding - (pointer.Y + gap);
		const aboveSpace = pointer.Y - gap - padding;
		const flipX = size.X > rightSpace && (size.X <= leftSpace || leftSpace > rightSpace);
		const flipY = size.Y > belowSpace && (size.Y <= aboveSpace || aboveSpace > belowSpace);
		const anchorPoint = new Vector2(flipX ? 1 : 0, flipY ? 1 : 0);

		const rawX = pointer.X + (flipX ? -gap : gap);
		const rawY = pointer.Y + (flipY ? -gap : gap);
		const minX = flipX ? math.min(size.X + padding, viewport.X - padding) : padding;
		const maxX = flipX ? viewport.X - padding : math.max(padding, viewport.X - size.X - padding);
		const minY = flipY ? math.min(size.Y + padding, viewport.Y - padding) : padding;
		const maxY = flipY ? viewport.Y - padding : math.max(padding, viewport.Y - size.Y - padding);
		return {
			position: new Vector2(math.clamp(rawX, minX, maxX), math.clamp(rawY, minY, maxY)),
			anchorPoint,
		};
	}

	private step(deltaTime: number): void {
		const template = this.Template;
		const scale = this.uiScale;
		if (!template || !scale) return;

		const currentScale = math.max(scale.Scale, 0.01);
		const unscaled = template.AbsoluteSize.div(currentScale);

		const surface = template.FindFirstChild("Surface");
		if (this.shineClip && surface?.IsA("Frame")) {
			const position = template.Position;
			this.shineClip.Position = UDim2.fromOffset(
				position.X.Offset - template.AnchorPoint.X * template.AbsoluteSize.X,
				position.Y.Offset - template.AnchorPoint.Y * template.AbsoluteSize.Y,
			);
			this.shineClip.Size = UDim2.fromOffset(surface.AbsoluteSize.X, surface.AbsoluteSize.Y);
		}

		if (!this.ready) {
			// AutomaticSize needs a layout pass before the real size is known; stay offscreen until then.
			if (unscaled.X <= 1 || unscaled.Y <= 1) {
				// Safety net: if the layout does not resolve while parked offscreen, let it measure beside the pointer.
				this.waitFrames++;
				if (this.waitFrames === 3) {
					const pointer = this.currentPointer();
					template.Position = UDim2.fromOffset(pointer.X, pointer.Y);
				}
				return;
			}
			this.ready = true;
			const target = this.computeTarget(unscaled);
			this.anchorX = target.anchorPoint.X;
			this.anchorY = target.anchorPoint.Y;
			template.AnchorPoint = target.anchorPoint;
<<<<<<< HEAD
			const start = this.quickSwitch ? lastHiddenPosition : target.position;
			this.posX.value = start.X;
			this.posY.value = start.Y;
			this.posX.velocity = 0;
			this.posY.velocity = 0;
			this.posX.target = target.position.X;
			this.posY.target = target.position.Y;
			// Pop in with a small twist that unwinds as the scale springs past 1.0.
			this.tiltSpring.value = this.quickSwitch ? 0 : (this.anchorX === 1 ? -CONFIG.OpenTilt : CONFIG.OpenTilt);
			this.currentPosition = new Vector2(this.posX.value, this.posY.value);
			template.Position = UDim2.fromOffset(this.currentPosition.X, this.currentPosition.Y);
			template.Rotation = this.tiltSpring.value;
=======
			const initialPosition = this.quickSwitch ? lastHiddenPosition : target.position;
			template.Position = UDim2.fromOffset(initialPosition.X, initialPosition.Y);
>>>>>>> b2c3563afc54031aebf907085c1c0b0fe4fbce4e
			this.refreshDividers();
			return;
		}

		this.UpdatePosition(false);

		this.validateElapsed += deltaTime;
		if (this.validateElapsed >= CONFIG.ValidateInterval) {
			this.validateElapsed = 0;
			const shown = isObjectShown(this.Object);
			const inside = this.pointerMode !== "Mouse" || pointInside(this.Object, this.currentPointer(), true);
			if (!shown || !inside) {
				this.Hide(!shown);
				return;
			}
			this.RefreshAll();
		}
	}

<<<<<<< HEAD
	/** Springs the tooltip toward the pointer and leans it into the movement. `instant` skips smoothing. */
	public UpdatePosition(instant = false, deltaTime = 1 / 60): this {
=======
	/** Moves the tooltip toward the pointer with a cancellable TweenService animation. */
	public UpdatePosition(instant = false): this {
>>>>>>> b2c3563afc54031aebf907085c1c0b0fe4fbce4e
		const template = this.Template;
		const scale = this.uiScale;
		if (!template || !scale || !this.ready) return this;

		const unscaled = template.AbsoluteSize.div(math.max(scale.Scale, 0.01));
		const target = this.computeTarget(unscaled);
<<<<<<< HEAD

		// Flipping to the other side of the pointer changes the anchor corner. Snap there (a glide would
		// slide the card across the cursor) and bump the scale so the jump reads as a deliberate re-pop.
		if (target.anchorPoint.X !== this.anchorX || target.anchorPoint.Y !== this.anchorY) {
			this.anchorX = target.anchorPoint.X;
			this.anchorY = target.anchorPoint.Y;
			template.AnchorPoint = target.anchorPoint;
			this.posX.value = target.position.X;
			this.posY.value = target.position.Y;
			this.posX.velocity = 0;
			this.posY.velocity = 0;
			this.scaleSpring.velocity += CONFIG.BumpImpulse;
		}

		this.posX.target = target.position.X;
		this.posY.target = target.position.Y;
		if (instant) {
			this.posX.value = target.position.X;
			this.posY.value = target.position.Y;
			this.posX.velocity = 0;
			this.posY.velocity = 0;
		} else {
			advanceSpring(this.posX, CONFIG.FollowOmega, CONFIG.FollowRatio, deltaTime);
			advanceSpring(this.posY, CONFIG.FollowOmega, CONFIG.FollowRatio, deltaTime);
		}

		this.scaleSpring.target = getViewportScale();
		advanceSpring(this.scaleSpring, CONFIG.ScaleOmega, CONFIG.ScaleRatio, deltaTime);
		scale.Scale = math.max(this.scaleSpring.value, 0.05);

		this.tiltSpring.target = instant ? 0 : math.clamp(this.posX.velocity * CONFIG.TiltPerSpeed, -CONFIG.MaxTilt, CONFIG.MaxTilt);
		advanceSpring(this.tiltSpring, CONFIG.TiltOmega, CONFIG.TiltRatio, deltaTime);
		template.Rotation = this.tiltSpring.value;

		this.currentPosition = new Vector2(this.posX.value, this.posY.value);
		const moving = math.abs(this.posX.velocity) + math.abs(this.posY.velocity) > 4;
		// Whole pixels keep text crisp when the card is at rest; while it moves the sub-pixel motion looks smoother.
		template.Position = moving
			? UDim2.fromOffset(this.currentPosition.X, this.currentPosition.Y)
			: UDim2.fromOffset(math.round(this.currentPosition.X), math.round(this.currentPosition.Y));
=======
		template.AnchorPoint = target.anchorPoint;

		if (instant) {
			this.positionTween?.Cancel();
			this.positionTween?.Destroy();
			this.positionTween = undefined;
			this.positionTweenTarget = undefined;
			template.Position = UDim2.fromOffset(math.round(target.position.X), math.round(target.position.Y));
			return this;
		}

		const previousTarget = this.positionTweenTarget;
		if (previousTarget && target.position.sub(previousTarget).Magnitude < 2) return this;

		this.positionTween?.Cancel();
		this.positionTween?.Destroy();
		this.positionTweenTarget = target.position;
		const tween = TweenService.Create(
			template,
			new TweenInfo(CONFIG.FollowDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Position: UDim2.fromOffset(math.round(target.position.X), math.round(target.position.Y)) },
		);
		this.positionTween = tween;
		tween.Completed.Once(() => {
			if (this.positionTween !== tween) return;
			this.positionTween = undefined;
			tween.Destroy();
		});
		tween.Play();
>>>>>>> b2c3563afc54031aebf907085c1c0b0fe4fbce4e
		return this;
	}

	public Destroy(): void {
		if (this.destroyed) return;
		this.Hide(true);
		for (const connection of this.bindingConnections) connection.Disconnect();
		while (this.bindingConnections.size() > 0) this.bindingConnections.pop();
		this.destroyed = true;
		this.entries = [];
		this.dynamicText.clear();
		objects.delete(this.Object);
	}
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------
function hideAll(): void {
	activeOverlay?.Hide(true);
	clearGhosts();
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
				lastPointerMode = "Mouse";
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
			if (!pointInside(active.Object, point)) active.Hide();
		});
		UserInputService.WindowFocusReleased.Connect(hideAll);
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
		hideAll();
	},

	GetHoverGui() {
		return getScreenGui();
	},
};