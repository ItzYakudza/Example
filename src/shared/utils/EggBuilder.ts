import { EggDefinition } from "shared/config/Pets";

export type EggDetail = "Full" | "Simple";

const WHITE = Color3.fromRGB(255, 255, 255);
const BLACK = Color3.fromRGB(0, 0, 0);
const BAND_HEIGHTS = [0.22, -0.12];
const BEADS_PER_BAND = 14;
const BODY_REFLECTANCE = 0.08;

/**
 * Dresses a ball-shaped egg part: styles the shell, adds a tapered cap, patterned bead bands and a gloss highlight.
 * Used for the eggs standing in the world and for the eggs shown in the hatch animation, so both look the same.
 * `Simple` adds only the cap (used for very large batches). Returns the parts it created, all parented to `parent`.
 */
export function addEggDecor(body: BasePart, egg: EggDefinition, parent: Instance, detail: EggDetail): BasePart[] {
	body.Color = egg.Color;
	body.Material = Enum.Material.SmoothPlastic;
	body.Reflectance = BODY_REFLECTANCE;

	const radii = body.Size.div(2);
	const origin = body.CFrame;
	const light = egg.Color.Lerp(WHITE, 0.55);
	const dark = egg.Color.Lerp(BLACK, 0.28);
	const parts: BasePart[] = [];

	const add = (name: string, size: Vector3, offset: Vector3, color: Color3, rotation: CFrame, transparency: number) => {
		const part = new Instance("Part");
		part.Name = name;
		part.Shape = Enum.PartType.Ball;
		part.Size = size;
		part.CFrame = origin.mul(new CFrame(offset)).mul(rotation);
		part.Color = color;
		part.Material = Enum.Material.SmoothPlastic;
		part.Transparency = transparency;
		part.Anchored = true;
		part.CanCollide = false;
		part.CanTouch = false;
		part.CanQuery = false;
		part.CastShadow = false;
		part.Parent = parent;
		parts.push(part);
		return part;
	};

	// The cap overlaps the top of the ball so the silhouette narrows into an egg instead of a plain sphere.
	const cap = add("EggCap", new Vector3(radii.X * 1.5, radii.Y * 1.3, radii.Z * 1.5), new Vector3(0, radii.Y * 0.5, 0), egg.Color, CFrame.identity, 0);
	cap.Reflectance = BODY_REFLECTANCE;
	if (detail === "Simple") return parts;

	for (let band = 0; band < BAND_HEIGHTS.size(); band++) {
		const y = radii.Y * BAND_HEIGHTS[band];
		const ring = math.sqrt(math.max(0, 1 - (y / radii.Y) * (y / radii.Y)));
		for (let bead = 0; bead < BEADS_PER_BAND; bead++) {
			const angle = ((bead + band * 0.5) / BEADS_PER_BAND) * 2 * math.pi;
			const offset = new Vector3(math.cos(angle) * radii.X * ring, y, math.sin(angle) * radii.Z * ring);
			const size = radii.X * 0.34;
			add("EggBead", new Vector3(size, size * 0.9, size), offset, bead % 2 === 0 ? light : dark, CFrame.identity, 0);
		}
	}

	add(
		"EggGloss",
		new Vector3(radii.X * 0.22, radii.Y * 0.5, radii.Z * 0.12),
		new Vector3(-radii.X * 0.5, radii.Y * 0.38, -radii.Z * 0.78),
		WHITE,
		CFrame.Angles(0, math.rad(-25), math.rad(20)),
		0.45,
	);
	return parts;
}
