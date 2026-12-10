/**
 * Shared visual tokens for the client UI.
 * Keep reusable colors, dimensions and motion values here; feature-specific accents stay with their screens.
 */
export const Theme = {
	eggBillboard: {
		worldOffset: new Vector3(0, 4.5, 0),
		panelSize: UDim2.fromScale(5.6, 3.9),
		promptButtonSize: UDim2.fromScale(0.42, 0.2),
		panelCorner: 22,
		cardCorner: 12,
		cardStroke: 3,
		cardTextStroke: 2,
		autoOn: Color3.fromRGB(85, 205, 105),
		autoOff: Color3.fromRGB(220, 75, 75),
		animationOpen: 0.28,
		animationClose: 0.18,
	},
	colors: {
		outline: Color3.fromRGB(15, 16, 32),
		textOutline: Color3.fromRGB(20, 20, 30),
		windowTop: Color3.fromRGB(86, 74, 170),
		windowBottom: Color3.fromRGB(36, 40, 86),
	},
	/** Pet rarity colors shared by egg cards, the inventory and the hatch reveal. */
	rarity: {
		Common: Color3.fromRGB(155, 165, 185),
		Uncommon: Color3.fromRGB(80, 205, 120),
		Rare: Color3.fromRGB(75, 160, 245),
		Epic: Color3.fromRGB(185, 100, 245),
		Legendary: Color3.fromRGB(255, 190, 65),
	},
	gradients: {
		gloss: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(175, 175, 190)),
		red: new ColorSequence(Color3.fromRGB(255, 125, 125), Color3.fromRGB(205, 35, 45)),
		green: new ColorSequence(Color3.fromRGB(155, 255, 105), Color3.fromRGB(35, 175, 45)),
		blue: new ColorSequence(Color3.fromRGB(74, 214, 255), Color3.fromRGB(20, 153, 204)),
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
		cornerButton: 16,
		cornerWindow: 24,
		cornerIcon: 26,
		padding: 12,
		buttonHeight: 40,
		stroke: 4,
		strokeStrong: 6,
		textStroke: 3,
		textStrokeStrong: 4,
		iconStroke: 5,
		windowTitleText: 50,
	},
	motion: {
		buttonSpringSpeed: 0.1,
		buttonSpringDamping: 0.6,
		buttonHoverScale: 1.07,
		buttonPressScale: 0.92,
		iconHoverScale: 1.1,
		iconPressScale: 0.9,
	},
} as const;
