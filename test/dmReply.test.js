const { test } = require('node:test');
const assert = require('node:assert/strict');
const { handleDmReplyButton, handleDmReplyModal } = require('../src/handlers/dmReplyHandler');
const { createUser, createInteraction, lastResponseText, toText } = require('./helpers/mocks');

test('reply button opens a modal that remembers which staff member to answer', async () => {
    const interaction = createInteraction();
    interaction.customId = 'dmreply_555';
    await handleDmReplyButton(interaction);

    const [method, modal] = interaction.calls[0];
    assert.equal(method, 'showModal');
    assert.equal(modal.toJSON().custom_id, 'dmreplymodal_555');
});

test('submitting the modal forwards the reply to the staff member', async () => {
    const staff = createUser('555', 'staff');
    const member = createUser('42', 'member');
    const interaction = createInteraction({ user: member, users: [staff], options: { reply_text: 'thanks!' } });
    interaction.customId = 'dmreplymodal_555';
    await handleDmReplyModal(interaction);

    assert.equal(staff.dms.length, 1);
    assert.match(toText(staff.dms[0]), /thanks!/);
    assert.match(lastResponseText(interaction), /reply has been sent/);
});

test('tells the member when the staff member cannot be reached', async () => {
    const interaction = createInteraction({ options: { reply_text: 'hi' } });
    interaction.customId = 'dmreplymodal_404';
    await handleDmReplyModal(interaction);

    assert.match(lastResponseText(interaction), /Couldn't deliver/);
});
