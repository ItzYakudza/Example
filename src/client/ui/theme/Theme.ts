/**
 * Shared visual tokens for the client UI.
 * Keep reusable colors, dimensions and motion values here; feature-specific accents stay with their screens.
 */
export const Theme = {
	layers: {
		gameplay: 2,
		hud: 10,
		effectsWrapper: 25,
		window: 110,
		overlays: 120,
	},
	colors: {
		arenaInk: Color3.fromRGB(17, 26, 56),
		arenaGold: Color3.fromRGB(255, 212, 100),
		arenaMint: Color3.fromRGB(100, 253, 207),
		arenaText: Color3.fromRGB(241, 249, 255),
		outline: Color3.fromRGB(15, 16, 32),
		textOutline: Color3.fromRGB(20, 20, 30),
	},
	/** Rarity is exposed only as gradients so labels share one visual treatment. */
	rarity: {
		Common: new ColorSequence([
			new ColorSequenceKeypoint(0, Color3.fromRGB(190, 235, 255)),
			new ColorSequenceKeypoint(0.48, Color3.fromRGB(135, 205, 250)),
			new ColorSequenceKeypoint(1, Color3.fromRGB(75, 170, 245)),
		]),
		Uncommon: new ColorSequence([
			new ColorSequenceKeypoint(0, Color3.fromRGB(205, 255, 220)),
			new ColorSequenceKeypoint(0.48, Color3.fromRGB(145, 235, 175)),
			new ColorSequenceKeypoint(1, Color3.fromRGB(80, 205, 120)),
		]),
		Rare: new ColorSequence([
			new ColorSequenceKeypoint(0, Color3.fromRGB(190, 235, 255)),
			new ColorSequenceKeypoint(0.48, Color3.fromRGB(135, 205, 250)),
			new ColorSequenceKeypoint(1, Color3.fromRGB(75, 170, 245)),
		]),
		Epic: new ColorSequence([
			new ColorSequenceKeypoint(0, Color3.fromRGB(235, 210, 255)),
			new ColorSequenceKeypoint(0.48, Color3.fromRGB(205, 155, 250)),
			new ColorSequenceKeypoint(1, Color3.fromRGB(185, 100, 245)),
		]),
		Legendary: new ColorSequence([
			new ColorSequenceKeypoint(0, Color3.fromRGB(255, 240, 190)),
			new ColorSequenceKeypoint(0.48, Color3.fromRGB(255, 215, 125)),
			new ColorSequenceKeypoint(1, Color3.fromRGB(255, 190, 65)),
		]),
	},
	gradients: {
		rainbow: new ColorSequence([
			new ColorSequenceKeypoint(0, Color3.fromRGB(255, 85, 110)),
			new ColorSequenceKeypoint(0.2, Color3.fromRGB(255, 200, 80)),
			new ColorSequenceKeypoint(0.4, Color3.fromRGB(130, 235, 115)),
			new ColorSequenceKeypoint(0.6, Color3.fromRGB(75, 205, 255)),
			new ColorSequenceKeypoint(0.8, Color3.fromRGB(145, 110, 255)),
			new ColorSequenceKeypoint(1, Color3.fromRGB(255, 95, 205)),
		]),
		arena: new ColorSequence(Color3.fromRGB(49, 77, 132), Color3.fromRGB(22, 27, 62)),
		arenaRoll: new ColorSequence(Color3.fromRGB(255, 253, 161), Color3.fromRGB(255, 147, 38)),
		gloss: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(175, 175, 190)),
		gems: new ColorSequence([
			new ColorSequenceKeypoint(0, Color3.fromRGB(225, 255, 255)),
			new ColorSequenceKeypoint(0.5, Color3.fromRGB(125, 235, 255)),
			new ColorSequenceKeypoint(1, Color3.fromRGB(35, 155, 225)),
		]),
		red: new ColorSequence([
			new ColorSequenceKeypoint(0, Color3.fromRGB(255, 170, 170)),
			new ColorSequenceKeypoint(0.5, Color3.fromRGB(245, 90, 105)),
			new ColorSequenceKeypoint(1, Color3.fromRGB(195, 35, 55)),
		]),
		windowClose: new ColorSequence(Color3.fromRGB(255, 155, 205), Color3.fromRGB(218, 35, 105)),
		green: new ColorSequence([
			new ColorSequenceKeypoint(0, Color3.fromRGB(190, 255, 150)),
			new ColorSequenceKeypoint(0.5, Color3.fromRGB(105, 225, 85)),
			new ColorSequenceKeypoint(1, Color3.fromRGB(35, 155, 55)),
		]),
		blue: new ColorSequence([
			new ColorSequenceKeypoint(0, Color3.fromRGB(160, 235, 255)),
			new ColorSequenceKeypoint(0.5, Color3.fromRGB(65, 185, 245)),
			new ColorSequenceKeypoint(1, Color3.fromRGB(25, 105, 205)),
		]),
		solidWhite: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(255, 255, 255)),
	},
	symbols: {
		robux: "\u{E002}",
	},
	fonts: {
		regular: Font.fromEnum(Enum.Font.GothamMedium),
		bold: Font.fromEnum(Enum.Font.GothamBold),
		light: Font.fromEnum(Enum.Font.Gotham),
		display: Font.fromEnum(Enum.Font.FredokaOne),
	},
	sizes: {
		text: 16,
		title: 16,
		corner: 8,
		cornerPanel: 12,
		cardCorner: 16,
		inputCorner: 16,
		cornerButton: 16,
		cornerWindow: 24,
		cornerIcon: 26,
		padding: 12,
		hudGap: 16,
		priceGap: 5,
		priceStroke: 1.5,
		buttonHeight: 40,
		stroke: 3,
		strokeStrong: 4,
		inputStroke: 3,
		textStroke: 2.5,
		textStrokeStrong: 3,
		iconStroke: 3,
	},
	motion: {
		buttonAnimationDuration: 0.1,
		buttonPressDuration: 0.08,
		buttonHoverScale: 1.07,
		buttonPressScale: 0.92,
		iconHoverScale: 1.1,
		iconPressScale: 0.9,
	},
} as const;
