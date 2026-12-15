import { TweenService } from "@rbxts/services";
import { cleanup, effect } from "@rbxts/vide";
import { Connector } from "shared/Connector";

export interface RollingTextOptions {
	textSize: number;
	font: Font;
	color: Color3;
	strokeColor?: Color3;
	strokeThickness?: number;
	rollDuration?: number;
	position?: UDim2;
	anchorPoint?: Vector2;
	/** Keeps a stable character count so value changes do not force a rebuild. */
	minCharacters?: number;
}

/** Reusable odometer-style text. Only changed characters are animated. */
export function createRollingText(getText: () => string, options: RollingTextOptions): Frame {
	const height = math.ceil(options.textSize * 2.0 + (options.strokeThickness ?? 0) * 2);
	const frame = new Instance("Frame");
	frame.Name = "RollingText";
	frame.Size = UDim2.fromOffset(0, height);
	frame.Position = options.position ?? UDim2.fromOffset(0, 0);
	frame.AnchorPoint = options.anchorPoint ?? Vector2.zero;
	frame.AutomaticSize = Enum.AutomaticSize.X;
	frame.BackgroundTransparency = 1;

	const layout = new Instance("UIListLayout");
	layout.FillDirection = Enum.FillDirection.Horizontal;
	layout.SortOrder = Enum.SortOrder.LayoutOrder;
	layout.VerticalAlignment = Enum.VerticalAlignment.Center;
	layout.Parent = frame;

	const duration = options.rollDuration ?? 0.3;
	const stroke = options.strokeThickness ?? 0;
	const normalize = (value: string) =>
		value + string.rep(" ", math.max(0, (options.minCharacters ?? 0) - value.size()));
	let previous = "";
	let alive = true;
	const lifecycle = new Connector();
	let cells: Frame[] = [];

	const getGlyphWidth = (character: string) => {
		let factor = 0.62;
		if (tonumber(character) !== undefined) factor = 0.68;
		else if (character === " ") factor = 0.24;
		else if (character === "." || character === "," || character === ":" || character === ";") factor = 0.28;
		return math.ceil(options.textSize * factor + stroke + 2);
	};

	const makeGlyph = (cell: Frame, character: string, y: number): TextLabel => {
		const label = new Instance("TextLabel");
		label.BackgroundTransparency = 1;
		label.Size = UDim2.fromOffset(getGlyphWidth(character), height);
		label.Position = UDim2.fromScale(0, y);
		label.Text = character;
		label.TextSize = options.textSize;
		label.FontFace = options.font;
		label.TextColor3 = options.color;
		label.TextXAlignment = Enum.TextXAlignment.Center;
		label.TextYAlignment = Enum.TextYAlignment.Center;
		label.TextTruncate = Enum.TextTruncate.None;
		if (options.strokeColor !== undefined) {
			const outline = new Instance("UIStroke");
			outline.Color = options.strokeColor;
			outline.Thickness = stroke || 2;
			outline.LineJoinMode = Enum.LineJoinMode.Bevel;
			outline.Parent = label;
		}
		label.Parent = cell;
		return label;
	};

	const rebuild = (rawValue: string) => {
		const value = normalize(rawValue);
		for (const cell of cells) cell.Destroy();
		cells = [];
		for (let i = 0; i < value.size(); i++) {
			const character = string.sub(value, i + 1, i + 1);
			const cell = new Instance("Frame");
			cell.Name = `Glyph${i}`;
			cell.Size = UDim2.fromOffset(getGlyphWidth(character), height);
			cell.BackgroundTransparency = 1;
			cell.ClipsDescendants = true;
			cell.LayoutOrder = i;
			cell.Parent = frame;
			makeGlyph(cell, character, 0);
			cells.push(cell);
		}
		previous = value;
	};

	const update = (rawValue: string) => {
		const value = normalize(rawValue);
		if (value.size() !== previous.size()) {
			rebuild(value);
			return;
		}

		for (let i = 0; i < value.size(); i++) {
			const oldCharacter = string.sub(previous, i + 1, i + 1);
			const nextCharacter = string.sub(value, i + 1, i + 1);
			if (oldCharacter === nextCharacter) continue;

			const cell = cells[i];
			if (!cell) continue;

			// A new value arrived mid-animation: reset this one cell before starting again.
			for (const child of cell.GetChildren()) child.Destroy();
			cell.Size = UDim2.fromOffset(getGlyphWidth(nextCharacter), height);

			const oldDigit = tonumber(oldCharacter);
			const nextDigit = tonumber(nextCharacter);
			const direction =
				oldDigit !== undefined && nextDigit !== undefined && nextDigit < oldDigit && !(oldDigit === 9 && nextDigit === 0)
					? 1
					: -1;
			const oldLabel = makeGlyph(cell, oldCharacter, 0);
			const nextLabel = makeGlyph(cell, nextCharacter, -direction);

			TweenService.Create(oldLabel, new TweenInfo(duration, Enum.EasingStyle.Sine, Enum.EasingDirection.Out), {
				Position: UDim2.fromScale(0, direction),
			}).Play();

			TweenService.Create(nextLabel, new TweenInfo(duration, Enum.EasingStyle.Quart, Enum.EasingDirection.Out), {
				Position: UDim2.fromScale(0, 0),
			}).Play();

			task.delay(duration, () => {
				if (alive && nextLabel.Parent === cell) oldLabel.Destroy();
			});
		}
		previous = value;
	};

	rebuild(getText());
	effect(() => {
		if (!alive) return;
		const value = normalize(getText());
		if (value !== previous) update(value);
	});

	cleanup(() => {
		alive = false;
		lifecycle.dispose();
	});
	return frame;
}
