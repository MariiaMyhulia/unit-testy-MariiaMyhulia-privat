const mongoose = require('mongoose');
require('dotenv').config();
const { app } = require('./app');

async function start() {
	const uri = process.env.MONGODB_URI;
	if (!uri) {
		console.error('Missing MONGODB_URI in .env');
		process.exit(1);
	}

	await mongoose.connect(uri);
	console.log('Connected to MongoDB:', mongoose.connection.name);

	const PORT = process.env.PORT || 3001;
	app.listen(PORT, () => {
		console.log(`Backend listening on http://localhost:${PORT}`);
	});
}

if (require.main === module) {
	start().catch((e) => {
		console.error('DB connection failed:', e);
		process.exit(1);
	});
}

module.exports = { start };