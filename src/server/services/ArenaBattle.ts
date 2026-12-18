import { ARENA, petDps, petHealth, petRole, rankPower, retryPower, retryWave, waveAttack, waveHealth } from "shared/config/Arena";
import { critChance, critMultiplier, upgradeFactor } from "shared/config/CombatBonuses";
import { equippedPetLimit } from "shared/config/PetCapacity";
import type { PlayerData } from "shared/data/PlayerData";
import { flattenPetStacks } from "shared/data/PetStacks";
import type { ArenaScene, BattleView, FighterView } from "shared/data/PlayerState";

interface Slot {
	Health: number;
	Energy: number;
}

export class ArenaBattle {
	public wave = 1;
	public defeat = "";
	public kills = 0;
	public criticals = 0;
	public orb?: ArenaScene["Orb"];
	private elapsed = 0;
	private damage = 0;
	private enemies: number[] = [];
	private maxEnemy = 0;
	private attackIn: number = ARENA.Tick;
	private strikeIn = 0;
	private damageTime = 0;
	private hasteTime = 0;
	private shieldTime = 0;
	private orbTime = 0;
	private slots: Slot[] = [];
	private team: FighterView[] = [];
	private indexPower = 1;
	private sceneChanged = true;

	/** Consume a visual change once. A snapshot request never resets this flag. */
	public takeSceneChange(): boolean {
		const changed = this.sceneChanged;
		this.sceneChanged = false;
		return changed;
	}

	public constructor(
		public readonly center: CFrame,
		public readonly attempts: number,
		private readonly profile: PlayerData,
	) {
		this.wave = retryWave(profile.RunBest);
		this.syncTeam();
		this.syncCollection();
		this.spawnWave();
	}

	public syncCollection() {
		let count = 0;
		for (const [, seen] of pairs(this.profile.Collection)) if (seen) count++;
		this.indexPower = 1 + count * ARENA.IndexBonus;
	}

	// Slot health and energy survive swaps. Rolling or re-equipping cannot revive a KO.
	public syncTeam() {
		const previousSize = this.team.size();
		const limit = equippedPetLimit(this.profile.Upgrades.EquipPets ?? 0, this.profile.GamePasses);
		const pets = flattenPetStacks(this.profile.Pets).filter(pet => pet.Equipped);
		pets.sort((a, b) => (a.EquippedAt ?? 0) < (b.EquippedAt ?? 0));
		this.team = [];
		for (const pet of pets) {
			const index = this.team.size();
			if (index >= limit) break;
			if (!this.slots[index]) this.slots[index] = { Health: 1, Energy: 0 };
			this.team.push({
				Id: pet.Id, PetId: pet.PetId, Level: pet.Level ?? 1, Role: petRole(pet.PetId),
				Health: 0, MaxHealth: petHealth(pet), Dps: petDps(pet), Energy: 0,
			});
		}
		if (this.team.size() !== previousSize) this.sceneChanged = true;
	}

	public hasTeam(): boolean {
		return !this.team.isEmpty();
	}

	private spawnWave() {
		this.sceneChanged = true;
		this.elapsed = 0;
		this.enemies = [];
		const count = this.wave % ARENA.MiniBossEvery === 0 ? 1 : ARENA.EnemyCount;
		this.maxEnemy = math.ceil(waveHealth(this.wave) / count);
		for (let i = 0; i < count; i++) this.enemies.push(this.maxEnemy);
	}

	private multiplier(): number {
		const data = this.profile;
		return this.indexPower * rankPower(data.Rebirths) * retryPower(this.attempts)
			* upgradeFactor("TeamPower", data.Upgrades.TeamPower ?? 0)
			* (data.BoostUntil.Damage > os.time() ? 2 : 1)
			* (this.damageTime > 0 ? 2 : 1)
			* (this.wave <= data.MaxWave ? ARENA.ReplayPower : 1);
	}

	private teamDps(): number {
		let total = 0;
		this.team.forEach((pet, i) => { if (this.slots[i].Health > 0) total += pet.Dps; });
		return total * this.multiplier();
	}

	private hit(index: number, power: number) {
		const hp = this.enemies[index];
		if (hp <= 0) return;
		this.sceneChanged = true;
		this.damage += math.min(hp, power);
		this.enemies[index] = math.max(0, hp - power);
		if (this.enemies[index] === 0) this.kills++;
	}

	public strike() {
		if (this.defeat !== "" || this.strikeIn > 0 || this.team.isEmpty()) return;
		const target = this.enemies.findIndex(hp => hp > 0);
		if (target < 0) return;
		this.hit(target, ARENA.StrikePower * this.teamDps());
		this.strikeIn = ARENA.StrikeCooldown;
	}

	private heal() {
		for (let i = 0; i < this.team.size(); i++) {
			const slot = this.slots[i];
			if (slot.Health > 0) slot.Health = math.min(1, slot.Health + ARENA.Heal);
		}
	}

	public cast(id: string) {
		if (this.defeat !== "" || !this.enemies.some(hp => hp > 0)) return;
		const index = this.team.findIndex(pet => pet.Id === id);
		if (index < 0) return;
		const slot = this.slots[index];
		if (slot.Health <= 0 || slot.Energy < ARENA.ChargeTime) return;
		slot.Energy = 0;
		const pet = this.team[index];
		const power = pet.Dps * this.multiplier();
		switch (pet.Role) {
			case "Warrior":
				this.shieldTime = ARENA.ShieldSeconds;
				break;
			case "Support":
				this.heal();
				this.hasteTime = ARENA.HasteSeconds;
				break;
			case "Mage":
				this.enemies.forEach((_, i) => this.hit(i, power * ARENA.MagePower));
				break;
			case "Archer": {
				let target = 0;
				this.enemies.forEach((hp, i) => { if (hp > this.enemies[target]) target = i; });
				this.hit(target, power * ARENA.ArcherPower);
				break;
			}
		}
	}

