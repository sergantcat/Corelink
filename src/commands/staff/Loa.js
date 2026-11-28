const{ InteractionContextType,SlashCommandBuilder,ContainerBuilder,SeparatorBuilder,ModalBuilder,TextInputBuilder,ActionRowBuilder,PermissionFlagsBits,MessageFlags,SeparatorSpacingSize,ButtonBuilder,ButtonStyle,TextDisplayBuilder} = require('discord.js')

const { randomUUID } = require('crypto')
const knex = require('../../db')
const LOA_REQUEST_CHANNEL_ID = process.env.LOA_REQUEST_CHANNEL_ID
const LOA_ROLE_ID = process.env.LOA_ROLE_ID
const LOA_LOG_CHANNEL_ID = process.env.LOA_LOG_CHANNEL_ID


module.exports = {
    data:new SlashCommandBuilder()
    .setName('loa')
    .setDescription('Loa commannds')
    .setContexts(InteractionContextType.Guild) // staff/server-only: never usable from DMs
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)    
    .addSubcommand(sub=>sub
        .setName('panel-deploy')
        .setDescription('Deploys the request pannel')
    )
    .addSubcommand(sub=>sub
        .setName('fetch')
        .setDescription('Fetches all loas for the user')
        .addUserOption(o=>o
            .setName('user')
            .setDescription('User to fetch the loas for')
        )
    ),
    async execute(interaction) {
        const subcommand = interaction.options.getSubcommand();
         if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
            const container = new ContainerBuilder()
    .setAccentColor(13895688)
    .addTextDisplayComponents((textDisplay) => textDisplay
        .setContent(" # <:denied:1544287937628348528> Access Denied")
    )
    .addSeparatorComponents((separator) => separator
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Large)
    )
    .addTextDisplayComponents((textDisplay) => textDisplay
        .setContent("### You dont have Permision to run this command")
    )
    .addSeparatorComponents((separator) => separator
        .setDivider(true)
    )
    .addTextDisplayComponents((textDisplay) => textDisplay
        .setContent("-# **Nucleo**")
    );
        return interaction.reply({ 
              components:[container],
           flags:MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
         }

        // TODO: /loa is still being built. Until then, reply instead of letting
        // Discord show "The application did not respond".
        if(subcommand ==='panel-deploy'){
            const loachanel = LOA_REQUEST_CHANNEL_ID
            const loaid  = randomUUID()
        }

        return interaction.reply({
            content: '🚧 `/loa` isn\'t finished yet.',
            flags: MessageFlags.Ephemeral,
        });
    }
}
