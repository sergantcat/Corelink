const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { PermissionFlagsBits } = require('discord.js');
const { createFakeDb, requireWithDb, createUser, createInteraction, lastResponseText } = require('./helpers/mocks');

const ROLES = { MAIN_DEV_ROLE_ID: '1', SENIOR_DEV_ROLE_ID: '2', DEV_ROLE_ID: '3', JUNIOR_DEV_ROLE_ID: '4' };
const newDev = createUser('300', 'newdev');

let db;
let devs;

function fakeMember() {
    const member = { roles: { added: [], removed: [] } };
    member.roles.add = async (ids) => { member.roles.added.push(...ids); };
    member.roles.remove = async (ids) => { member.roles.removed.push(...ids); };
    return member;
}

beforeEach(() => {
    Object.assign(process.env, ROLES);
    db = createFakeDb({ devs: [] });
    devs = requireWithDb('commands/staff/addDev.js', db);
});

test('non-admins are denied', async () => {
    const interaction = createInteraction({
        subcommand: 'add',
        options: { user: newDev, rank: 'dev' },
        permissions: [PermissionFlagsBits.ManageGuild],
    });
    await devs.execute(interaction);

    assert.match(lastResponseText(interaction), /Access Denied/);
    assert.doesNotMatch(lastResponseText(interaction), /interaction\.client/, 'footer should show the bot name, not code');
    assert.equal(db.tables.devs.length, 0);
});

test('add: gives the main + rank role and saves the dev', async () => {
    const member = fakeMember();
    const interaction = createInteraction({
        subcommand: 'add',
        options: { user: newDev, rank: 'senior_dev' },
        permissions: [PermissionFlagsBits.Administrator],
        member,
    });
    await devs.execute(interaction);

    assert.deepEqual(member.roles.added, ['1', '2']);
    assert.equal(db.tables.devs.length, 1);
    assert.equal(db.tables.devs[0].rank, 'senior_dev');
    assert.match(lastResponseText(interaction), /Added <@300>/);
});

test('remove: takes the roles back and deletes the record', async () => {
    db.tables.devs.push({ user: '300', rank: 'junior_dev' });
    const member = fakeMember();
    const interaction = createInteraction({
        subcommand: 'remove',
        options: { user: newDev },
        permissions: [PermissionFlagsBits.Administrator],
        member,
    });
    await devs.execute(interaction);

    assert.deepEqual(member.roles.removed, ['1', '4']);
    assert.equal(db.tables.devs.length, 0);
});

test('remove: reports when the user is not a dev', async () => {
    const interaction = createInteraction({
        subcommand: 'remove',
        options: { user: newDev },
        permissions: [PermissionFlagsBits.Administrator],
    });
    await devs.execute(interaction);

    assert.match(lastResponseText(interaction), /No developer record/);
});

test('add: refuses someone who is already a dev, without touching roles', async () => {
    db.tables.devs.push({ user: '300', rank: 'junior_dev' });
    const member = fakeMember();
    const interaction = createInteraction({
        subcommand: 'add',
        options: { user: newDev, rank: 'senior_dev' },
        permissions: [PermissionFlagsBits.Administrator],
        member,
    });
    await devs.execute(interaction);

    assert.match(lastResponseText(interaction), /already on the developer team as \*\*junior dev/);
    assert.deepEqual(member.roles.added, []);
    assert.equal(db.tables.devs.length, 1);
});

test('/loa replies instead of timing out', async () => {
    const loa = requireWithDb('commands/staff/Loa.js', db);
    const interaction = createInteraction({ subcommand: 'panel-deploy', permissions: [PermissionFlagsBits.Administrator] });
    await loa.execute(interaction);

    assert.match(lastResponseText(interaction), /isn't finished yet/);
});
