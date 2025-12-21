const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { z: zod } = require('zod');
require('dotenv').config();

const ShoppingListItem = require('./models/ShoppingListItem');

const app = express();
app.use(cors());
app.use(express.json());


async function connectDb() {
	const uri = process.env.MONGODB_URI;
	if (!uri) {
		console.error('no MONGODB_URI in .env');
		process.exit(1);
	}
	await mongoose.connect(uri);
	console.log('Connected to MongoDB:', mongoose.connection.name);
}

const roles = {
	OWNER: 'owner',
	MEMBER: 'member',
};

function auth(req, res, next) {
	const role = req.header('userRole');

	if (!role) {
		return res.status(401).json({
			errorMap: {
				noRole: {
					type: 'error',
					message: 'Missing userRole header',
					paramMap: {},
				},
			},
		});
	}

	req.user = { role };
	next();
}

function authorize(allowedRoles) {
	return (req, res, next) => {
		const userRole = req.user?.role;

		if (!allowedRoles.includes(userRole)) {
			return res.status(403).json({
				errorMap: {
					forbidden: {
						type: 'error',
						message: 'User is not authorized for action',
						paramMap: {
							requiredProfiles: allowedRoles,
							userRole,
						},
					},
				},
			});
		}

		next();
	};
}

function validate(schema, source, errorCode) {
	return (req, res, next) => {
		const data =
			source === 'body' ? req.body : source === 'query' ? req.query : req.params;

		const result = schema.safeParse(data);

		if (!result.success) {
			const issues = result.error.issues || [];
			const invalidKeys = issues.map((i) =>
				i.path?.length ? i.path.join('.') : '(root)'
			);
			const details = issues.map((i) => i.message);

			return res.status(400).json({
				errorMap: {
					[errorCode]: {
						type: 'error',
						message: 'DtoIn is not valid',
						paramMap: {
							invalidKeys,
							details,
						},
					},
				},
			});
		}

		if (source === 'body') req.body = result.data;
		if (source === 'query') req.query = result.data;
		if (source === 'params') req.params = result.data;

		next();
	};
}

const objectIdSchema = zod
	.string()
	.min(1, '"id" is required')
	.refine((v) => mongoose.Types.ObjectId.isValid(v), '"id" must be a valid ObjectId');

const idParamSchema = zod.object({
	id: objectIdSchema,
});

const createItemDtoInSchema = zod.object({
	name: zod.string().min(1, '"name" is required').max(100, '"name" max length is 100'),
	quantity: zod.coerce.number().int().min(1, '"quantity" must be >= 1').default(1),
	note: zod.string().max(300, '"note" max length is 300').optional(),
});

const listItemDtoInSchema = zod.object({
	page: zod.coerce.number().int().min(0, '"page" must be >= 0').default(0),
	pageSize: zod
		.coerce.number()
		.int()
		.min(1, '"pageSize" must be at least 1')
		.max(50, '"pageSize" must be at most 50')
		.default(10),
});

const updateItemBodyDtoInSchema = zod
	.object({
		name: zod.string().min(1, '"name" must not be empty').max(100, '"name" max length is 100').optional(),
		quantity: zod.coerce.number().int().min(1, '"quantity" must be >= 1').optional(),
		note: zod.string().max(300, '"note" max length is 300').optional(),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: "At least one of 'name', 'quantity', 'note' must be provided",
	});

function notFound(res, cmd, id) {
	return res.status(404).json({
		errorMap: {
			itemNotFound: {
				type: "error",
				message: "Shopping list item not found.",
				paramMap: { id },
			},
		},
		cmd,
	});
}


app.get(
	'/api/shoppingList/item/list',
	auth,
	authorize([roles.MEMBER, roles.OWNER]),
	validate(listItemDtoInSchema, 'query', 'invalidDtoIn'),
	async (req, res) => {
		const cmd = 'shoppingListItem/list';
		const { page, pageSize } = req.query;

		const skip = page * pageSize;

		const [total, items] = await Promise.all([
			ShoppingListItem.countDocuments({}),
			ShoppingListItem.find({})
				.sort({ createdAt: -1 })
				.skip(skip)
				.limit(pageSize),
		]);

		return res.status(200).json({
			errorMap: {},
			dtoIn: req.query,
			cmd,
			dtoOut: {
				pageInfo: {
					page,
					pageSize,
					total,
					totalPages: Math.ceil(total / pageSize),
				},
				itemList: items.map((x) => x.toJSON()),
			},
		});
	}
);

app.get(
	'/api/shoppingList/item/get/:id',
	auth,
	authorize([roles.MEMBER, roles.OWNER]),
	validate(idParamSchema, 'params', 'invalidDtoIn'),
	async (req, res) => {
		const cmd = 'shoppingListItem/get';
		const { id } = req.params;

		const item = await ShoppingListItem.findById(id);
		if (!item) return notFound(res, cmd, id);

		return res.status(200).json({
			errorMap: {},
			dtoIn: req.params,
			cmd,
			dtoOut: { item: item.toJSON() },
		});
	}
);

app.post(
	'/api/shoppingList/item/create',
	auth,
	authorize([roles.MEMBER, roles.OWNER]),
	validate(createItemDtoInSchema, 'body', 'invalidDtoIn'),
	async (req, res) => {
		const cmd = 'shoppingListItem/create';

		const created = await ShoppingListItem.create({
			name: req.body.name,
			quantity: req.body.quantity,
			note: req.body.note ?? null,
		});

		return res.status(200).json({
			errorMap: {},
			dtoIn: req.body,
			cmd,
			dtoOut: { item: created.toJSON() },
		});
	}
);

app.put(
	'/api/shoppingList/item/update/:id',
	auth,
	authorize([roles.MEMBER, roles.OWNER]),
	validate(idParamSchema, 'params', 'invalidParams'),
	validate(updateItemBodyDtoInSchema, 'body', 'invalidBody'),
	async (req, res) => {
		const cmd = 'shoppingListItem/update';
		const { id } = req.params;

		const updated = await ShoppingListItem.findByIdAndUpdate(
			id,
			{ $set: req.body },
			{ new: true }
		);

		if (!updated) return notFound(res, cmd, id);

		return res.status(200).json({
			errorMap: {},
			dtoIn: { id, body: req.body },
			cmd,
			dtoOut: { item: updated.toJSON() },
		});
	}
);

app.delete(
	'/api/shoppingList/item/delete/:id',
	auth,
	authorize([roles.OWNER]),
	validate(idParamSchema, 'params', 'invalidDtoIn'),
	async (req, res) => {
		const cmd = 'shoppingListItem/delete';
		const { id } = req.params;

		const deleted = await ShoppingListItem.findByIdAndDelete(id);
		if (!deleted) return notFound(res, cmd, id);

		return res.status(200).json({
			errorMap: {},
			dtoIn: req.params,
			cmd,
			dtoOut: { deletedId: id },
		});
	}
);

app.use((err, req, res, next) => {
	console.error(err);
	res.status(500).json({
		errorMap: {
			internalServerError: {
				type: 'error',
				message: 'Internal server error',
				paramMap: {},
			},
		},
	});
});

const PORT = process.env.PORT || 3001;

connectDb()
	.then(() => {
		app.listen(PORT, () => {
			console.log(`Backend listening on http://localhost:${PORT}`);
		});
	})
	.catch((e) => {
		console.error('DB connection failed:', e);
		process.exit(1);
	});