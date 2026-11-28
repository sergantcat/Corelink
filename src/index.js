const path = require('path');

// .env lives in the project root, one level above src/
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const {
    Client,
    Collection,
    Events,
    GatewayIntentBits,
    MessageFlags,
    REST,
    Routes
} = require('discord.js');

const { reportStatus } = require('./statusReporter.js');
const { loadCommands, loadEvents } = require('./loader');
const { handleDmReplyButton, handleDmReplyModal } = require('./handlers/dmReplyHandler');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,    // needed for join/leave/kick events
        GatewayIntentBits.GuildModeration, // needed for ban events
    ]
});

client.on('error', (err) => console.error('Client error:', err));
client.on('shardError', (err) => console.error('Shard error:', err));
client.on('shardDisconnect', () => console.log('Shard disconnected'));
client.on('shardReconnecting', () => console.log('Shard reconnecting...'));

// --- Load commands (searches subfolders: commands/moderation, commands/fun, ...) ---
client.commands = new Collection(loadCommands(path.join(__dirname, 'commands')));
const commands = [...client.commands.values()].map((command) => command.data.toJSON());
console.log(`Loaded ${commands.length} commands.`);

// --- Load events ---
for (const event of loadEvents(path.join(__dirname, 'events'))) {
    const executeEvent = async (...args) => {
        try {
            await event.execute(...args);
        } catch (error) {
            console.error(`Event ${event.name} execution failed:`, error);
        }
    };
    if (event.once) {
        client.once(event.name, executeEvent);
    } else {
        client.on(event.name, executeEvent);
    }
    console.log(`Loaded event: ${event.name}`);
}

const token = process.env.TOKEN;
const clientId = process.env.CLIENT_ID;
const appUrl = process.env.APP_URL;

if (!token || !clientId || !appUrl) {
    console.error('Missing TOKEN, CLIENT_ID, or APP_URL in your environment variables. Update the .env file and try again.');
    process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(token);

(async () => {
    try {
        console.log('Started refreshing application (/) commands.');
        await rest.put(
            Routes.applicationCommands(clientId),
            { body: commands }
        );
        console.log('Successfully refreshed application (/) commands.');
    } catch (error) {
        console.error('Failed to register slash commands:', error);
    }
})();
client.once(Events.ClientReady, () => {
    console.log('Corelink is online!');
    reportStatus('nucleo', 'online');
    setInterval(() => reportStatus('nucleo', 'online'), 60000);
});

// SIGINT = Ctrl+C locally, SIGTERM = how most hosts / pm2 / docker stop the process
async function shutdown() {
    await reportStatus('corelink', 'offline');
    client.destroy();
    process.exit();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

client.on('interactionCreate', async interaction => {
    console.log('Interaction received:', interaction.type, interaction.commandName ?? interaction.customId ?? '(unknown)');

    if (interaction.isAutocomplete()) {
        const command = client.commands.get(interaction.commandName);
        if (!command?.autocomplete) return;

        try {
            await command.autocomplete(interaction);
        } catch (error) {
            console.error('Autocomplete execution failed:', error);
            await interaction.respond([]);
        }
        return;
    }

    // DM reply flow (button in a user's DMs, and the modal it opens)
    if (interaction.isButton() && interaction.customId.startsWith('dmreply_')) {
        return handleDmReplyButton(interaction);
    }
    if (interaction.isModalSubmit() && interaction.customId.startsWith('dmreplymodal_')) {
        return handleDmReplyModal(interaction);
    }

    if (interaction.isButton() || interaction.isModalSubmit()) {
        const partnershipCommand = client.commands.get('post-partnership');
        if (partnershipCommand?.handleApplicationInteractions) {
            await partnershipCommand.handleApplicationInteractions(interaction);
        }
        return;
    }

    if (!interaction.isChatInputCommand()) return;

    const command = client.commands.get(interaction.commandName);
    if (!command) return;

    const requiredPermissions = command.requiredPermissions ?? command.data?.defaultMemberPermissions ?? command.data?.toJSON?.().default_member_permissions;

    // Discord doesn't apply permission requirements in DMs, so a command that needs
    // permissions must never run outside a server (e.g. /reboot from a DM).
    if (requiredPermissions && (!interaction.inGuild() || !interaction.memberPermissions?.has(requiredPermissions))) {
        await interaction.reply({
            content: 'You do not have permission to use this command.',
            flags: MessageFlags.Ephemeral
        });
        return;
    }

    try {
        await command.execute(interaction);
    } catch (error) {
        console.error('Command execution failed:', error);

        try {
            if (interaction.deferred || interaction.replied) {
                await interaction.editReply({ content: 'ERROR: Command execution failed!' });
            } else {
                await interaction.reply({ content: 'ERROR: Command execution failed!' });
            }
        } catch (replyError) {
            console.error('Failed to send error response:', replyError);
        }
    }
});

client.login(token).catch(error => {
    console.error('Failed to login to Discord:', error);
});