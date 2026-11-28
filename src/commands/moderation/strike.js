const { InteractionContextType,
    SlashCommandBuilder,
    MessageFlags,
    ContainerBuilder,
    PermissionFlagsBits,
    TextDisplayBuilder,
    SeparatorSpacingSize,
} = require("discord.js");

const LOG_CHANNEL_ID = process.env.LOG_CHANNEL_ID;

// Discord allows 40 components and 4000 characters of text per message,
// so /strike fetch shows only the most recent strikes, with reasons shortened.
const FETCH_SHOW_LIMIT = 10;
const FETCH_REASON_LIMIT = 200;
const shorten = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const { randomUUID } = require("crypto");
const db = require("../../db.js");

// Fetch (not just cache-get) the log channel; a failed log should never fail the command.
async function sendToLogChannel(client, payload) {
    if (!LOG_CHANNEL_ID) return;
    try {
        const channel = await client.channels.fetch(LOG_CHANNEL_ID);
        await channel?.send(payload);
    } catch (error) {
        console.error("Failed to send strike log:", error);
    }
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName("strike")
        .setDescription("Issue a Strike on a Staff Member.")
        .setContexts(InteractionContextType.Guild) // staff/server-only: never usable from DMs
        .addSubcommand((subcommand) =>
            subcommand
                .setName("issue")
                .setDescription("Issue a Strike on a Staff Member.")
                .addUserOption((option) =>
                    option
                        .setName("user")
                        .setDescription("The Staff Member to issue a Strike on.")
                        .setRequired(true)
                )
                .addStringOption((option) =>
                    option
                        .setName("reason")
                        .setDescription("The Reason for the Strike.")
                        .setRequired(true)
                        .setMaxLength(1000)
                )
        )
        .addSubcommand((subcommand) =>
            subcommand
                .setName("fetch")
                .setDescription("Fetch Strike Information for a Staff Member.")
                .addUserOption((option) =>
                    option
                        .setName("user")
                        .setDescription("The Staff Member to fetch Strike information for.")
                        .setRequired(false)
                )
        )
        .addSubcommand((subcommand) =>
            subcommand
                .setName("delete")
                .setDescription("Delete a Strike from a Staff Member.")
                .addUserOption((option) =>
                    option
                        .setName("user")
                        .setDescription("The Staff Member to delete Strike information for.")
                        .setRequired(true)
                )
                .addStringOption((option) =>
                    option
                        .setName("strike")
                        .setDescription("The strike to select.")
                        .setRequired(true)
                        .setAutocomplete(true)
                )
        ),

    async autocomplete(interaction) {
        const focused = interaction.options.getFocused(true);

        if (
            interaction.options.getSubcommand() !== "delete" ||
            focused.name !== "strike" ||
            !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
        ) {
            return interaction.respond([]);
        }

        
        const userId = interaction.options.get("user")?.value;
        if (!userId) return interaction.respond([]);

        const query = String(focused.value ?? "").trim().toLowerCase();

        const strikes = await db("strikes")
            .select("id", "reason", "date", "moderator")
            .where({ user: String(userId) })
            .orderBy("date", "desc")
            .limit(100);

        const choices = strikes
            .map((s) => {
                const reason = String(s.reason ?? "No reason provided");
                const date = new Date(s.date).toLocaleDateString("en-GB");
                const prefix = `${date} | ${s.moderator} | ${s.id} | `;
                const room = Math.max(100 - prefix.length, 0);
                const shortReason = reason.length > room
                    ? `${reason.slice(0, Math.max(room - 1, 0))}…`
                    : reason;

                return {
                    haystack: `${date} ${s.moderator} ${s.id} ${reason}`.toLowerCase(),
                    name: `${prefix}${shortReason}`.slice(0, 100),
                    value: String(s.id),
                };
            })
            .filter((c) => c.haystack.includes(query))
            .slice(0, 25)
            .map(({ name, value }) => ({ name, value }));

        return interaction.respond(choices);
    },

    async execute(interaction) {
        const subcommand = interaction.options.getSubcommand();
        const user = interaction.options.getUser("user") ?? interaction.user;
        const isManager = interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
        const canFetchUser = user.id === interaction.user.id || isManager;
        const ephemeralV2 = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;

        if ((subcommand === "issue" || subcommand === "delete") && !isManager) {
            const container = new ContainerBuilder()
                .setAccentColor(13895688)
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent("### Access Denied\nYou need Manage Server permission to issue or delete strikes.")
                );
            return interaction.reply({ components: [container], flags: ephemeralV2 });
        }

        if (subcommand === "fetch" && !canFetchUser) {
            const container = new ContainerBuilder()
                .setAccentColor(13895688)
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent("# Access Denied")
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                    .setSpacing(SeparatorSpacingSize.Large)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent("### You don't have permission to run this command")
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(`-# **${interaction.client.user.username}**`)
                );
            return interaction.reply({ components: [container], flags: ephemeralV2 });
        }

        if (subcommand === "issue") {
            const reason = interaction.options.getString("reason");
            const strikeId = randomUUID();

            // DB write + DM + log can take longer than Discord's 3s reply window
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            await db("strikes").insert({
                id: strikeId,
                user: user.id,
                date: new Date(),
                reason: reason,
                moderator: interaction.user.id,
            });

            const container = new ContainerBuilder()
                .setAccentColor(11730944)
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent("# A Strike has been Issued")
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                    .setSpacing(SeparatorSpacingSize.Large)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent("A Strike has been issued. If you believe this is a mistake, contact a Staff Manager or an HR member.")
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                    .setSpacing(SeparatorSpacingSize.Large)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(`**Strike ID:** \`${strikeId}\`\n**Reason:** ${reason}\n**Issued by:** <@${interaction.user.id}>`)
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                    .setSpacing(SeparatorSpacingSize.Large)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(`-# ${interaction.client.user.username} · ${new Date().toLocaleString()}`)
                );

            let dmFailed = false;
            await user
                .send({ flags: MessageFlags.IsComponentsV2, components: [container] })
                .catch(() => { dmFailed = true; });

            const component = new ContainerBuilder()
                .setAccentColor(16713222)
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent("# Success")
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(
                        `Successfully issued a strike on <@${user.id}>.` +
                        (dmFailed ? "\n-# Could not DM the user (DMs closed)." : "")
                    )
                );

            const logContainer = new ContainerBuilder()
                .setAccentColor(15802657)
                .addSectionComponents((section) => section
                    .addTextDisplayComponents((textDisplay) => textDisplay
                        .setContent("## A Strike Was Issued")
                    )
                    .setThumbnailAccessory((thumbnail) => thumbnail
                        .setURL(interaction.user.displayAvatarURL({ extension: "png" }))
                    )
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(
                        `**Moderator:** <@${interaction.user.id}> (\`${interaction.user.id}\`)\n` +
                        `**Striked user:** <@${user.id}> (\`${user.id}\`)\n` +
                        `**Strike ID:** \`${strikeId}\`\n**Reason:**`
                    )
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(reason)
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(`-# ${interaction.client.user.username} · ${new Date().toLocaleString()}`)
                );
            await sendToLogChannel(interaction.client, {
                components: [logContainer],
                flags: MessageFlags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });
            return interaction.editReply({ components: [component], flags: MessageFlags.IsComponentsV2 });
           

        }

        if (subcommand === "fetch") {
            const strikes = await db("strikes")
                .select("id", "reason", "date", "moderator")
                .where({ user: user.id })
                .orderBy("date", "desc");

            const container = new ContainerBuilder()
                .setAccentColor(7472132)
                .addTextDisplayComponents(new TextDisplayBuilder()
                    .setContent(`# Strikes for <@${user.id}> (${strikes.length})`)
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                    .setSpacing(SeparatorSpacingSize.Small)
                );

            if (strikes.length) {
                const shown = strikes.slice(0, FETCH_SHOW_LIMIT);
                shown.forEach((strike, index) => {
                    const reason = shorten(String(strike.reason ?? "No reason provided"), FETCH_REASON_LIMIT);
                    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                        `- **ID:** \`${strike.id}\` Reason: ${reason} (${new Date(strike.date).toLocaleString()}) · Issued by <@${strike.moderator}>`
                    ));

                    if (index < shown.length - 1) {
                        container.addSeparatorComponents((separator) => separator
                            .setDivider(true)
                            .setSpacing(SeparatorSpacingSize.Small)
                        );
                    }
                });

                if (strikes.length > shown.length) {
                    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                        `-# …and ${strikes.length - shown.length} older strike(s) not shown.`
                    ));
                }
            } else {
                container.addTextDisplayComponents(new TextDisplayBuilder().setContent("## No strikes found."));
            }

            container
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                    .setSpacing(SeparatorSpacingSize.Small)
                )
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(
                    `-# ${interaction.client.user.username} · ${new Date().toLocaleString()}`
                ));

            return interaction.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });
        }

        if (subcommand === "delete") {
            const strikeId = interaction.options.getString("strike");
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const strike = await db("strikes").where({ id: strikeId, user: user.id }).first();

            if (!strike) {
                return interaction.editReply({ content: "Strike not found." });
            }

            const reason = String(strike.reason ?? "No reason provided");
            await db("strikes").where({ id: strikeId, user: user.id }).delete();

            const container = new ContainerBuilder()
                .setAccentColor(96512)
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent("# Strike Termination Notice")
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent("### Greetings, your strike with the ID displayed below has been removed.")
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                    .setSpacing(SeparatorSpacingSize.Small)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(`- **ID:** \`${strike.id}\`\n Reason: ${reason} \n (${new Date(strike.date).toLocaleString()}) · Issued by <@${strike.moderator}>`)
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                    .setSpacing(SeparatorSpacingSize.Large)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent("### Please do not break the Staff Guidelines again.")
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(`-# ${interaction.client.user.username} · ${new Date().toLocaleString()}`)
                );

            let dmFailed = false;
            await user
                .send({ flags: MessageFlags.IsComponentsV2, components: [container] })
                .catch(() => { dmFailed = true; });

            const successContainer = new ContainerBuilder()
                .setAccentColor(1376006)
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent("# Success")
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(
                        `Strike with ID \`${strike.id}\` has been removed from <@${user.id}>.` +
                        (dmFailed ? "\n-# Could not DM the user (DMs closed)." : "")
                    )
                );

                 const strikedeletecontainer = new ContainerBuilder()
                .setAccentColor(196352)
                .addSectionComponents((section) => section
                    .addTextDisplayComponents((textDisplay) => textDisplay
                        .setContent("## A Strike Was Deleted")
                    )
                    .setThumbnailAccessory((thumbnail) => thumbnail
                        .setURL(interaction.user.displayAvatarURL({ extension: "png" }))
                    )
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(
                        `**Moderator:** <@${interaction.user.id}> (\`${interaction.user.id}\`)\n` +
                        `**Striked user:** <@${user.id}> (\`${user.id}\`)\n` +
                        `**Strike ID:** \`${strikeId}\`\n**Reason:**`
                    )
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(reason)
                )
                .addSeparatorComponents((separator) => separator
                    .setDivider(true)
                )
                .addTextDisplayComponents((textDisplay) => textDisplay
                    .setContent(`-# ${interaction.client.user.username} · ${new Date().toLocaleString()}`)
                );
            await sendToLogChannel(interaction.client, {
                components: [strikedeletecontainer],
                flags: MessageFlags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });

            return interaction.editReply({ components: [successContainer], flags: MessageFlags.IsComponentsV2 });
        }
    },
};