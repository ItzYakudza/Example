import { GuiService, Players, TweenService, UserInputService, Workspace } from "@rbxts/services";
import { onFrame } from "client/ui/utils/frameLoop";
import { create } from "@rbxts/vide";
import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Theme } from "client/ui/theme/Theme";
import { Rainbow } from "client/ui/utils/Rainbow";
import { TextShine } from "client/ui/utils/TextShine";
import { ShineEffect } from "client/ui/utils/ShineEffect";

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
	/** Sweeps a soft white highlight across the text from left to right. */
	textShine?: boolean;
}

export type OverlayBuilder = (overlay: OverlayObject) => void;
export type DynamicTextUpdater = () => string;

const DEBUG_OVERLAY = false;

const CONFIG = {
	ReferenceHeight: 1080,
	MinScale: 0.65,
	MaxScale: 1.35,
	DefaultWidth: 302,
	PointerGap: 14,
	ScreenPadding: 10,
	OpenScale: 0.72,
	OpenDuration: 0.16,
	SwitchScale: 0.84,
	SwitchDuration: 0.12,
	FollowDuration: 0.08,
	SwitchWindow: 0.18,
	ExitDuration: 0.12,
	ExitScale: 0.9,
	ExitTilt: 5,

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

let lifecycle = new Connector();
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
let stopGhostFrame: (() => void) | undefined;

function destroyGhost(ghost: Ghost): void {
	ghost.holder.Destroy();
}

function clearGhosts(): void {
	for (const ghost of ghosts) destroyGhost(ghost);
	while (ghosts.size() > 0) ghosts.pop();
	stopGhostFrame?.();
	stopGhostFrame = undefined;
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
		stopGhostFrame?.();
		stopGhostFrame = undefined;
	}
}

function spawnGhost(holder: Frame, scale: UIScale, tilt: number, tiltDirection: number): void {
	holder.Interactable = false;
	ghosts.push({ holder, scale, startScale: scale.Scale, startTilt: tilt, tiltDirection, startedAt: os.clock() });
	if (!stopGhostFrame) stopGhostFrame = onFrame(stepGhosts);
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

function resolveStyle(background: Color3, outline: Color3, rarity: Color3, backgroundBottom?: Color3, textOutlineColor?: Color3): OverlayStyle {
	return {
		background,
		backgroundBottom,
		strokeColor: outline,
		strokeThickness: 2,
		rarityColor: rarity,
		corner: 8,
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
			[1]: create("UIGradient")({
				Rotation: 0,
				Transparency: new NumberSequence([
					new NumberSequenceKeypoint(0, 1),
					new NumberSequenceKeypoint(0.38, 0),
					new NumberSequenceKeypoint(0.62, 0),
					new NumberSequenceKeypoint(1, 1),
				]),
			}),
		}),
	});
}

