// Fakes for Discord interactions and the knex database, so commands can be
// tested without a bot token, a Discord server, or a Postgres database.

const path = require('path');
const { PermissionFlagsBits } = require('discord.js');

const SRC = path.join(__dirname, '..', '..', 'src');

/**
 * In-memory stand-in for knex. Supports the calls the bot uses:
 *   db('table').where({...}).select().orderBy().limit()   (awaitable)
 *   .first() .insert(row) .del() / .delete()
 * Inspect db.tables.<name> in assertions.
 */
function createFakeDb(tables = {}) {
    const db = (name) => {
        tables[name] ??= [];
        const filters = {};
        const matches = (row) => Object.entries(filters).every(([k, v]) => String(row[k]) === String(v));
        const builder = {
            select: () => builder,
            orderBy: () => builder,
            limit: () => builder,
            where: (f) => { Object.assign(filters, f); return builder; },
            first: async () => tables[name].find(matches),
            insert: async (row) => { tables[name].push(row); return [row]; },
            del: async () => {
                const before = tables[name].length;
                tables[name] = tables[name].filter((row) => !matches(row));
                return before - tables[name].length;
            },
            then: (resolve, reject) => Promise.resolve(tables[name].filter(matches)).then(resolve, reject),
        };
        builder.delete = builder.del;
        return builder;
    };
    db.tables = tables;
    db.schema = { hasTable: async (name) => name in tables };
    return db;
}

/**
 * Require a src/ module with src/db.js replaced by fakeDb.
 * Loads a fresh copy each time so module-level env vars are re-read.
 */
function requireWithDb(srcRelativePath, fakeDb) {
    const dbPath = require.resolve(path.join(SRC, 'db'));
    const modulePath = require.resolve(path.join(SRC, srcRelativePath));
    const realDb = require.cache[dbPath];
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb };
    delete require.cache[modulePath];
    try {
        return require(modulePath);
    } finally {
        if (realDb) require.cache[dbPath] = realDb; else delete require.cache[dbPath];
    }
}

function createUser(id, username = `user${id}`) {
    const user = {
        id,
        username,
        tag: username,
        dms: [],
        displayAvatarURL: () => `https://cdn.discordapp.com/avatars/${id}.png`,
        send: async (payload) => { user.dms.push(payload); },
        toString: () => `<@${id}>`,
    };
    return user;
}

/**
 * Fake ChatInputCommandInteraction.
 *   permissions: array of PermissionFlagsBits the invoking member has
 *   options:     { user: fakeUser, reason: 'text', ... }
 *   users:       extra users client.users.fetch(id) can resolve
 * Every reply/defer/edit is recorded in interaction.calls as [method, payload].
 */
function createInteraction({
    subcommand = null,
    options = {},
    permissions = [],
    user = createUser('100', 'moderator'),
    users = [],
    member = null,
} = {}) {
    const granted = new Set(permissions);
    const logChannelMessages = [];
    const knownUsers = new Map([user, ...users].map((u) => [u.id, u]));

    const interaction = {
        user,
        member,
        calls: [],
        logChannelMessages,
        deferred: false,
        replied: false,
        inGuild: () => true,
        guild: {
            name: 'Test Guild',
            members: { fetch: async (id) => member ?? { id, roles: { add: async () => {}, remove: async () => {} } } },
        },
        memberPermissions: {
            has: (perm) => granted.has(PermissionFlagsBits.Administrator) || granted.has(perm),
        },
        client: {
            user: { username: 'Corelink' },
            users: {
                fetch: async (id) => {
                    if (!knownUsers.has(id)) throw new Error(`Unknown user ${id}`);
                    return knownUsers.get(id);
                },
            },
            channels: { fetch: async () => ({ send: async (p) => { logChannelMessages.push(p); } }) },
        },
        options: {
            getSubcommand: () => subcommand,
            getUser: (name) => options[name] ?? null,
            getString: (name) => options[name] ?? null,
            get: (name) => (options[name] === undefined ? null : { value: options[name]?.id ?? options[name] }),
        },
        fields: { getTextInputValue: (name) => options[name] },
        reply: async (payload) => { interaction.replied = true; interaction.calls.push(['reply', payload]); },
        deferReply: async (payload) => { interaction.deferred = true; interaction.calls.push(['deferReply', payload]); },
        editReply: async (payload) => { interaction.calls.push(['editReply', payload]); },
        showModal: async (modal) => { interaction.calls.push(['showModal', modal]); },
    };
    return interaction;
}

/** The last reply/editReply the command sent, flattened to searchable text. */
function lastResponseText(interaction) {
    const last = [...interaction.calls].reverse().find(([method]) => method === 'reply' || method === 'editReply');
    if (!last) throw new Error('Command never replied');
    return toText(last[1]);
}

/** Flatten a message payload (content, embeds, V2 components) into one string. */
function toText(payload) {
    return JSON.stringify(payload, (_key, value) => (typeof value === 'bigint' ? value.toString() : value));
}

module.exports = { createFakeDb, requireWithDb, createUser, createInteraction, lastResponseText, toText, SRC };
