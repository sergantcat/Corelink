const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { PermissionFlagsBits } = require('discord.js');
const { createFakeDb, requireWithDb, createInteraction, lastResponseText } = require('./helpers/mocks');

const REVIEWER_ROLE = '777';
let affiliates;

beforeEach(() => {
    process.env.REVIEW_ROLE_ID = REVIEWER_ROLE;
    process.env.REVIEW_CHANNEL_ID = '1';
    affiliates = requireWithDb('commands/community/Affiliates.js', createFakeDb());
});

/** Fake click on a review button (Accept/Deny) on an application message. */
function clickReviewButton({ customId = 'app_accept_42', status = '⏳ Pending Review', roles = [], permissions = [] } = {}) {
    const interaction = createInteraction({ permissions, member: { roles } });
    interaction.customId = customId;
    interaction.isButton = () => true;
    interaction.isModalSubmit = () => false;
    interaction.message = {
        edits: [],
        embeds: [{ fields: [{ name: 'Server Name', value: 'Cool Server' }, { name: 'Status', value: status }] }],
        edit: async (payload) => { interaction.message.edits.push(payload); },
    };
    return interaction;
}

for (const customId of ['app_accept_42', 'app_deny_42', 'app_deny_reason_42']) {
    test(`${customId}: members without the reviewer role are refused`, async () => {
        const interaction = clickReviewButton({ customId });
        await affiliates.handleApplicationInteractions(interaction);

        assert.match(lastResponseText(interaction), /Only application reviewers/);
        assert.equal(interaction.message.edits.length, 0, 'application must not change');
    });
}

test('reviewers (by role) can deny', async () => {
    const interaction = clickReviewButton({ customId: 'app_deny_42', roles: [REVIEWER_ROLE] });
    await affiliates.handleApplicationInteractions(interaction);

    assert.equal(interaction.message.edits.length, 1);
    assert.match(lastResponseText(interaction), /Application denied/);
});

test('admins can review without the role', async () => {
    const interaction = clickReviewButton({ customId: 'app_deny_42', permissions: [PermissionFlagsBits.Administrator] });
    await affiliates.handleApplicationInteractions(interaction);

    assert.equal(interaction.message.edits.length, 1);
});

test('an already-handled application cannot be decided again', async () => {
    const interaction = clickReviewButton({ roles: [REVIEWER_ROLE], status: '✅ Accepted' });
    await affiliates.handleApplicationInteractions(interaction);

    assert.match(lastResponseText(interaction), /already been handled/);
    assert.equal(interaction.message.edits.length, 0);
});

test('anyone can still open the application form', async () => {
    const interaction = clickReviewButton({ customId: 'app_apply' });
    await affiliates.handleApplicationInteractions(interaction);

    assert.equal(interaction.calls[0][0], 'showModal');
});
