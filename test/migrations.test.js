// Runs the real migrations against an in-memory Postgres (pg-mem), then runs
// commands against the resulting tables so their SQL is checked for real.

const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { newDb } = require('pg-mem');
const { PermissionFlagsBits } = require('discord.js');
const { migrations } = require('../knexfile');
const { requireWithDb, createUser, createInteraction, lastResponseText } = require('./helpers/mocks');

const open = [];

/** Fresh empty in-memory Postgres, wrapped in knex. */
function createDb() {
    const knex = newDb().adapters.createKnex();
    open.push(knex);
    return knex;
}

async function createMigratedDb() {
    const knex = createDb();
    await knex.migrate.latest({ directory: migrations.directory });
    return knex;
}

afterEach(async () => {
    await Promise.all(open.splice(0).map((knex) => knex.destroy()));
});

test('fresh database: creates strikes, devs and safety with the columns the code uses', async () => {
    const knex = await createMigratedDb();

    const expected = {
        strikes: ['id', 'user', 'reason', 'moderator', 'date'],
        devs: ['user', 'rank', 'who_added', 'time'],
        safety: ['user', 'rank', 'who_added', 'time'],
    };
    for (const [table, columns] of Object.entries(expected)) {
        assert.ok(await knex.schema.hasTable(table), `${table} missing`);
        for (const column of columns) {
            assert.ok(await knex.schema.hasColumn(table, column), `${table}.${column} missing`);
        }
    }
});

test('running migrations again does nothing', async () => {
    const knex = await createMigratedDb();
    const [, ran] = await knex.migrate.latest({ directory: migrations.directory });
    assert.deepEqual(ran, []);
});

test('live database: existing tables and their data are left alone', async () => {
    const knex = createDb();
    // Simulate the hand-made live tables, including the "sats" naming variant.
    await knex.schema.createTable('strikes', (t) => { t.string('id'); t.string('user'); t.text('reason'); });
    await knex.schema.createTable('sats', (t) => { t.string('user'); t.string('rank'); });
    await knex('strikes').insert({ id: 'old', user: '1', reason: 'kept' });
    await knex('sats').insert({ user: '2', rank: 'sat' });

    await knex.migrate.latest({ directory: migrations.directory });

    assert.deepEqual(await knex('strikes').select('id', 'reason'), [{ id: 'old', reason: 'kept' }]);
    assert.equal((await knex('sats')).length, 1);
    assert.equal(await knex.schema.hasTable('safety'), false, 'must not create safety when sats exists');
    assert.ok(await knex.schema.hasTable('devs'), 'missing tables are still created');
});

test('rollback refuses instead of dropping live tables', async () => {
    const knex = await createMigratedDb();
    await assert.rejects(knex.migrate.rollback({ directory: migrations.directory }), /Refusing to roll back/);
    assert.ok(await knex.schema.hasTable('strikes'));
});

test('/strike issue → fetch → delete works against the real tables', async () => {
    const knex = await createMigratedDb();
    const strike = requireWithDb('commands/moderation/strike.js', knex);
    const target = createUser('200', 'staffer');
    const manager = [PermissionFlagsBits.ManageGuild];

    await strike.execute(createInteraction({ subcommand: 'issue', options: { user: target, reason: 'late' }, permissions: manager }));
    const [saved] = await knex('strikes').where({ user: '200' });
    assert.equal(saved.reason, 'late');

    const fetch = createInteraction({ subcommand: 'fetch', options: { user: target }, permissions: manager });
    await strike.execute(fetch);
    assert.match(lastResponseText(fetch), /late/);

    const del = createInteraction({ subcommand: 'delete', options: { user: target, strike: saved.id }, permissions: manager });
    await strike.execute(del);
    assert.equal((await knex('strikes')).length, 0);
});

test('/devs add and /safety add write to the real tables', async () => {
    Object.assign(process.env, {
        MAIN_DEV_ROLE_ID: '1', DEV_ROLE_ID: '3',
        MAIN_SAT_ROLE_ID: '5', SAT_ROLE_ID: '6',
    });
    const knex = await createMigratedDb();
    const admin = [PermissionFlagsBits.Administrator];
    const user = createUser('300');

    const devs = requireWithDb('commands/staff/addDev.js', knex);
    await devs.execute(createInteraction({ subcommand: 'add', options: { user, rank: 'dev' }, permissions: admin }));
    assert.deepEqual(await knex('devs').select('user', 'rank'), [{ user: '300', rank: 'dev' }]);

    const safety = requireWithDb('commands/staff/SATCmd.js', knex);
    await safety.execute(createInteraction({ subcommand: 'add', options: { user, rank: 'sat' }, permissions: admin }));
    assert.deepEqual(await knex('safety').select('user', 'rank'), [{ user: '300', rank: 'sat' }]);
});
