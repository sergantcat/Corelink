/**
 * Initial schema: the tables the bot already uses (strikes, devs, safety).
 *
 * These tables already exist on the live database (created by hand), so each
 * one is only created if it's missing. Running this on the live database just
 * marks it as done and changes nothing; on a fresh database it creates
 * everything.
 *
 * Column types were inferred from how the code uses them (no live schema was
 * available when this was written). Discord IDs are stored as strings because
 * they're too large for a JS number.
 */

const DISCORD_ID = 32;

/** @param {import('knex').Knex} knex */
exports.up = async function up(knex) {
    if (!(await knex.schema.hasTable('strikes'))) {
        await knex.schema.createTable('strikes', (table) => {
            table.string('id', 36).primary(); // crypto.randomUUID()
            table.string('user', DISCORD_ID).notNullable().index();
            table.text('reason').notNullable();
            table.string('moderator', DISCORD_ID).notNullable();
            table.timestamp('date', { useTz: true }).notNullable().defaultTo(knex.fn.now());
        });
    }

    if (!(await knex.schema.hasTable('devs'))) {
        await knex.schema.createTable('devs', (table) => {
            table.increments('id');
            table.string('user', DISCORD_ID).notNullable().index();
            table.string('rank', 32).notNullable(); // senior_dev | dev | junior_dev
            table.string('who_added', 100).notNullable(); // username of whoever ran /devs add
            table.timestamp('time', { useTz: true }).notNullable().defaultTo(knex.fn.now());
        });
    }

    // SATCmd.js accepts either "safety" or "sats", so only create one if neither exists.
    const hasSafety = (await knex.schema.hasTable('safety')) || (await knex.schema.hasTable('sats'));
    if (!hasSafety) {
        await knex.schema.createTable('safety', (table) => {
            table.increments('id');
            table.string('user', DISCORD_ID).notNullable().index();
            table.string('rank', 32).notNullable(); // senior_sat | sat | junior_sat
            table.string('who_added', 100).notNullable();
            table.timestamp('time', { useTz: true }).notNullable().defaultTo(knex.fn.now());
        });
    }
};

/**
 * Deliberately refuses to run. up() skips tables that already existed, so a
 * rollback can't tell which tables it created, and dropping them would delete
 * every strike, dev and safety record. Drop tables by hand if you really mean it.
 */
exports.down = async function down() {
    throw new Error('Refusing to roll back the initial schema: it would drop the live strikes/devs/safety tables.');
};
