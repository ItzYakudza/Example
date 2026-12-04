/**
 * ID картинок интерфейса. Замена иконки = правка одной строки здесь.
 * Пустая строка у кнопок меню: вместо иконки рисуется цветная плитка с надписью (пока нет картинки).
 */
export const Assets = {
	clickButton: "rbxassetid://140686348457525",
	baseCurrency: "rbxassetid://99095763364140",
	gem: "rbxassetid://77796281893632",
	rebirth: "rbxassetid://121532460944622",
	stats: "rbxassetid://118110588005334",
	upgrades: "rbxassetid://129080245178126",
	achievements: "rbxassetid://101943257151120",
	codes: "rbxassetid://77783874858780",
	clock: "rbxassetid://93927682673344",
	dice: "rbxassetid://72736071404461",
	hearth: "rbxassetid://79681314662118",
	lock: "rbxassetid://118192053021137",
	calendar: "rbxassetid://106434982638899",
	crit: "rbxassetid://78921645438905",
} as const;

// У модальных плашек своих картинок нет: значок статуса рисуется кодом
// (галочка, крестик, вопрос), чтобы не зависеть от существования asset id.
