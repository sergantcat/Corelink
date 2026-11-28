const { InteractionContextType, SlashCommandBuilder, MessageFlags } = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('application-status')
        .setDescription('Open or close a team application status')
        .setContexts(InteractionContextType.Guild) // staff/server-only: never usable from DMs
        .addStringOption(option =>
            option
                .setName('application')
                .setDescription('Which application')
                .setRequired(true)
                .addChoices(
                    { name: 'Developer', value: 'developer' },
                    { name: 'Safety Team', value: 'safety' }
                )
        )
        .addStringOption(option =>
            option
                .setName('status')
                .setDescription('Open or close the application')
                .setRequired(true)
                .addChoices(
                    { name: 'Open', value: 'open' },
                    { name: 'Closed', value: 'close' }
                )
        ),

    async execute(interaction) {
        const allowedRoleIds = (process.env.ALLOWED_ROLE_IDS || '')
            .split(',')
            .map(id => id.trim())
            .filter(Boolean);

        if (!allowedRoleIds.length) {
            return interaction.reply({
                content: 'This command is not configured yet. Missing ALLOWED_ROLE_IDS.',
                flags: MessageFlags.Ephemeral
            });
        }

        const member = interaction.member;
        const hasAllowedRole = member?.roles?.cache?.some(role => allowedRoleIds.includes(role.id));

        if (!hasAllowedRole) {
            return interaction.reply({
                content: 'You do not have permission to use this command.',
                flags: MessageFlags.Ephemeral
            });
        }

        const application = interaction.options.getString('application');
        const status = interaction.options.getString('status');

        // The web API call can take longer than Discord's 3s reply window
        await interaction.deferReply();

        try {
            const response = await fetch(`${process.env.APP_URL}/api/applications`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    command: 'application-status',
                    action: status,
                    applicationKey: application
                })
            });

            const result = await response.json().catch(() => ({}));

            if (!response.ok) {
                throw new Error(result.error || 'Failed to update application status.');
            }

            const label = application === 'developer' ? 'Developer' : 'Safety Team';

            await interaction.editReply({
                content: `✅ ${label} application is now ${status === 'open' ? 'open' : 'closed'}.`
            });
        } catch (error) {
            console.error('Application status command failed:', error);
            await interaction.editReply({
                content: `❌ Failed to update status: ${error.message}`
            });
        }
    }
};