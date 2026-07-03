export type UserUpdateInput = {
	id: string;
	data: {
		email?: string;
		name?: string;
		password?: string;
	};
};
