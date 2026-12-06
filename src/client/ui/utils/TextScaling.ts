import { cleanup } from "@rbxts/vide";

/**
 * Enables responsive text sizing while keeping each element's authored TextSize
 * as its own maximum. Dynamically-created UI is handled through DescendantAdded.
 */
export function applyTextScaling(root: Instance) {
	const apply = (instance: Instance) => {
		if (!instance.IsA("TextLabel") && !instance.IsA("TextButton") && !instance.IsA("TextBox")) return;

		instance.TextScaled = true;
		if (instance.FindFirstChildOfClass("UITextSizeConstraint")) return;

		const constraint = new Instance("UITextSizeConstraint");
		constraint.MinTextSize = 8;
		constraint.MaxTextSize = math.max(8, instance.TextSize);
		constraint.Parent = instance;
	};

	for (const descendant of root.GetDescendants()) apply(descendant);
	const connection = root.DescendantAdded.Connect(apply);
	cleanup(() => connection.Disconnect());
}
