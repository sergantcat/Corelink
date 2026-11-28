// Database config shared by the bot (src/db.js) and the knex CLI (npm run db:migrate).
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });

module.exports = {
    client: 'pg',
    connection: {
        connectionString: process.env.DATABASE_URL,
        // On by default (hosted DBs need it). Set DATABASE_SSL=false for a local Postgres.
        ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
    },
    pool: { min: 0, max: 5 },
    migrations: {
        directory: path.join(__dirname, 'src', 'migrations'),
    },
};
