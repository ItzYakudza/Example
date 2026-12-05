import { NUMBER_SUFFIXES, NUMBER_SUFFIX_EXPONENTS } from "./NumberSuffixes";

/**
 * Arbitrary-range decimal number.
 * Stored as mantissa * 10^exponent, with |mantissa| in [1, 10).
 */
export class BigNum {
	public readonly mantissa: number;
	public readonly exponent: number;

	private constructor(mantissa: number, exponent: number) {
		if (mantissa !== mantissa) {
			this.mantissa = mantissa;
			this.exponent = 0;
			return;
		}
		if (mantissa === 0) {
			this.mantissa = 0;
			this.exponent = 0;
			return;
		}
		if (mantissa === math.huge || mantissa === -math.huge) {
			this.mantissa = mantissa;
			this.exponent = 0;
			return;
		}

		const sign = mantissa < 0 ? -1 : 1;
		const absolute = math.abs(mantissa);
		const shift = math.floor(math.log10(absolute));
		this.mantissa = sign * (absolute / 10 ** shift);
		this.exponent = exponent + shift;
	}

	public static from(value: BigNum | number | string): BigNum {
		if (value instanceof BigNum) return value;
		if (typeIs(value, "number")) {
			if (value !== value) return new BigNum(value, 0);
			if (value === math.huge || value === -math.huge) return new BigNum(value, 0);
			if (value === 0) return BigNum.zero();
			const exponent = math.floor(math.log10(math.abs(value)));
			return new BigNum(value / 10 ** exponent, exponent);
		}

		const input = value as string;
		const trimmed = input.gsub("%s", "")[0];
		const lower = string.lower(trimmed);
		const special = lower === "nan" || lower === "inf" || lower === "+inf" || lower === "-inf";
		if (special) {
			if (lower === "nan") return new BigNum(math.huge - math.huge, 0);
			return new BigNum(lower === "-inf" ? -math.huge : math.huge, 0);
		}

		let numeric = lower;
		let suffixExponent = 0;
		for (let index = NUMBER_SUFFIXES.size() - 1; index >= 1; index--) {
			const suffix = NUMBER_SUFFIXES[index];
			if (lower.size() >= suffix.size() && string.sub(lower, lower.size() - suffix.size() + 1) === suffix) {
				suffixExponent = NUMBER_SUFFIX_EXPONENTS[suffix] ?? 0;
				numeric = string.sub(lower, 1, lower.size() - suffix.size());
				break;
			}
		}
		const scientific = string.match(numeric, "^([%+%-]?[%d%.]+)[eE]([%+%-]?%d+)$");
		const mantissaText = scientific[0];
		const exponentText = scientific[1];
		if (mantissaText !== undefined && exponentText !== undefined) {
			const mantissa = tonumber(mantissaText) ?? 0;
			const exponent = tonumber(exponentText) ?? 0;
			return new BigNum(mantissa, exponent + suffixExponent);
		}

		const parsed = tonumber(numeric);
		if (parsed === undefined) return BigNum.zero();
		if (parsed === 0) return BigNum.zero();
		const exponent = math.floor(math.log10(math.abs(parsed)));
		return new BigNum(parsed / 10 ** exponent, exponent + suffixExponent);
	}

	public static zero(): BigNum {
		return new BigNum(0, 0);
	}

	public static one(): BigNum {
		return new BigNum(1, 0);
	}

	public isZero(): boolean {
		return this.mantissa === 0;
	}

	public isFinite(): boolean {
		return this.mantissa === this.mantissa && this.mantissa !== math.huge && this.mantissa !== -math.huge;
	}

	public isNegative(): boolean {
		return this.mantissa < 0;
	}

	public abs(): BigNum {
		return new BigNum(math.abs(this.mantissa), this.exponent);
	}

	public neg(): BigNum {
		return new BigNum(-this.mantissa, this.exponent);
	}

	public compare(other: BigNum | number | string): number {
		const right = BigNum.from(other);
		if (this.mantissa === right.mantissa && this.exponent === right.exponent) return 0;
		if (this.mantissa < 0 && right.mantissa >= 0) return -1;
		if (this.mantissa >= 0 && right.mantissa < 0) return 1;
		if (this.exponent !== right.exponent) {
			const result = this.exponent < right.exponent ? -1 : 1;
			return this.mantissa < 0 ? -result : result;
		}
		return this.mantissa < right.mantissa ? -1 : 1;
	}

	public add(other: BigNum | number | string): BigNum {
		const right = BigNum.from(other);
		if (this.isZero()) return right;
		if (right.isZero()) return this;
		const difference = this.exponent - right.exponent;
		if (difference > 16) return this;
		if (difference < -16) return right;
		const exponent = math.max(this.exponent, right.exponent);
		const leftMantissa = this.mantissa * 10 ** (this.exponent - exponent);
		const rightMantissa = right.mantissa * 10 ** (right.exponent - exponent);
		return new BigNum(leftMantissa + rightMantissa, exponent);
	}

	public sub(other: BigNum | number | string): BigNum {
		return this.add(BigNum.from(other).neg());
	}

	public mul(other: BigNum | number | string): BigNum {
		const right = BigNum.from(other);
		return new BigNum(this.mantissa * right.mantissa, this.exponent + right.exponent);
	}

	public div(other: BigNum | number | string): BigNum {
		const right = BigNum.from(other);
		if (right.isZero()) return new BigNum(this.mantissa < 0 ? -math.huge : math.huge, 0);
		return new BigNum(this.mantissa / right.mantissa, this.exponent - right.exponent);
	}

	public pow(power: number): BigNum {
		if (this.isZero()) {
			if (power === 0) return BigNum.one();
			return power < 0 ? new BigNum(math.huge, 0) : BigNum.zero();
		}
		const scaled = this.exponent * power;
		const whole = math.floor(scaled);
		return new BigNum(this.mantissa ** power * 10 ** (scaled - whole), whole);
	}

	public floor(): BigNum {
		if (this.exponent >= 15) return this;
		if (this.exponent < 0) return this.isNegative() ? BigNum.from(-1) : BigNum.zero();
		const value = this.toNumber();
		return BigNum.from(math.floor(value));
	}

	public toNumber(): number {
		return this.mantissa * 10 ** this.exponent;
	}

	public toString(): string {
		if (this.mantissa !== this.mantissa) return "NaN";
		if (this.mantissa === 0) return "0";
		if (this.mantissa === math.huge) return "Inf";
		if (this.mantissa === -math.huge) return "-Inf";
		return `${this.mantissa}e${this.exponent}`;
	}

	public toJSON(): string {
		return this.toString();
	}
}

export function bigNum(value: BigNum | number | string): BigNum {
	return BigNum.from(value);
}
