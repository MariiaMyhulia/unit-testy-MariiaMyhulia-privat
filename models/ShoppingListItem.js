const mongoose = require("mongoose");

const ShoppingListItemSchema = new mongoose.Schema(
	{
		name: { type: String, required: true, maxlength: 100, trim: true },
		quantity: { type: Number, required: true, min: 1, default: 1 },
		note: { type: String, maxlength: 300, default: null },
	},
	{ timestamps: true }
);

ShoppingListItemSchema.set("toJSON", {
	transform: (doc, ret) => {
		ret.id = String(ret._id);
		delete ret._id;
		delete ret.__v;
		return ret;
	},
});

module.exports = mongoose.model('ShoppingListItem', ShoppingListItemSchema);
