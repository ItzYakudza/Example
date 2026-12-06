import { GuiService, Players, TweenService, UserInputService, Workspace } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";

export interface OverlayBlockOptions {
	text?: string;
	textSize?: number;
	textColor?: Color3;
	backgroundColor?: Color3;
	font?: Enum.Font;
	bold?: boolean;
	maxWidth?: number;
}

export type OverlayBuilder = (overlay: OverlayObject) => void;
export type DynamicTextUpdater = () => string;

const CONFIG = {
	ReferenceHeight: 1080,
	MinScale: 0.65,
	MaxScale: 1.35,
	MaxWidth: 340,
	Padding: 12,
	MousePadding: 16,
	ScreenPadding: 10,
	OpenScale: 0.85,
	OpenDuration: 0.18,
	MoveDuration: 0.12,
	RotationDuration: 0.16,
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
		screenGui = existing;
		return existing;
	}

	const gui = new Instance("ScreenGui");
	gui.Name = "OverlayDebris";
	gui.ResetOnSpawn = false;
	gui.IgnoreGuiInset = true;
	gui.DisplayOrder = 1000;
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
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
	const inset = GuiService.GetGuiInset()[0];
	return pointerPosition.sub(new Vector2(inset.X, inset.Y));
}

function addCorner(parent: Instance, radius: number): void {
	const corner = new Instance("UICorner");
	corner.CornerRadius = new UDim(0, radius);
	corner.Parent = parent;
}

function getHolderTemplate(): Frame | undefined {
	const candidate = script.FindFirstChild("Holder");
	return candidate?.IsA("Frame") ? candidate : undefined;
}

function getBlockTemplate(name: string): Frame | undefined {
	const folder = script.FindFirstChild("Blocks");
	const candidate = folder?.FindFirstChild(name);
	return candidate?.IsA("Frame") ? candidate : undefined;
}

function createFallbackHolder(): Frame {
	const template = new Instance("Frame");
	template.Name = "Holder";
	template.AnchorPoint = new Vector2(0, 0);
	template.Size = new UDim2(0, 302, 0, 263);
	template.BackgroundTransparency = 1;
	template.BorderSizePixel = 0;

	const scale = new Instance("UIScale");
	scale.Parent = template;

	const surface = new Instance("Frame");
	surface.Name = "Surface";
	surface.Size = new UDim2(1, 0, 1, 0);
	surface.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
	surface.BorderSizePixel = 0;
	surface.Parent = template;
	addCorner(surface, 15);

	const stroke = new Instance("UIStroke");
	stroke.Color = Color3.fromRGB(40, 40, 40);
	stroke.Thickness = 3;
	stroke.Parent = surface;

	const blocks = new Instance("Frame");
	blocks.Name = "Blocks";
	blocks.Size = new UDim2(1, 0, 1, 0);
	blocks.BackgroundTransparency = 1;
	blocks.ZIndex = 99;
	blocks.Parent = surface;

	const layout = new Instance("UIListLayout");
	layout.FillDirection = Enum.FillDirection.Vertical;
	layout.HorizontalAlignment = Enum.HorizontalAlignment.Left;
	layout.VerticalAlignment = Enum.VerticalAlignment.Top;
	layout.SortOrder = Enum.SortOrder.LayoutOrder;
	layout.Padding = new UDim(0, 3);
	layout.Parent = blocks;

	const padding = new Instance("UIPadding");
	padding.PaddingTop = new UDim(0, 6);
	padding.PaddingBottom = new UDim(0, 6);
	padding.PaddingLeft = new UDim(0, 16);
	padding.PaddingRight = new UDim(0, 16);
	padding.Parent = blocks;

	return template;
}

export class OverlayObject {
	public readonly Object: GuiObject;
	public Data: Record<string, unknown>;
	public Template?: Frame;

	private readonly blocks = new Map<string, Frame>();
	private readonly holders = new Map<string, string>();
	private readonly textSizes = new Map<string, number>();
	private readonly dynamicText = new Map<string, DynamicTextUpdater>();
	private readonly bindingConnections: RBXScriptConnection[] = [];
	private readonly visibleConnections: RBXScriptConnection[] = [];
	private builder?: OverlayBuilder;
	private moveTween?: Tween;
	private rotationTween?: Tween;
	private lastPointerPosition?: Vector2;
	private destroyed = false;
	private bound = false;

