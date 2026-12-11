import { BigNum } from "./BigNum";
import { NUMBER_SUFFIXES } from "./NumberSuffixes";

/**
 * Universal number formatter.
 * Existing number-based calls remain fully compatible; BigNum is also accepted.
 */
export type NumberFormatStyle = "compact" | "grouped";
export type FormattableNumber = number | BigNum | string;

export interface FormatNumberOptions {
	style?: NumberFormatStyle;
	decimals?: number;
	trimZeros?: boolean;
	lowercase?: boolean;
	forceSuffix?: boolean;
	maxSuffixIndex?: number;
	decimalSeparator?: string;
	thousandSeparator?: string;
	floor?: boolean;
}

const SUFFIXES = NUMBER_SUFFIXES;

function trimFraction(frac: string): string {
	let last = frac.size();
	while (last > 0 && string.sub(frac, last, last) === "0") last -= 1;
	return last > 0 ? string.sub(frac, 1, last) : "";
}

function formatFixed(value: number, decimals: number, decimalSep: string, trimZeros: boolean): string {
	const safeDecimals = math.clamp(math.floor(decimals), 0, 10);
	const factor = 10 ** safeDecimals;
	const rounded = math.floor(value * factor + 0.5) / factor;
	const intPart = math.floor(rounded);
	let result = tostring(intPart);

	if (safeDecimals > 0) {
		const fracNum = math.floor((rounded - intPart) * factor + 0.5);
		let frac = tostring(fracNum);
		while (frac.size() < safeDecimals) frac = "0" + frac;
		if (trimZeros) frac = trimFraction(frac);
		if (frac.size() > 0) result += decimalSep + frac;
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

function splitDecimal(value: string, decimalSep: string): LuaTuple<[string, string]> {
	for (let i = 1; i <= value.size(); i++) {
		if (string.sub(value, i, i) === decimalSep) {
			return $tuple(string.sub(value, 1, i - 1), string.sub(value, i));
		}
	}
	return $tuple(value, "");
}

function formatGroupedBig(value: BigNum, separator: string, decimals: number, trimZeros: boolean, decimalSep: string): string {
	if (value.exponent > 1000) return value.toString();
	if (value.exponent < 15) {
		const fixed = formatFixed(value.toNumber(), decimals, decimalSep, trimZeros);
		const [head, tail] = splitDecimal(fixed, decimalSep);
		return groupThousands(head, separator) + tail;
	}

	const significant = tostring(math.floor(value.mantissa * 10 ** 14));
	const zeroCount = value.exponent - 14;
	return groupThousands(significant + string.rep("0", zeroCount), separator);
}

/** Format number. Defaults to compact with 2 decimals (1.5k). */
export function formatNumber(value: FormattableNumber, options: FormatNumberOptions = {}): string {
	const input = BigNum.from(value);
	if (input.mantissa !== input.mantissa) return "NaN";
	if (input.mantissa === math.huge) return "Inf";
	if (input.mantissa === -math.huge) return "-Inf";

	const style = options.style ?? "compact";
	const decimals = math.clamp(math.floor(options.decimals ?? 2), 0, 10);
	const trimZeros = options.trimZeros ?? true;
	const lowercase = options.lowercase ?? true;
	const forceSuffix = options.forceSuffix ?? false;
	const maxSuffixIndex = math.clamp(math.floor(options.maxSuffixIndex ?? SUFFIXES.size() - 1), 0, SUFFIXES.size() - 1);
	const decimalSep = options.decimalSeparator ?? ".";
	const thousandSep = options.thousandSeparator ?? ",";
	const processed = options.floor ? input.floor() : input;
	const negative = processed.mantissa < 0;
	const abs = processed.abs();

	if (abs.isZero()) return "0";

	if (style === "grouped" && !forceSuffix) {
		const grouped = formatGroupedBig(abs, thousandSep, decimals, trimZeros, decimalSep);
		return negative ? `-${grouped}` : grouped;
	}

	let tier = math.max(0, math.floor(abs.exponent / 3));
	if (tier > maxSuffixIndex) {
		const scientific = `${formatFixed(abs.mantissa, decimals, decimalSep, trimZeros)}e${abs.exponent}`;
		return negative ? `-${scientific}` : scientific;
	}

	let scaled = abs.mantissa * 10 ** (abs.exponent - tier * 3);
	let rounded = math.floor(scaled * 10 ** decimals + 0.5) / 10 ** decimals;
	if (rounded >= 1000 && tier < maxSuffixIndex) {
		tier += 1;
		scaled /= 1000;
	}
	const suffixRaw = SUFFIXES[tier] ?? "";
	const suffix = lowercase ? suffixRaw : string.upper(suffixRaw);
	let formatted = formatFixed(scaled, decimals, decimalSep, trimZeros);

	if (style === "grouped" && forceSuffix) {
		const [head, tail] = splitDecimal(formatted, decimalSep);
		formatted = groupThousands(head, thousandSep) + tail;
	}

	const result = formatted + suffix;
	return negative ? `-${result}` : result;
}

export function formatCompact(value: FormattableNumber, decimals = 2): string {
	return formatNumber(value, { style: "compact", decimals });
}

export function formatGrouped(value: FormattableNumber, decimals = 2): string {
	return formatNumber(value, { style: "grouped", decimals, trimZeros: true });
}
