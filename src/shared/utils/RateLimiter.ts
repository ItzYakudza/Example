// shared/utils/RateLimiter.ts
import { Players } from "@rbxts/services";

export interface RateLimit {
	/** Сколько вызовов в секунду разрешено в среднем. */
	PerSecond: number;
	/** Сколько вызовов можно сделать подряд (запас «токенов»). */
	Burst: number;
}

interface Bucket {
	Tokens: number;
	Last: number;
}

const buckets = new Map<Player, Map<string, Bucket>>();
let hooked = false;

function hook() {
	if (hooked) return;
	hooked = true;
	Players.PlayerRemoving.Connect((player) => {
		buckets.delete(player);
	});
}

/**
 * Token bucket на пару (игрок, имя вызова).
 * Возвращает true, если вызов разрешён; false, если игрок превысил лимит.
 * Только сервер.
 */
export function allowCall(player: Player, name: string, limit: RateLimit): boolean {
	hook();

	let perPlayer = buckets.get(player);
	if (!perPlayer) {
		perPlayer = new Map<string, Bucket>();
		buckets.set(player, perPlayer);
	}

	const now = os.clock();
	let bucket = perPlayer.get(name);
	if (!bucket) {
		bucket = { Tokens: limit.Burst, Last: now };
		perPlayer.set(name, bucket);
	}

	bucket.Tokens = math.min(limit.Burst, bucket.Tokens + (now - bucket.Last) * limit.PerSecond);
	bucket.Last = now;

	if (bucket.Tokens < 1) return false;

	bucket.Tokens -= 1;
	return true;
}