	public constructor(object: GuiObject, data?: Record<string, unknown>) {
		this.Object = object;
		this.Data = data ?? {};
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
		const existing = this.blocks.get(name);
		if (existing) {
			const label = existing.FindFirstChild("Title", true);
			if (label?.IsA("TextLabel")) label.Text = text;
			return existing;
		}

		const container = this.Template?.FindFirstChild("Blocks", true);
		if (!container?.IsA("Frame")) {
			this.holders.set(name, text);
			return new Instance("Frame");
		}

		const source = getBlockTemplate(name);
		const block = source ? source.Clone() : new Instance("Frame");
		block.Name = name;
		block.LayoutOrder = this.blocks.size();
		block.Parent = container;

		if (!source) {
			block.BackgroundColor3 = options?.backgroundColor ?? Color3.fromRGB(39, 46, 72);
			block.BackgroundTransparency = 0;
			block.BorderSizePixel = 0;
			block.AutomaticSize = Enum.AutomaticSize.Y;
			block.Size = new UDim2(1, 0, 0, 0);
			addCorner(block, 8);

			const padding = new Instance("UIPadding");
			padding.PaddingTop = new UDim(0, 7);
			padding.PaddingBottom = new UDim(0, 7);
			padding.PaddingLeft = new UDim(0, 10);
			padding.PaddingRight = new UDim(0, 10);
			padding.Parent = block;

			const label = new Instance("TextLabel");
			label.Name = "Title";
			label.BackgroundTransparency = 1;
			label.Size = new UDim2(1, 0, 0, 0);
			label.AutomaticSize = Enum.AutomaticSize.Y;
			label.Font = options?.font ?? (options?.bold === false ? Enum.Font.Gotham : Enum.Font.GothamMedium);
			label.Text = text;
			label.TextColor3 = options?.textColor ?? Color3.fromRGB(240, 243, 255);
			label.TextSize = options?.textSize ?? 15;
			label.TextWrapped = true;
			label.TextXAlignment = Enum.TextXAlignment.Left;
			label.TextYAlignment = Enum.TextYAlignment.Center;
			label.Parent = block;
		} else {
			const label = block.FindFirstChild("Title", true);
			if (label?.IsA("TextLabel")) {
				label.Text = text;
				if (options?.textSize !== undefined) label.TextSize = options.textSize;
				if (options?.textColor !== undefined) label.TextColor3 = options.textColor;
				if (options?.font !== undefined) label.Font = options.font;
				else if (options?.bold === false) label.Font = Enum.Font.SourceSans;
			}
			if (options?.backgroundColor !== undefined) block.BackgroundColor3 = options.backgroundColor;
		}

		this.blocks.set(name, block);
		this.holders.set(name, text);
		if (options?.textSize !== undefined) this.textSizes.set(name, options.textSize);
		return block;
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
		const label = block?.FindFirstChild("Title");
		if (label?.IsA("TextLabel")) label.Text = text;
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

	public Show(): this {
		if (this.destroyed || this.Template) return this;
		if (activeOverlay && activeOverlay !== this) activeOverlay.Hide();
		activeOverlay = this;

		const holderSource = getHolderTemplate();
		const template = holderSource ? holderSource.Clone() : createFallbackHolder();
		template.Name = "Overlay_" + this.Object.Name;
		template.AnchorPoint = new Vector2(0, 0);
		template.Position = UDim2.fromOffset(0, 0);
		template.Visible = false;
		template.ZIndex = 100;
		template.Parent = getScreenGui();

		this.Template = template;
		for (const [name, text] of this.holders) this.AddBlock(name, text);
		for (const [name, size] of this.textSizes) this.SetTextSize(name, size);
		this.builder?.(this);
		this.RefreshAll();

		template.Visible = true;
		this.UpdatePosition(true);

		const existingScale = template.FindFirstChildOfClass("UIScale");
		const scale = existingScale?.IsA("UIScale") ? existingScale : new Instance("UIScale");
		if (!existingScale) scale.Parent = template;
		scale.Scale = CONFIG.OpenScale;
		TweenService.Create(scale, new TweenInfo(CONFIG.OpenDuration, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
			Scale: getViewportScale(),
		}).Play();

		this.visibleConnections.push(UserInputService.InputChanged.Connect((input) => {
			if (input.UserInputType === Enum.UserInputType.MouseMovement || input.UserInputType === Enum.UserInputType.Touch) {
				pointerPosition = new Vector2(input.Position.X, input.Position.Y);
				this.UpdatePosition();
			}
		}));
		this.visibleConnections.push(template.GetPropertyChangedSignal("AbsoluteSize").Connect(() => this.UpdatePosition()));
		return this;
	}

	public Hide(): this {
		for (const connection of this.visibleConnections) connection.Disconnect();
		while (this.visibleConnections.size() > 0) this.visibleConnections.pop();
		this.moveTween?.Cancel();
		this.rotationTween?.Cancel();
		this.moveTween = undefined;
		this.rotationTween = undefined;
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
		this.bindingConnections.push(this.Object.MouseLeave.Connect(() => this.Hide()));
		this.bindingConnections.push(this.Object.SelectionGained.Connect(() => {
			const center = this.Object.AbsolutePosition.add(this.Object.AbsoluteSize.mul(0.5));
			pointerPosition = center;
			this.Show();
		}));
		this.bindingConnections.push(this.Object.SelectionLost.Connect(() => this.Hide()));
		this.bindingConnections.push(this.Object.InputBegan.Connect((input) => {
			if (input.UserInputType !== Enum.UserInputType.Touch) return;
			pointerPosition = new Vector2(input.Position.X, input.Position.Y);
			this.Show();
		}));
		this.bindingConnections.push(this.Object.InputEnded.Connect((input) => {
			if (input.UserInputType === Enum.UserInputType.Touch) this.Hide();
		}));
		return this;
	}

	public UpdatePosition(instant = false): this {
		const template = this.Template;
		const camera = Workspace.CurrentCamera;
		if (!template || !camera) return this;

		const viewport = camera.ViewportSize;
		const pointer = getPointerPosition();
		const size = template.AbsoluteSize;
		let x = pointer.X + CONFIG.MousePadding;
		let y = pointer.Y + CONFIG.MousePadding;

		if (x + size.X > viewport.X - CONFIG.ScreenPadding) x = pointer.X - size.X - CONFIG.MousePadding;
		if (y + size.Y > viewport.Y - CONFIG.ScreenPadding) y = pointer.Y - size.Y - CONFIG.MousePadding;

		x = math.clamp(x, CONFIG.ScreenPadding, math.max(CONFIG.ScreenPadding, viewport.X - size.X - CONFIG.ScreenPadding));
		y = math.clamp(y, CONFIG.ScreenPadding, math.max(CONFIG.ScreenPadding, viewport.Y - size.Y - CONFIG.ScreenPadding));

		const target = UDim2.fromOffset(x, y);
		if (instant) template.Position = target;
		this.moveTween?.Cancel();
		this.moveTween = TweenService.Create(template, new TweenInfo(CONFIG.MoveDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Position: target,
		});
		this.moveTween.Play();

		if (this.lastPointerPosition) {
			const delta = pointer.X - this.lastPointerPosition.X;
			this.rotationTween?.Cancel();
			this.rotationTween = TweenService.Create(template, new TweenInfo(CONFIG.RotationDuration, Enum.EasingStyle.Quad), {
				Rotation: delta > 0 ? 2 : delta < 0 ? -2 : 0,
			});
			this.rotationTween.Play();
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
		this.textSizes.clear();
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
		getScreenGui();
		UserInputService.InputChanged.Connect((input) => {
			if (input.UserInputType === Enum.UserInputType.MouseMovement || input.UserInputType === Enum.UserInputType.Touch) {
				pointerPosition = new Vector2(input.Position.X, input.Position.Y);
			}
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
