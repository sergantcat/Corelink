const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { PermissionFlagsBits } = require('discord.js');
const { createFakeDb, requireWithDb, createUser, createInteraction, lastResponseText } = require('./helpers/mocks');

// Count components and text in a Components V2 reply (Discord limits: 40 and 4000).
function measure(payload) {
    let components = 0;
    let textLength = 0;
    const walk = (node) => {
        if (Array.isArray(node)) return node.forEach(walk);
        if (!node || typeof node !== 'object') return;
        if (typeof node.type === 'number') components += 1;
        if (typeof node.content === 'string') textLength += node.content.length;
        Object.values(node).forEach(walk);
    };
    walk(JSON.parse(JSON.stringify(payload.components)));
    return { components, textLength };
}

let db;
let strike;
const target = createUser('200', 'staffer');

beforeEach(() => {
    process.env.LOG_CHANNEL_ID = '999';
    db = createFakeDb({ strikes: [] });
    strike = requireWithDb('commands/moderation/strike.js', db);
});

test('issue: members without Manage Server are denied and nothing is saved', async () => {
    const interaction = createInteraction({ subcommand: 'issue', options: { user: target, reason: 'late' } });
    await strike.execute(interaction);

    assert.match(lastResponseText(interaction), /Access Denied/);
    assert.equal(db.tables.strikes.length, 0);
});

test('issue: saves the strike, DMs the user, logs it, and defers first', async () => {
    target.dms.length = 0;
    const interaction = createInteraction({
        subcommand: 'issue',
        options: { user: target, reason: 'missed shift' },
        permissions: [PermissionFlagsBits.ManageGuild],
    });
    await strike.execute(interaction);

    assert.equal(interaction.calls[0][0], 'deferReply', 'must defer before slow work');
    assert.equal(db.tables.strikes.length, 1);
    assert.deepEqual(
        { user: db.tables.strikes[0].user, reason: db.tables.strikes[0].reason, moderator: db.tables.strikes[0].moderator },
        { user: '200', reason: 'missed shift', moderator: '100' },
    );
    assert.equal(target.dms.length, 1, 'user should be DMed');
    assert.equal(interaction.logChannelMessages.length, 1, 'strike should be logged');
    assert.match(lastResponseText(interaction), /Successfully issued a strike/);
});

test('issue: still succeeds when the user has DMs closed', async () => {
    const closedDms = { ...createUser('201'), send: async () => { throw new Error('Cannot send messages to this user'); } };
    const interaction = createInteraction({
        subcommand: 'issue',
        options: { user: closedDms, reason: 'x' },
        permissions: [PermissionFlagsBits.ManageGuild],
    });
    await strike.execute(interaction);

    assert.equal(db.tables.strikes.length, 1);
    assert.match(lastResponseText(interaction), /Could not DM the user/);
});

test('fetch: anyone can view their own strikes', async () => {
    db.tables.strikes.push({ id: 'abc', user: '100', reason: 'spam', date: new Date(), moderator: '1' });
    const interaction = createInteraction({ subcommand: 'fetch' });
    await strike.execute(interaction);

    const text = lastResponseText(interaction);
    assert.match(text, /\(1\)/);
    assert.match(text, /spam/);
});

test('fetch: viewing someone else\'s strikes needs Manage Server', async () => {
    const interaction = createInteraction({ subcommand: 'fetch', options: { user: target } });
    await strike.execute(interaction);

    assert.match(lastResponseText(interaction), /Access Denied/);
});

test('delete: removes only the selected strike', async () => {
    db.tables.strikes.push(
        { id: 's1', user: '200', reason: 'one', date: new Date(), moderator: '1' },
        { id: 's2', user: '200', reason: 'two', date: new Date(), moderator: '1' },
    );
    const interaction = createInteraction({
        subcommand: 'delete',
        options: { user: target, strike: 's1' },
        permissions: [PermissionFlagsBits.ManageGuild],
    });
    await strike.execute(interaction);

    assert.deepEqual(db.tables.strikes.map((s) => s.id), ['s2']);
    assert.match(lastResponseText(interaction), /has been removed/);
});

test('delete: unknown strike id reports not found', async () => {
    const interaction = createInteraction({
        subcommand: 'delete',
        options: { user: target, strike: 'nope' },
        permissions: [PermissionFlagsBits.ManageGuild],
    });
    await strike.execute(interaction);

    assert.match(lastResponseText(interaction), /Strike not found/);
});

test('fetch: someone with many long strikes still gets a reply within Discord limits', async () => {
    for (let i = 0; i < 25; i++) {
        db.tables.strikes.push({ id: `s${i}`, user: '100', reason: 'x'.repeat(1000), date: new Date(2026, 0, i + 1), moderator: '1' });
    }
    const interaction = createInteraction({ subcommand: 'fetch' });
    await strike.execute(interaction);

    const [, payload] = interaction.calls.at(-1);
    const { components, textLength } = measure(payload);
    assert.ok(components <= 40, `${components} components (max 40)`);
    assert.ok(textLength <= 4000, `${textLength} characters (max 4000)`);
    assert.match(lastResponseText(interaction), /\(25\)/);
    assert.match(lastResponseText(interaction), /15 older strike/);
});
