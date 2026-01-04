const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { app, roles } = require('../app');
const ShoppingListItem = require('../models/ShoppingListItem');

let mongo;

beforeAll(async () => {
	mongo = await MongoMemoryServer.create();
	await mongoose.connect(mongo.getUri());
});

afterAll(async () => {
	await mongoose.disconnect();
	await mongo.stop();
});

beforeEach(async () => {
	await ShoppingListItem.deleteMany({});
});

describe('shoppingListItem uuCmd endpoints', () => {
	test('LIST happy: returns pageInfo + itemList', async () => {
		await ShoppingListItem.create({ name: 'Bread', quantity: 1, note: null });
		await ShoppingListItem.create({ name: 'Greek yogurt', quantity: 2, note: '0%' });

		const res = await request(app)
			.get('/api/shoppingList/item/list?page=0&pageSize=10')
			.set('userRole', roles.OWNER);

		expect(res.status).toBe(200);
		expect(res.body.errorMap).toEqual({});
		expect(res.body.cmd).toBe('shoppingListItem/list');
		expect(res.body.dtoOut.pageInfo.total).toBe(2);
		expect(Array.isArray(res.body.dtoOut.itemList)).toBe(true);
		expect(res.body.dtoOut.itemList.length).toBe(2);
	});

	test('LIST alternative: missing userRole -> 401 noRole', async () => {
		const res = await request(app).get('/api/shoppingList/item/list?page=0&pageSize=10');
		expect(res.status).toBe(401);
		expect(res.body.errorMap.noRole).toBeTruthy();
	});

	test('CREATE happy: creates item and returns dtoOut.item', async () => {
		const res = await request(app)
			.post('/api/shoppingList/item/create')
			.set('userRole', roles.MEMBER)
			.send({ name: 'Oranges', quantity: 3, note: 'big' });

		expect(res.status).toBe(200);
		expect(res.body.errorMap).toEqual({});
		expect(res.body.cmd).toBe('shoppingListItem/create');
		expect(res.body.dtoOut.item).toMatchObject({
			name: 'Oranges',
			quantity: 3,
			note: 'big',
		});
		expect(res.body.dtoOut.item.id).toBeTruthy();
	});

	test('CREATE alternative: invalid body -> 400 invalidDtoIn', async () => {
		const res = await request(app)
			.post('/api/shoppingList/item/create')
			.set('userRole', roles.MEMBER)
			.send({ quantity: 1 });

		expect(res.status).toBe(400);
		expect(res.body.errorMap.invalidDtoIn).toBeTruthy();
	});

	test("GET happy: returns a single record", async () => {
		const created = await ShoppingListItem.create({ name: 'Bread', quantity: 1, note: null });

		const res = await request(app)
			.get(`/api/shoppingList/item/get/${created._id}`)
			.set('userRole', roles.OWNER);

		expect(res.status).toBe(200);
		expect(res.body.errorMap).toEqual({});
		expect(res.body.cmd).toBe('shoppingListItem/get');
		expect(res.body.dtoOut.item.name).toBe('Cheese');
		expect(res.body.dtoOut.item.id).toBeTruthy();
	});

	test('GET alternative: valid id but not found -> 404 itemNotFound', async () => {
		const fakeId = new mongoose.Types.ObjectId().toString();

		const res = await request(app)
			.get(`/api/shoppingList/item/get/${fakeId}`)
			.set('userRole', roles.MEMBER);

		expect(res.status).toBe(404);
		expect(res.body.errorMap.itemNotFound).toBeTruthy();
	});

	test("UPDATE happy: updates item fields", async () => {
		const created = await ShoppingListItem.create({ name: 'Bread', quantity: 1, note: null });

		const res = await request(app)
			.put(`/api/shoppingList/item/update/${created._id}`)
			.set('userRole', roles.MEMBER)
			.send({ quantity: 5, note: 'updated' });

		expect(res.status).toBe(200);
		expect(res.body.errorMap).toEqual({});
		expect(res.body.cmd).toBe('shoppingListItem/update');
		expect(res.body.dtoOut.item.quantity).toBe(5);
		expect(res.body.dtoOut.item.note).toBe('updated');
	});

	test('UPDATE alternative: empty body -> 400 invalidBody', async () => {
		const created = await ShoppingListItem.create({ name: 'Bread', quantity: 1, note: null });

		const res = await request(app)
			.put(`/api/shoppingList/item/update/${created._id}`)
			.set('userRole', roles.MEMBER)
			.send({});

		expect(res.status).toBe(400);
		expect(res.body.errorMap.invalidBody).toBeTruthy();
	});


	test('DELETE happy: owner deletes item', async () => {
		const created = await ShoppingListItem.create({ name: 'Bread', quantity: 1, note: null });

		const res = await request(app)
			.delete(`/api/shoppingList/item/delete/${created._id}`)
			.set('userRole', roles.OWNER);

		expect(res.status).toBe(200);
		expect(res.body.errorMap).toEqual({});
		expect(res.body.cmd).toBe('shoppingListItem/delete');
		expect(res.body.dtoOut.deletedId).toBe(String(created._id));

		const shouldBeGone = await ShoppingListItem.findById(created._id);
		expect(shouldBeGone).toBeNull();
	});

	test('DELETE alternative: member cannot delete -> 403 forbidden', async () => {
		const created = await ShoppingListItem.create({ name: 'Bread', quantity: 1, note: null });

		const res = await request(app)
			.delete(`/api/shoppingList/item/delete/${created._id}`)
			.set('userRole', roles.MEMBER);

		expect(res.status).toBe(403);
		expect(res.body.errorMap.forbidden).toBeTruthy();
	});
});