	private updateOrb(position?: Vector3) {
		if (!this.orb) return;
		this.orbTime -= ARENA.Tick;
		if (this.orbTime > 0) {
			if (!position || position.sub(this.orb.Position).Magnitude > ARENA.OrbRange) return;
			if (this.orb.Kind === "Heal") this.heal();
			else this.damageTime = ARENA.DamageSeconds;
			this.orbTime = 0;
		}
		this.orb = undefined;
		this.sceneChanged = true;
	}

	public dropOrb() {
		if (this.orb || math.random() >= ARENA.OrbChance) return;
		const side = math.random() < 0.5 ? -1 : 1;
		this.orb = {
			Kind: math.random() < 0.5 ? "Heal" : "Damage",
			Position: this.center.PointToWorldSpace(new Vector3(side * 10, 2, math.random(10, 14))),
		};
		this.orbTime = ARENA.OrbLifetime;
		this.sceneChanged = true;
	}

	private attack() {
		const crit = math.random() < critChance(this.profile.Upgrades.CritChance ?? 0);
		let damage = this.teamDps() * (crit ? critMultiplier(this.profile.Upgrades.CritPower ?? 0) : 1);
		if (crit) this.criticals++;
		// Carry excess damage through the pack, never into another wave.
		for (let i = 0; i < this.enemies.size() && damage > 0; i++) {
			const hp = this.enemies[i];
			this.hit(i, damage);
			damage -= hp;
		}
	}

	private incoming() {
		// Taunt and shield intercept the whole pack for the skill duration.
		if (this.shieldTime > 0) return;
		let living = 0;
		for (let i = 0; i < this.team.size(); i++) if (this.slots[i].Health > 0) living++;
		if (living === 0) return;
		const pressure = waveAttack(this.wave) * ARENA.Tick / living / rankPower(this.profile.Rebirths) ** 0.15;
		this.team.forEach((pet, i) => {
			const slot = this.slots[i];
			if (slot.Health <= 0) return;
			slot.Health = math.max(0, slot.Health - pressure / pet.MaxHealth);
			if (slot.Health === 0) this.sceneChanged = true;
		});
	}

	/** One fixed simulation step. Reward commits belong to ArenaService. */
	public step(position?: Vector3): boolean {
		if (this.defeat !== "") return false;
		const dt = ARENA.Tick;
		this.elapsed += dt;
		this.strikeIn = math.max(0, this.strikeIn - dt);
		this.shieldTime -= dt;
		this.hasteTime -= dt;
		this.damageTime -= dt;
		this.updateOrb(position);
		if (this.enemies.every(hp => hp <= 0)) return true;
		if (!this.team.isEmpty()) {
			this.team.forEach((pet, i) => {
				const slot = this.slots[i];
				if (slot.Health <= 0) return;
				slot.Energy = math.min(ARENA.ChargeTime, slot.Energy + dt);
				if (slot.Energy === ARENA.ChargeTime && (this.profile.Upgrades.AutoSkills ?? 0) > 0) this.cast(pet.Id);
			});
			this.attackIn -= dt * (this.hasteTime > 0 ? ARENA.Haste : 1);
			if (this.attackIn <= 0 && this.enemies.some(hp => hp > 0)) {
				this.attack();
				this.attackIn += 1;
			}
			if (this.enemies.every(hp => hp <= 0)) return true;
			this.incoming();
			if (this.teamDps() <= 0) this.defeat = "Team knocked out";
		}
		if (this.wave % ARENA.BossEvery === 0 && this.elapsed >= ARENA.BossTime) this.defeat = "Boss escaped";
		return false;
	}

	public advance() {
		this.wave++;
		this.spawnWave();
	}

	public scene(userId: number): ArenaScene {
		const knockedOut: number[] = [];
		this.team.forEach((_, i) => { if (this.slots[i].Health <= 0) knockedOut.push(i); });
		return {
			UserId: userId, Center: this.center, Wave: this.wave, Enemies: [...this.enemies],
			MaxHealth: this.maxEnemy, Orb: this.orb, KnockedOut: knockedOut,
		};
	}

	public view(): BattleView {
		let health = 0;
		for (const hp of this.enemies) health += hp;
		const rate = this.hasteTime > 0 ? ARENA.Haste : 1;
		const power = this.multiplier() * rate;
		return {
			NextRetryPower: retryPower(this.attempts + 1),
			Wave: this.wave, Health: math.ceil(health), MaxHealth: this.maxEnemy * this.enemies.size(),
			Damage: math.floor(this.damage), Dps: this.teamDps() * rate, StrikeIn: this.strikeIn,
			Remaining: this.wave % ARENA.BossEvery === 0 ? math.max(0, ARENA.BossTime - this.elapsed) : 0,
			Defeat: this.defeat,
			Buff: this.damageTime > 0 ? "2x Damage" : this.shieldTime > 0 ? "Shield" : this.hasteTime > 0 ? "Haste" : "",
			Team: this.team.map((pet, i) => ({
				...pet, Health: math.ceil(this.slots[i].Health * pet.MaxHealth), Energy: this.slots[i].Energy,
				Dps: this.slots[i].Health > 0 ? pet.Dps * power : 0,
			})),
		};
	}
}
