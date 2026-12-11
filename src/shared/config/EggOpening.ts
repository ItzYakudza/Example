/**
 * How many eggs one hatch opens. The client only sends a button number (1..HATCH_BUTTON_COUNT);
 * the server turns it into a count with the rules below and validates it against slots and clicks.
 */
export const HATCH_BUTTON_COUNT = 3;

/** Eggs per hatch at upgrade level i (the index is the "Egg Amount" upgrade level, 0 = not bought). */
export const EGG_OPEN_AMOUNTS: readonly number[] = [3, 4, 5, 6, 8, 10, 15, 25, 40, 60, 99];

/** The middle button opens ceil(maxOpen / EGG_OPEN_MIDDLE_DIVISOR) eggs, but never fewer than EGG_OPEN_MIDDLE_MINIMUM. */
export const EGG_OPEN_MIDDLE_DIVISOR = 3;
export const EGG_OPEN_MIDDLE_MINIMUM = 2;

export interface HatchOption {
	Count: number;
	Price: number;
	/** False when the player has too few free pet slots or clicks for this button. */
	Enabled: boolean;
}

export function eggOpenAmount(level: number): number {
	const index = math.clamp(math.floor(level), 0, EGG_OPEN_AMOUNTS.size() - 1);
	return EGG_OPEN_AMOUNTS[index];
}

export function isHatchChoice(choice: number): boolean {
	return choice % 1 === 0 && choice >= 1 && choice <= HATCH_BUTTON_COUNT;
}

/**
 * Number of eggs a button opens.
 * Button 1: one egg. Button 2: a share of the upgrade maximum. Last button: the most the player can open right now
 * (never more than the upgrade maximum, free slots or what their clicks pay for), at least 1 so it always has a label.
 */
export function hatchCount(choice: number, maxOpen: number, freeSlots: number, clicks: number, eggPrice: number): number {
	if (choice <= 1) return 1;
	if (choice < HATCH_BUTTON_COUNT) {
		return math.min(maxOpen, math.max(EGG_OPEN_MIDDLE_MINIMUM, math.ceil(maxOpen / EGG_OPEN_MIDDLE_DIVISOR)));
	}
	const affordable = eggPrice > 0 ? math.floor(clicks / eggPrice) : maxOpen;
	return math.max(1, math.min(maxOpen, freeSlots, affordable));
}

export function canHatch(count: number, maxOpen: number, freeSlots: number, clicks: number, eggPrice: number): boolean {
	return count >= 1 && count <= maxOpen && count <= freeSlots && count * eggPrice <= clicks;
}

/** All buttons for the current state: used by the UI for labels and by nothing that the server trusts. */
export function hatchOptions(maxOpen: number, freeSlots: number, clicks: number, eggPrice: number): HatchOption[] {
	const options: HatchOption[] = [];
	for (let choice = 1; choice <= HATCH_BUTTON_COUNT; choice++) {
		const count = hatchCount(choice, maxOpen, freeSlots, clicks, eggPrice);
		options.push({ Count: count, Price: count * eggPrice, Enabled: canHatch(count, maxOpen, freeSlots, clicks, eggPrice) });
	}
	return options;
}
