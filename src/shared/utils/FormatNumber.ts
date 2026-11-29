/**
 * Universal number formatter.
 *
 * - compact: 999.99k, 1.5m, 2.3b, 1.2t …
 * - grouped: 999,999,999
 * - grouped + forceSuffix: 1,500.25k
 */

export type NumberFormatStyle = "compact" | "grouped";

export interface FormatNumberOptions {
	/** compact (default) | grouped */
	style?: NumberFormatStyle;
	/** Fraction digits for compact / forceSuffix (default 2). */
	decimals?: number;
	/** Strip trailing zeros (default true). */
	trimZeros?: boolean;
	/** k/m/b lowercase (default true). */
	lowercase?: boolean;
	/**
	 * grouped only: append compact suffix after thousand-separated mantissa.
	 * Example: 1,234.5k
	 */
	forceSuffix?: boolean;
	/** Highest suffix tier (default: last). 1=k … */
	maxSuffixIndex?: number;
	decimalSeparator?: string;
	thousandSeparator?: string;
	/** math.floor absolute value first (default false). */
	floor?: boolean;
}

const SUFFIXES = ["", "k", "m", "b", "t", "qa", "qi", "sx", "sp", "oc", "no", "dc"] as const;

function trimFraction(frac: string): string {
    let last = frac.size();
    while (last > 0 && string.sub(frac, last, last) === "0") {
        last -= 1;
    }
    return last > 0 ? string.sub(frac, 1, last) : "";
}

function formatFixed(
	absValue: number,
	decimals: number,
	decimalSep: string,
	trimZeros: boolean,
): string {
	const factor = 10 ** decimals;
	const rounded = math.floor(absValue * factor + 0.5) / factor;
	const intPart = math.floor(rounded);
	let result = tostring(intPart);

	if (decimals > 0) {
		const fracNum = math.floor((rounded - intPart) * factor + 0.5);
		let frac = tostring(fracNum);
		while (frac.size() < decimals) {
			frac = "0" + frac;
		}
		if (trimZeros) {
			frac = trimFraction(frac);
		}
		if (frac.size() > 0) {
			result = result + decimalSep + frac;
		}
	}

	return result;
}

function groupThousands(intStr: string, sep: string): string {
	const parts: string[] = [];
	let i = intStr.size();
	while (i > 0) {
		const start = math.max(1, i - 2);
		parts.unshift(string.sub(intStr, start, i));
		i = start - 1;
	}
	return parts.join(sep);
}

function splitDecimal(numStr: string, decimalSep: string): LuaTuple<[string, string]> {
	for (let i = 1; i <= numStr.size(); i++) {
		if (string.sub(numStr, i, i) === decimalSep) {
			return $tuple(string.sub(numStr, 1, i - 1), string.sub(numStr, i));
		}
	}
	return $tuple(numStr, "");
}

/**
 * Format number. Defaults → compact with 2 decimals (1.5k).
 */
export function formatNumber(value: number, options: FormatNumberOptions = {}): string {
	if (value !== value) return "NaN";
	if (value === math.huge) return "Inf";
	if (value === -math.huge) return "-Inf";

	const style = options.style ?? "compact";
	const decimals = options.decimals ?? 2;
	const trimZeros = options.trimZeros ?? true;
	const lowercase = options.lowercase ?? true;
	const forceSuffix = options.forceSuffix ?? false;
	const maxSuffixIndex = options.maxSuffixIndex ?? SUFFIXES.size() - 1;
	const decimalSep = options.decimalSeparator ?? ".";
	const thousandSep = options.thousandSeparator ?? ",";
	const doFloor = options.floor ?? false;

	const negative = value < 0;
	let abs = math.abs(doFloor ? math.floor(value) : value);

	// grouped without suffix: 1,234,567
	if (style === "grouped" && !forceSuffix) {
		const grouped = groupThousands(tostring(math.floor(abs + 1e-9)), thousandSep);
		return negative ? `-${grouped}` : grouped;
	}

	// Числа больше последнего суффикса: научная запись 1.23e45
	if (abs >= 10 ** (3 * (maxSuffixIndex + 1))) {
		const exponent = math.floor(math.log10(abs));
		const mantissa = abs / 10 ** exponent;
		const scientific = `${formatFixed(mantissa, decimals, decimalSep, trimZeros)}e${exponent}`;
		return negative ? `-${scientific}` : scientific;
	}

	// compact (and grouped+forceSuffix)
	let tier = 0;
	while (abs >= 1000 && tier < maxSuffixIndex) {
		abs /= 1000;
		tier += 1;
	}

	const suffixRaw = SUFFIXES[tier] ?? "";
	const suffix = lowercase ? suffixRaw : suffixRaw.upper();

	let numStr = formatFixed(abs, decimals, decimalSep, trimZeros);

	if (style === "grouped" && forceSuffix) {
		const [head, tail] = splitDecimal(numStr, decimalSep);
		numStr = groupThousands(head, thousandSep) + tail;
	}

	const body = `${numStr}${suffix}`;
	return negative ? `-${body}` : body;
}

/** Preset: 1.5k / 2.3m */
export function formatCompact(value: number, decimals = 2): string {
	return formatNumber(value, { style: "compact", decimals });
}

/** Preset: 1,234,567 */
export function formatGrouped(value: number): string {
	return formatNumber(value, { style: "grouped" });
}