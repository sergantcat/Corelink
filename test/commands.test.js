// Structure checks for every command and event. These catch the mistakes that
// otherwise only show up when Discord rejects the command registration.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { findJsFiles, loadCommands, loadEvents } = require('../src/loader');
const { SRC } = require('./helpers/mocks');

const commands = loadCommands(path.join(SRC, 'commands'));
const events = loadEvents(path.join(SRC, 'events'));

test('commands load from subfolders', () => {
    assert.ok(commands.size > 0, 'no commands were loaded');
    const inSubfolder = [...commands.values()].filter((c) => path.dirname(c.filePath) !== path.join(SRC, 'commands'));
    assert.ok(inSubfolder.length > 0, 'expected commands inside category folders');
});

test('every command file is in a category folder', () => {
    const topLevel = findJsFiles(path.join(SRC, 'commands'))
        .filter((file) => path.dirname(file) === path.join(SRC, 'commands'))
        .filter((file) => require(file)?.data?.name);
    assert.deepEqual(topLevel.map((f) => path.basename(f)), [], 'move these into a category folder');
});

for (const [name, command] of commands) {
    test(`/${name} is a valid slash command`, () => {
        const json = command.data.toJSON(); // throws on invalid builder setup
        assert.match(json.name, /^[-_\p{Ll}\p{N}]{1,32}$/u, 'name must be lowercase, 1-32 chars');
        assert.ok(json.description.length >= 1 && json.description.length <= 100, 'description must be 1-100 chars');
        assert.equal(typeof command.execute, 'function', 'missing execute()');

        const optionsWithAutocomplete = JSON.stringify(json).includes('"autocomplete":true');
        if (optionsWithAutocomplete) {
            assert.equal(typeof command.autocomplete, 'function', 'has autocomplete options but no autocomplete()');
        }
    });
}

test('total command payload fits Discord limits', () => {
    assert.ok(commands.size <= 100, 'Discord allows at most 100 global slash commands');
});

test('events export a name and execute()', () => {
    assert.ok(events.length > 0);
    for (const event of events) {
        assert.equal(typeof event.name, 'string');
        assert.equal(typeof event.execute, 'function');
    }
});

test('no event is registered twice (e.g. two welcome messages)', () => {
    const names = events.map((e) => e.name);
    assert.deepEqual(names, [...new Set(names)]);
});

test('staff commands cannot be used from DMs (Discord ignores permissions there)', () => {
    const GUILD_ONLY = [0]; // InteractionContextType.Guild
    const staffFolders = ['moderation', 'staff', 'community'];
    for (const [name, command] of commands) {
        const json = command.data.toJSON();
        const folder = path.basename(path.dirname(command.filePath));
        if (json.default_member_permissions || staffFolders.includes(folder)) {
            assert.deepEqual(json.contexts, GUILD_ONLY, `/${name} must use .setContexts(InteractionContextType.Guild)`);
        }
    }
});
