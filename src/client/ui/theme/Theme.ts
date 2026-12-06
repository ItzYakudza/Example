/**
 * UI theme tokens.
 * Keep visual constants out of components.
 */
export const Theme = {
	colors: {
		background: Color3.fromRGB(30, 30, 36),
		backgroundAlt: Color3.fromRGB(22, 22, 28),
		surface: Color3.fromRGB(40, 40, 48),
		primary: Color3.fromRGB(40, 120, 255),
		primaryDisabled: Color3.fromRGB(80, 80, 80),
		text: Color3.fromRGB(255, 255, 255),
		textMuted: Color3.fromRGB(180, 180, 190),
		textAccent: Color3.fromRGB(255, 220, 80),
		title: Color3.fromRGB(240, 240, 245),
	},
	fonts: {
		// FontFace вместо устаревшего свойства Font (Enum.Font)
		regular: Font.fromEnum(Enum.Font.GothamMedium),
		bold: Font.fromEnum(Enum.Font.GothamBold),
		light: Font.fromEnum(Enum.Font.Gotham),
		// Толстый «симуляторный» шрифт для счётчиков и заголовков
		display: Font.fromEnum(Enum.Font.FredokaOne),
	},
	sizes: {
		text: 14,
		title: 14,
		corner: 8,
		cornerPanel: 12,
		padding: 12,
		buttonHeight: 40,
	},
} as const;
