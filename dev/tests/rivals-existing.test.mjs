// Existing characters as rivals: a link to a character already in the story,
// never a copied profile; a real in-story rivalry, never teasing; never a partner.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RIVAL_PROFILE_FIELDS, RIVAL_PARTNER_REFUSAL, RIVAL_FAMILY_PARTNER, addRivalProposal, acceptRivalProposal, declineRivalProposal,
  updateRivalProposal, exampleRivalProposal, normalizeRivalData, rivalProposalIssues, rivalView,
} from '../extension/ui/rival-model.js';
import { renderRivals, handleRivalAction, invalidateRivalTransientState } from '../extension/ui/rivals.js';

const empty = () => ({ proposals: [], established: [], dismissedTriggers: [] });
const grounding = exampleRivalProposal().grounding;
const profile = name => Object.fromEntries(RIVAL_PROFILE_FIELDS.map(field => [field.id, field.id === 'name' ? name : '']));
const linked = (n = 1, extra = {}) => ({
  id: `existing_${n}`, triggerId: `existing_trigger_${n}`, origin: 'manual', portrait: '', approach: 'friendly', grounding,
  existing: { source: 'lorebook', reference: 'Guild lorebook · Kael', relationship: 'colleague', basis: 'declared', moment: '“One day I will be better than you.”' },
  profile: profile('Kael'), ...extra,
});

test('An existing character links instead of copying a profile, and is accepted on the rivalry details', () => {
  let data = addRivalProposal(empty(), linked());
  assert.deepEqual(rivalProposalIssues(data.proposals[0]), []);
  data = acceptRivalProposal(data, 'existing_1');
  const rival = rivalView({ values: { 'rivalState.data': data } }).established[0];
  assert.equal(rival.existing.basis, 'declared');
  assert.equal(rival.profile.appearance, '');
  assert.equal(rival.known.role, 'rival');
  // An original proposal keeps its old shape and its full profile requirements.
  const original = addRivalProposal(empty(), exampleRivalProposal()).proposals[0];
  assert.equal('existing' in original, false);
  assert.match(rivalProposalIssues({ ...original, profile: profile('Elm') }).join(' '), /Add species/);
});

test('A romantic partner, a friendship-seeking start and a duplicate are refused', () => {
  const partner = addRivalProposal(empty(), linked(1, { existing: { ...linked().existing, relationship: 'romantic' } }));
  assert.deepEqual(rivalProposalIssues(partner.proposals[0]), [RIVAL_PARTNER_REFUSAL]);
  assert.throws(() => acceptRivalProposal(partner, 'existing_1'), /romantic partner cannot become a rival/);
  assert.throws(() => normalizeRivalData({ ...empty(), established: [{ ...linked(), initialApproach: 'friendly', existing: { ...linked().existing, relationship: 'romantic' }, events: [] }] }, { strict: true }), /complete approved profile/);
  const friendship = addRivalProposal(empty(), linked(1, { approach: 'friendship' }));
  assert.match(rivalProposalIssues(friendship.proposals[0]).join(' '), /friendly rivalry, envious or hostile/);
  const once = addRivalProposal(empty(), linked(1));
  assert.throws(() => addRivalProposal(once, linked(2)), /already has a rival proposal or is already a rival/);
  assert.throws(() => addRivalProposal(acceptRivalProposal(once, 'existing_1'), linked(2)), /already a rival/);
  // Declining removes only the proposal; a new opportunity can link the same character later.
  const declined = declineRivalProposal(once, 'existing_1');
  assert.equal(addRivalProposal(declined, linked(3)).proposals.length, 1);
  assert.throws(() => updateRivalProposal(once, { ...linked(1), existing: undefined, profile: exampleRivalProposal().profile }), /cannot switch between a new character and an existing one/);
  assert.throws(() => normalizeRivalData({ ...empty(), proposals: [linked(1, { existing: { ...linked().existing, basis: 'teasing' } })] }, { strict: true }), /What set up the rivalry needs a supported option/);
  const draft = addRivalProposal(empty(), linked(1, { existing: { source: 'npc', reference: '', relationship: '', basis: '', moment: '' } }));
  assert.equal(rivalProposalIssues(draft.proposals[0]).length, 4);
  // Only the name is stored for an existing character; anything else is refused on import and blanked when tolerant.
  const copied = linked(1, { profile: { ...profile('Kael'), appearance: 'Tall, scarred.' } });
  assert.throws(() => normalizeRivalData({ ...empty(), proposals: [copied] }, { strict: true }), /Only their name is stored here/);
  assert.equal(normalizeRivalData({ ...empty(), proposals: [copied] }).proposals[0].profile.appearance, '');
});

