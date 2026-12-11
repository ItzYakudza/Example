export const NUMBER_SUFFIXES = ["", "k", "m", "b", "t", "qa", "qi", "sx", "sp", "oc", "no", "dc"] as const;

export const NUMBER_SUFFIX_EXPONENTS: Record<string, number> = {};
for (let index = 1; index < NUMBER_SUFFIXES.size(); index++) {
 NUMBER_SUFFIX_EXPONENTS[NUMBER_SUFFIXES[index]] = index * 3;
}