function formatOverlayText(name: string, value: string): string {
	if (name !== "Title") return value;

	const maxLineLength = 15;
	let remaining = value;
	const lines: string[] = [];
	while (remaining.size() > maxLineLength) {
		// Move the next space after character 15 to a newline. Words are never split.
		const [spaceIndex] = string.find(remaining, " ", maxLineLength + 1, true);
		if (spaceIndex === undefined) break;
		lines.push(string.sub(remaining, 1, spaceIndex - 1));
		remaining = string.sub(remaining, spaceIndex + 1);
	}
	lines.push(remaining);
	return lines.join("\n");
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
		TextWrapped: false,
		TextTruncate: style.truncate ? Enum.TextTruncate.AtEnd : Enum.TextTruncate.None,
		Text: formatOverlayText(entry.name, entry.text),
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
	let textGradient: UIGradient | undefined;
	if (gradient !== undefined) {
		textGradient = create("UIGradient")({ Color: gradient, Rotation: 90 }) as UIGradient;
		textGradient.Parent = label;
	}
	if (options?.rainbow) Rainbow.Apply(label, 0.35);
	if (options?.textShine && textGradient) TextShine.Apply(label, textGradient, 0.42);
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

function buildHolder(style: OverlayStyle): { holder: Frame; blocks: Frame; scale: UIScale; surface: Frame; shineClip: Frame } {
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
		Thickness: 2.5,
		ZIndex: 1,
	});
	const rarityStroke = create("UIStroke")({
		Name: "RarityOutline",
		ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		LineJoinMode: Enum.LineJoinMode.Round,
		Color: style.rarityColor,
		Thickness: 5,
		ZIndex: 0,
	});

	const surface = create("Frame")({
		Name: "Surface",
		Size: UDim2.fromOffset(0, 0),
		ClipsDescendants: true,
		BackgroundColor3: WHITE,
		BorderSizePixel: 0,
		ZIndex: 1,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, style.corner) }),
		[1]: outlineStroke,
		[2]: rarityStroke,
		[3]: create("UIGradient")({ Color: new ColorSequence(style.background, style.backgroundBottom ?? style.background), Rotation: 90 }),
		[4]: create("UIShadow")({
			Color: BLACK,
			BlurRadius: new UDim(0, 18),
			Transparency: 0.72,
			Offset: UDim2.fromOffset(0, 3),
			Spread: UDim2.fromOffset(2, 2),
			ZIndex: -1,
		}),
	});

	// A dedicated clipping viewport keeps the shine bounded independently of its animated size.
	const shineClip = create("Frame")({
		Name: "ShineClip",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ClipsDescendants: true,
		Active: false,
		Interactable: false,
		Selectable: false,
		Visible: false,
		ZIndex: 3,
	});
	shineClip.Parent = surface;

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


	const scale = create("UIScale")({ Scale: 1 });
	const holder = create("Frame")({
		Name: "Holder",
		AnchorPoint: Vector2.zero,
		Position: UDim2.fromOffset(CONFIG.Offscreen, CONFIG.Offscreen),
		Size: UDim2.fromOffset(0, 0),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Interactable: false,
		ZIndex: 1,
		[0]: scale,
		[1]: surface,
	});
	blocks.Parent = surface;
	return { holder, blocks, scale, surface, shineClip };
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
	private readonly visibleConnections: Array<() => void> = [];
	private builder?: OverlayBuilder;
	private backgroundColor = WHITE;
	private outlineColor = BLACK;
	private rarityColor = WHITE;
	private backgroundBottom?: Color3;
	private textOutlineColor?: Color3;
	private container?: Frame;
	private uiScale?: UIScale;
	private shineEffect?: Frame;
	private shineClip?: Frame;
	private surface?: Frame;
	private stopDividerRefreshFrame?: () => void;
	private openTween?: Tween;
	private rotationTween?: Tween;
	private positionTween?: Tween;
	private positionTweenTarget?: Vector2;

	private style: OverlayStyle = resolveStyle(WHITE, BLACK, WHITE);
	private pointerMode: PointerMode = "Mouse";
	private ready = false;
	private quickSwitch = false;

	private validateElapsed = 0;
	private waitFrames = 0;
	private previousLayoutSize = Vector2.zero;
	private stableLayoutFrames = 0;
	private debugLayoutFrames = 0;
	private destroyed = false;
	private bound = false;

	private debugState(event: string, detail = ""): void {
		if (!DEBUG_OVERLAY) return;
		const camera = Workspace.CurrentCamera;
		const holder = this.Template;
		const mouse = UserInputService.GetMouseLocation();
		const inset = GuiService.GetGuiInset()[0];
		const sourcePosition = this.Object.AbsolutePosition;
		const sourceSize = this.Object.AbsoluteSize;
		print(
			"[OverlayController]",
			os.clock(),
			event,
			this.Object.GetFullName(),
			detail,
			"mode=", this.pointerMode,
			"pointer=", pointerPosition,
			"mouse=", mouse,
			"inset=", inset,
			"mouseMinusInset=", mouse.sub(inset),
			"viewport=", camera?.ViewportSize,
			"source=", sourcePosition, sourceSize,
			"sourceVisible=", isObjectShown(this.Object),
			"holderVisible=", holder?.Visible,
			"holderPosition=", holder?.Position,
			"holderAbsolute=", holder?.AbsolutePosition, holder?.AbsoluteSize,
			"anchor=", holder?.AnchorPoint,
			"scale=", this.uiScale?.Scale,
			"screenGuiInsetIgnored=", screenGui?.IgnoreGuiInset,
			"screenGuiDisplayOrder=", screenGui?.DisplayOrder,
			"ready=", this.ready,
			"stableFrames=", this.stableLayoutFrames,
		);
	}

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

	/** Kept for compatibility; all overlays use the same subtle native shadow. */
	public SetShadowEnabled(_enabled: boolean): this {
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

	/** Re-measure divider widths after Roblox has recalculated AutomaticSize from updated text. */
	private scheduleDividerRefresh(): void {
		if (!this.Template || this.stopDividerRefreshFrame) return;
		let frames = 0;
		let stopFrame: (() => void) | undefined;
		stopFrame = onFrame(() => {
			frames++;
			if (frames < 2) return;
			stopFrame?.();
			if (this.stopDividerRefreshFrame === stopFrame) this.stopDividerRefreshFrame = undefined;
			if (!this.destroyed && this.Template) this.refreshDividers();
		});
		this.stopDividerRefreshFrame = stopFrame;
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
		this.scheduleDividerRefresh();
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
		const displayText = formatOverlayText(name, text);
		if (entry.text !== text || (entry.label && entry.label.Text !== displayText)) {
			entry.text = text;
			if (entry.label && entry.label.Text !== displayText) entry.label.Text = displayText;
			if (entry.frame && name !== "Div") entry.frame.Visible = this.entryVisible(entry);
			this.scheduleDividerRefresh();
			// Late data (for example the Exist counter arriving) makes the card pulse so the change is noticed.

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

		this.style = resolveStyle(this.backgroundColor, this.outlineColor, this.rarityColor, this.backgroundBottom, this.textOutlineColor);
		const { holder, blocks, scale, surface, shineClip } = buildHolder(this.style);
		// Keep the holder in the viewport so Roblox can complete its layout pass;
		// the tiny UIScale prevents it from flashing before the first measurement.
		holder.Visible = false;
		surface.Visible = true;
		holder.Name = "Overlay_" + this.Object.Name;
		const gui = getScreenGui();
		holder.Parent = gui;
		this.Template = holder;
		this.container = blocks;
		this.surface = surface;
		this.shineClip = shineClip;
		this.uiScale = scale;
		this.ready = false;
		this.validateElapsed = 0;
		this.waitFrames = 0;
		this.previousLayoutSize = Vector2.zero;
		this.stableLayoutFrames = 0;
		this.debugLayoutFrames = 0;
		this.pointerMode = lastPointerMode;
		if (this.pointerMode === "Mouse") pointerPosition = UserInputService.GetMouseLocation();
		this.quickSwitch = os.clock() - lastHiddenAt < CONFIG.SwitchWindow;
		this.debugState("SHOW_CREATED", `quickSwitch=${this.quickSwitch}`);
		if (this.quickSwitch) clearGhosts();
		// Start beside the pointer, not at an offscreen sentinel: offscreen GUI
		// objects can receive incorrect initial AutomaticSize measurements.
		const pointer = this.currentPointer();
		holder.AnchorPoint = Vector2.zero;
		holder.Position = UDim2.fromOffset(pointer.X + CONFIG.PointerGap, pointer.Y + CONFIG.PointerGap);
		scale.Scale = 1;

		if (this.builder) {
			this.entries = [];
			this.dynamicText.clear();
			this.builder(this);
		} else {
			for (const entry of this.entries) this.instantiate(entry);
		}
		const rarityOutline = surface.FindFirstChild("RarityOutline");
		if (rarityOutline?.IsA("UIStroke")) rarityOutline.Enabled = this.entries.some(entry => entry.name === "Rarity");
		this.RefreshAll();
		this.refreshDividers();

		// Shine is mounted after Blocks has a stable measurement, inside the
		// dedicated clipping viewport. It never participates in the Blocks layout.

		// Tooltips are visual-only: they must never steal hover or pointer input from their source control.
		for (const descendant of holder.GetDescendants()) {
			if (descendant.IsA("GuiObject")) descendant.Interactable = false;
		}

		this.debugState("SHOW_BUILT_HIDDEN");
		this.visibleConnections.push(onFrame((deltaTime) => this.step(deltaTime)));
		return this;
	}

	/** `instant` skips the exit animation (used when another tooltip takes over or the source is gone). */
	public Hide(instant = false): this {
		this.debugState("HIDE", `instant=${instant}`);
		for (const stopFrame of this.visibleConnections) stopFrame();
		while (this.visibleConnections.size() > 0) this.visibleConnections.pop();
		this.openTween?.Cancel();
		this.openTween?.Destroy();
		this.openTween = undefined;
		this.rotationTween?.Cancel();
		this.rotationTween?.Destroy();
		this.rotationTween = undefined;
		if (this.Template && this.ready) {
			const position = this.Template.Position;
			lastHiddenPosition = new Vector2(position.X.Offset, position.Y.Offset);
			lastHiddenAt = os.clock();
		}
		this.positionTween?.Cancel();
		this.positionTween?.Destroy();
		this.positionTween = undefined;
		this.positionTweenTarget = undefined;
		this.stopDividerRefreshFrame?.();
		this.stopDividerRefreshFrame = undefined;
		this.shineEffect = undefined;
		this.Template?.Destroy();

		this.Template = undefined;
		this.container = undefined;
		this.surface = undefined;
		this.shineClip = undefined;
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
			this.debugState("MOUSE_ENTER");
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
			this.debugState("SELECTION_GAINED");
			this.Show();
		}));
		this.bindingConnections.push(object.SelectionLost.Connect(() => this.Hide()));
		this.bindingConnections.push(object.InputBegan.Connect((input) => {
			if (input.UserInputType !== Enum.UserInputType.Touch) return;
			lastPointerMode = "Touch";
			pointerPosition = new Vector2(input.Position.X, input.Position.Y);
			this.debugState("TOUCH_BEGAN", `inputPosition=${input.Position}`);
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

	/** Measures only Blocks, then applies the same unscaled dimensions to Surface and Holder. */
	private syncLayoutSize(): Vector2 {
		const blocks = this.container;
		const surface = this.surface;
		const holder = this.Template;
		if (!blocks || !surface || !holder) return Vector2.zero;

		// AbsoluteSize includes the parent UIScale; divide it out so the stored
		// dimensions remain stable while the tooltip animates in and out.
		const scale = math.max(this.uiScale?.Scale ?? 1, 0.001);
		const measured = blocks.AbsoluteSize.div(scale);
		if (measured.X <= 1 || measured.Y <= 1) return Vector2.zero;

		const width = math.ceil(measured.X);
		const height = math.ceil(measured.Y);
		const current = surface.Size;
		if (
			current.X.Scale !== 0 ||
			current.Y.Scale !== 0 ||
			math.abs(current.X.Offset - width) >= 1 ||
			math.abs(current.Y.Offset - height) >= 1
		) {
			const size = UDim2.fromOffset(width, height);
			surface.Size = size;
			holder.Size = size;
		}
		return new Vector2(width, height);
	}

	private step(deltaTime: number): void {
		const template = this.Template;
		const scale = this.uiScale;
		const surface = this.surface;
		if (!template || !scale || !surface) return;
		const unscaled = this.syncLayoutSize();

		if (!this.ready) {
			// Wait until AutomaticSize has finished all layout passes before revealing the overlay.
			this.debugLayoutFrames++;
			if (this.debugLayoutFrames <= 12 || unscaled.sub(this.previousLayoutSize).Magnitude > 0.5) {
				this.debugState("LAYOUT_WAIT", `frame=${this.debugLayoutFrames} absolute=${template.AbsoluteSize} unscaled=${unscaled}`);
			}
			if (unscaled.X <= 1 || unscaled.Y <= 1 || unscaled.X > this.style.maxWidth + 10 || unscaled.Y >= 1000) {
				this.previousLayoutSize = Vector2.zero;
				this.stableLayoutFrames = 0;
				return;
			}

			if (unscaled.sub(this.previousLayoutSize).Magnitude <= 0.5) {
				this.stableLayoutFrames++;
			} else {
				this.previousLayoutSize = unscaled;
				this.stableLayoutFrames = 0;
			}

			// Require several consecutive stable frames to avoid showing at an intermediate size.
			if (this.stableLayoutFrames < 3) return;

			// Keep the holder hidden while AutomaticSize settles; the layout remains enabled.
			// Reveal only after the final dimensions pass the bounds check.
			const measured = this.syncLayoutSize();
			if (measured.X <= 1 || measured.X > this.style.maxWidth + 10 || measured.Y <= 1 || measured.Y >= 1000) {
				this.previousLayoutSize = Vector2.zero;
				this.stableLayoutFrames = 0;
				return;
			}
			const finalSize = measured;
			const viewportScale = getViewportScale();
			const startScale = viewportScale * (this.quickSwitch ? CONFIG.SwitchScale : CONFIG.OpenScale);
			scale.Scale = startScale;

			this.ready = true;
			if (this.entries.some(entry => entry.options?.shineAnimation === true) && !this.shineEffect && this.shineClip) {
				const shine = ShineEffect({ duration: 1.35, delay: 0.1 });
				// Blocks are at ZIndex 2; render the semi-transparent sweep above them.
				shine.ZIndex = 4;
				shine.Active = false;
				shine.Interactable = false;
				shine.Selectable = false;
				this.shineEffect = shine;
				this.shineClip.Visible = true;
				shine.Parent = this.shineClip;
			}
			const target = this.computeTarget(finalSize);
			template.AnchorPoint = target.anchorPoint;
			// Start slightly closer to the pointer, then spring outward to the final position.
			const entranceOffset = new Vector2(target.anchorPoint.X === 1 ? 8 : -8, target.anchorPoint.Y === 1 ? 8 : -8);
			const entrancePosition = target.position.sub(entranceOffset);
			template.Position = UDim2.fromOffset(entrancePosition.X, entrancePosition.Y);
			template.Rotation = target.anchorPoint.X === 1 ? 4 : -4;
			template.Visible = true;
			this.positionTweenTarget = target.position;
			this.debugState("FIRST_VISIBLE", `target=${target.position} anchor=${target.anchorPoint} layout=${finalSize}`);

			this.openTween?.Cancel();
			this.openTween?.Destroy();
			this.openTween = TweenService.Create(
				scale,
				new TweenInfo(this.quickSwitch ? CONFIG.SwitchDuration : CONFIG.OpenDuration, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
				{ Scale: viewportScale },
			);
			this.openTween.Play();

			this.rotationTween?.Cancel();
			this.rotationTween?.Destroy();
			this.rotationTween = TweenService.Create(
				template,
				new TweenInfo(0.16, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
				{ Rotation: 0 },
			);
			this.rotationTween.Play();

			this.positionTween?.Cancel();
			this.positionTween?.Destroy();
			const entranceTween = TweenService.Create(
				template,
				new TweenInfo(0.14, Enum.EasingStyle.Quint, Enum.EasingDirection.Out),
				{ Position: UDim2.fromOffset(math.round(target.position.X), math.round(target.position.Y)) },
			);
			this.positionTween = entranceTween;
			entranceTween.Completed.Once(() => {
				if (this.positionTween !== entranceTween) return;
				this.positionTween = undefined;
				entranceTween.Destroy();
			});
			entranceTween.Play();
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

	/** Moves the tooltip toward the pointer with a cancellable TweenService animation. */
	public UpdatePosition(instant = false): this {

		const template = this.Template;
		const scale = this.uiScale;
		if (!template || !scale || !this.ready) return this;

		const surface = template.FindFirstChild("Surface");
		if (!surface?.IsA("Frame")) return this;
		const unscaled = surface.AbsoluteSize.div(math.max(scale.Scale, 0.001));
		const target = this.computeTarget(unscaled);
		const anchorChanged =
			template.AnchorPoint.X !== target.anchorPoint.X ||
			template.AnchorPoint.Y !== target.anchorPoint.Y;

		// Changing AnchorPoint changes the rendered top-left corner immediately.
		// Snap both properties together when flipping sides; tweening Position after
		// changing the anchor makes the overlay jump by its full width or height.
		if (instant || anchorChanged) {
			this.debugState("POSITION_SNAP", `instant=${instant} anchorChanged=${anchorChanged} target=${target.position} targetAnchor=${target.anchorPoint}`);
			this.positionTween?.Cancel();
			this.positionTween?.Destroy();
			this.positionTween = undefined;
			template.AnchorPoint = target.anchorPoint;
			template.Position = UDim2.fromOffset(math.round(target.position.X), math.round(target.position.Y));
			this.positionTweenTarget = target.position;
			return this;
		}

		const previousTarget = this.positionTweenTarget;
		if (previousTarget && target.position.sub(previousTarget).Magnitude < 2) return this;

		this.debugState("POSITION_TWEEN", `target=${target.position} previous=${previousTarget}`);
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
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		lifecycle.connect(UserInputService.InputChanged, (input) => {
			if (input.UserInputType === Enum.UserInputType.MouseMovement) {
				lastPointerMode = "Mouse";
				pointerPosition = UserInputService.GetMouseLocation();
			} else if (input.UserInputType === Enum.UserInputType.Touch) {
				pointerPosition = new Vector2(input.Position.X, input.Position.Y);
			}
		});
		lifecycle.connect(UserInputService.InputBegan, (input) => {
			if (input.UserInputType !== Enum.UserInputType.Touch) return;
			const active = activeOverlay;
			if (!active) return;

			const point = new Vector2(input.Position.X, input.Position.Y);
			pointerPosition = point;
			if (!pointInside(active.Object, point)) active.Hide();
		});
		lifecycle.connect(UserInputService.WindowFocusReleased, hideAll);
	},

	Destroy() {
		hideAll();
		const activeObjects: OverlayObject[] = [];
		for (const [, overlay] of objects) activeObjects.push(overlay);
		for (const overlay of activeObjects) overlay.Destroy();
		lifecycle.dispose();
		lifecycle = new Connector();
		Rainbow.StopAll();
		TextShine.StopAll();
		screenGui?.Destroy();
		screenGui = undefined;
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