test('A Family Tree partner cannot be accepted even when the proposal says Friend', () => {
  const tree = (bots) => ({ 'familyTree.bots': bots });
  const home = { id: 'b1', name: 'Home', members: [{ id: 'self', name: 'You', kind: 'user' }, { id: 'k', name: 'kael', kind: 'existing' }], relations: [{ id: 'r', from: 'k', to: 'self', type: 'partner' }] };
  const other = { id: 'b2', name: 'Guild', members: [{ id: 'self2', name: 'You', kind: 'user' }, { id: 'k2', name: 'Kael', kind: 'existing' }], relations: [] };
  const data = addRivalProposal(empty(), linked(1, { existing: { ...linked().existing, relationship: 'friend' } }));
  const view = rivalView({ values: { 'rivalState.data': data, ...tree([other, home]) } });
  assert.deepEqual(view.proposals[0].issues, [RIVAL_FAMILY_PARTNER]);
  // Without the partner link the same proposal is ready, and an original rival is never affected.
  assert.deepEqual(rivalView({ values: { 'rivalState.data': data, ...tree([other]) } }).proposals[0].issues, []);
  const original = addRivalProposal(empty(), { ...exampleRivalProposal(), profile: { ...exampleRivalProposal().profile, name: 'Kael' } });
  assert.deepEqual(rivalView({ values: { 'rivalState.data': original, ...tree([home]) } }).proposals[0].issues, []);
});

test('Draft proposal asks who first; the existing editor offers characters from the workspace', async () => {
  invalidateRivalTransientState();
  const modals = [], toasts = [];
  const state = { nativeMode: false, values: {
    'rivalState.data': empty(),
    'familyTree.bots': [
      { id: 'a', name: 'Work', members: [{ id: 'me', name: 'You', kind: 'user' }, { id: 'lia2', name: 'Lia', kind: 'existing' }], relations: [] },
      { id: 'b', name: 'Home', members: [{ id: 'self', name: 'You', kind: 'user' }, { id: 'lia', name: 'Lia', kind: 'existing' }, { id: 'tom', name: 'Tom', kind: 'custom' }, { id: 'pip', name: 'Pip', kind: 'pet' }], relations: [{ id: 'r1', from: 'self', to: 'lia', type: 'partner' }, { id: 'r2', from: 'tom', to: 'self', type: 'sibling' }] },
    ],
    'npcRelations.data': { actors: [{ id: 'a', name: 'Mara' }], connections: [] },
  } };
  const api = { state, toast: text => toasts.push(text), render() {}, modal: options => modals.push(options), closeModal() {}, changed() {} };
  await handleRivalAction('rival:new', { dataset: {} }, api);
  assert.match(modals.at(-1).body, /data-action="rival:new-original"/);
  assert.match(modals.at(-1).body, /data-action="rival:new-existing"/);
  assert.match(modals.at(-1).body, /romantic partner cannot become one/);
  await handleRivalAction('rival:new-existing', { dataset: {} }, api);
  const body = modals.at(-1).body;
  assert.match(body, /name="existing.relationship"/);
  assert.match(body, /name="existing.moment"/);
  assert.doesNotMatch(body, /name="profile.appearance"/);
  assert.match(body, /Lia · Family Tree member \(partner\)/);
  assert.match(body, /Tom · Family Tree member</);
  assert.doesNotMatch(body, /Pip ·|>You ·/);
  assert.match(body, /Mara · NPC Relationships cast/);
  assert.doesNotMatch(body, /value="friendship"/);
  assert.deepEqual(toasts, []);
  // Cards and the review show the link and the moment, not a biography.
  state.values['rivalState.data'] = addRivalProposal(empty(), linked());
  const html = renderRivals(state);
  assert.match(html, /Existing character/);
  assert.match(html, /Lorebook entry · Classmate, teammate or colleague/);
  await handleRivalAction('rival:review', { dataset: { id: 'existing_1', stamp: html.match(/data-id="existing_1" data-stamp="([^"]+)"/)[1] } }, api);
  assert.match(modals.at(-1).body, /What they said or did/);
  assert.match(modals.at(-1).body, /One day I will be better than you/);
  assert.match(modals.at(-1).body, /Nothing there is copied or changed/);
  // A Family Tree partner proposed by hand cannot be accepted.
  state.values['rivalState.data'] = addRivalProposal(empty(), linked(1, { profile: profile('Lia'), existing: { ...linked().existing, source: 'family', reference: 'Family Tree · Lia', relationship: 'friend' } }));
  const partnerHtml = renderRivals(state);
  await handleRivalAction('rival:review', { dataset: { id: 'existing_1', stamp: partnerHtml.match(/data-id="existing_1" data-stamp="([^"]+)"/)[1] } }, api);
  assert.match(modals.at(-1).body, /lists them as your character’s partner/);
  assert.match(modals.at(-1).footer, /data-action="rival:accept"[^>]*disabled|disabled[^>]*data-action="rival:accept"/);
});
