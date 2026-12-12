export const OWNER_USER_ID = 3057186705;

const ADMIN_USER_IDS: Record<number, true> = {
	[2578040827]: true,
};

export function isOwnerUser(userId: number): boolean {
	return userId === OWNER_USER_ID;
}

export function isAdminUser(userId: number): boolean {
	return ADMIN_USER_IDS[userId] === true;
}

export function isPrivilegedUser(userId: number): boolean {
	return isOwnerUser(userId) || isAdminUser(userId);
}
