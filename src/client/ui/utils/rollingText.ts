import { TweenService } from "@rbxts/services";
import { cleanup } from "@rbxts/vide";

export interface RollingTextOptions {
	textSize: number;
	font: Font;
	color: Color3;
	strokeColor?: Color3;
	strokeThickness?: number;
	rollDuration?: number;
}

/** Mechanical odometer-style text: changed digits slide vertically like an old flip counter. */
export function createRollingText(getText: () => string, options: RollingTextOptions): Frame {
	const frame = new Instance("Frame");
	frame.Name = "RollingText";
	frame.Size = UDim2.fromOffset(0, options.textSize * 1.35);
	frame.AutomaticSize = Enum.AutomaticSize.X;
	frame.BackgroundTransparency = 1;

	const layout = new Instance("UIListLayout");
	layout.FillDirection = Enum.FillDirection.Horizontal;
	layout.SortOrder = Enum.SortOrder.LayoutOrder;
	layout.VerticalAlignment = Enum.VerticalAlignment.Center;
	layout.Parent = frame;

	const cellWidth = math.ceil(options.textSize * 0.62);
	const duration = options.rollDuration ?? 0.16;
	let previous = "";
	let alive = true;
	let cells: Frame[] = [];

	const makeGlyph = (cell: Frame, character: string, y: number): TextLabel => {
		const label = new Instance("TextLabel");
		label.BackgroundTransparency = 1;
		label.Size = UDim2.fromScale(1, 1);
		label.Position = UDim2.fromScale(0, y);
		label.Text = character;
		label.TextSize = options.textSize;
		label.FontFace = options.font;
		label.TextColor3 = options.color;
		label.TextXAlignment = Enum.TextXAlignment.Center;
		label.TextYAlignment = Enum.TextYAlignment.Center;
		if (options.strokeColor !== undefined) {
			const stroke = new Instance("UIStroke");
			stroke.Color = options.strokeColor;
			stroke.Thickness = options.strokeThickness ?? 2;
			stroke.LineJoinMode = Enum.LineJoinMode.Bevel;
			stroke.Parent = label;
		}
		label.Parent = cell;
		return label;
	};

	const rebuild = (value: string) => {
		for (const cell of cells) cell.Destroy();
		cells = [];
		for (let i = 0; i < value.size(); i++) {
			const character = string.sub(value, i + 1, i + 1);
			const cell = new Instance("Frame");
			cell.Name = `Glyph${i}`;
			cell.Size = UDim2.fromOffset(cellWidth, options.textSize * 1.35);
			cell.BackgroundTransparency = 1;
			cell.ClipsDescendants = true;
			cell.LayoutOrder = i;
			cell.Parent = frame;
			makeGlyph(cell, character, 0);
			cells.push(cell);
		}
		previous = value;
	};

	const update = (value: string) => {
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
			for (const child of cell.GetChildren()) child.Destroy();
			const oldDigit = tonumber(oldCharacter);
			const nextDigit = tonumber(nextCharacter);
			if (oldDigit === undefined || nextDigit === undefined) {
				makeGlyph(cell, nextCharacter, 0);
				continue;
			}
			const direction = nextDigit >= oldDigit ? -1 : 1;
			const oldLabel = makeGlyph(cell, oldCharacter, 0);
			const nextLabel = makeGlyph(cell, nextCharacter, -direction);
			TweenService.Create(oldLabel, new TweenInfo(duration, Enum.EasingStyle.Quart, Enum.EasingDirection.Out), {
				Position: UDim2.fromScale(0, direction),
			}).Play();
			const tween = TweenService.Create(nextLabel, new TweenInfo(duration, Enum.EasingStyle.Quart, Enum.EasingDirection.Out), {
				Position: UDim2.fromScale(0, 0),
			});
			tween.Play();
			task.delay(duration, () => {
				if (!alive || !cell.Parent) return;
				for (const child of cell.GetChildren()) {
					if (child !== layout && child !== nextLabel && child.IsA("GuiObject")) child.Destroy();
				}
			});
		}
		previous = value;
	};

	rebuild(getText());
	task.spawn(() => {
		while (alive && frame.Parent !== undefined) {
			const value = getText();
			if (value !== previous) update(value);
			task.wait(0.05);
		}
	});
	cleanup(() => {
		alive = false;
	});
	return frame;
}
