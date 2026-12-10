/**
 * Keeps a pet model rigid around its PrimaryPart.
 * Pet assets should name that part "Root"; runtime validation intentionally checks only PrimaryPart.
 */
export function weldModelToPrimaryPart(model: Model): boolean {
	const root = model.PrimaryPart;
	if (!root) return false;

	for (const descendant of model.GetDescendants()) {
		if (!descendant.IsA("BasePart") || descendant === root) continue;

		let alreadyWelded = false;
		for (const child of root.GetChildren()) {
			if (!child.IsA("WeldConstraint")) continue;
			if ((child.Part0 === root && child.Part1 === descendant) ||
				(child.Part1 === root && child.Part0 === descendant)) {
				alreadyWelded = true;
				break;
			}
		}
		if (alreadyWelded) continue;

		const weld = new Instance("WeldConstraint");
		weld.Name = "PetRootWeld";
		weld.Part0 = root;
		weld.Part1 = descendant;
		weld.Parent = root;
		descendant.Anchored = false;
	}
	return true;
}
