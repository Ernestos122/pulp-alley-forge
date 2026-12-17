// Rules check for Pulp Alley: Magic. Run from the repo root: node tests/magic-check.mjs
// It runs the rules engine straight out of index.html (sections 4 and 5 are plain JS, no JSX).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const data = JSON.parse(readFileSync(new URL('../PulpAlley_Data.json', import.meta.url), 'utf8'));
const engine = html.slice(html.indexOf('// 4. VALIDATION ENGINE'), html.indexOf('// 5b. TOPBAR COMPONENT'));
const constants = html.match(/const SKILLS = [\s\S]*?const DICE_ORDER = .*?;/)[0];
const r = new Function(`${constants}\n${engine}\nreturn { getSpellSlots, isCaster, getSpells, spellbookFits, validateAbilityForCharacter, getArcaneAbilities, computeCharacterSkills, getUsedSlots, getTotalSlots, getGrantOptions, getMaxSidekicks, getHealthDie, getGangModels, getFreePickLimit, getAbilitySlots, getSlottedAbilities, getPerkAbilities, getAvailableSlots, isLeader, getAssociateAbilities };`)();

const league = (rules = {}, extra = {}) => ({ characters: [], perks: [], associates: [], optionalRules: { magic: true, ...rules }, ...extra });
const char = (type, abilities = [], extra = {}) => {
    const t = data.characterTemplates.find(x => x.type === type);
    return { id: Math.random(), type, level: t.level, abilities, freeAbilities: [], abilityChoices: {}, spells: [], skillAssignments: {}, ...extra };
};
const slots = (c, rules) => r.getSpellSlots(c, league(rules), data);
const errors = (name, c, l = league(), viaXp = false) => r.validateAbilityForCharacter(name, c, data, l, viaXp);

// Spellbook size (book p.8): Spellcraft = level, Innate Talent = 1, both = level + 1
assert.deepEqual(slots(char('sidekick', ['Spellcraft'])), [3, 3, 3]);
assert.deepEqual(slots(char('leader', ['Innate Talent'])), [4]);
assert.equal(slots(char('leader', ['Innate Talent', 'Spellcraft'])).length, 5);
assert.deepEqual(slots(char('sidekick')), []);
assert.deepEqual(slots(char('sidekick', ['Spellcraft']), { magic: false }), []);
// Arcane Research (p.9) adds a slot capped by the research level, and never makes a caster on its own
assert.deepEqual(slots(char('sidekick', ['Innate Talent', 'Incantation Research'])), [3, 2]);
assert.deepEqual(slots(char('sidekick', ['Incantation Research'])), []);
// Realm of Magic: level 2+ only
assert.deepEqual(slots(char('ally'), { magicRealmOfMagic: true }), [2]);
assert.deepEqual(slots(char('follower'), { magicRealmOfMagic: true }), []);

// A level 3 spell cannot go in a level 2 research slot
const spell = n => data.magic.spells.find(s => s.name === n);
assert.equal(r.spellbookFits([spell('Fragor'), spell('Augeo')], [3, 2]), true);
assert.equal(r.spellbookFits([spell('Fragor'), spell('Jactus')], [3, 2]), false);

// Who can take what
assert.deepEqual(errors('Channeler', char('sidekick')), ['Spellcasters only']);
assert.deepEqual(errors('Channeler', char('sidekick', ['Innate Talent'])), []);
assert.equal(errors('Spellcraft', char('follower')).length, 1);
assert.equal(errors('Spellcraft', char('ally'), league({ magicNoStartingSpells: true })).length, 1);
assert.equal(errors('Spellcraft', char('ally'), league({ magicNoStartingSpells: true }), true).length, 0);
assert.equal(errors('Spellcraft', char('ally'), league({ magicCastersAreRare: true }, { characters: [char('leader', ['Spellcraft'])] })).length, 1);
const names = (c, max, viaXp) => r.getArcaneAbilities(c, max, league(), data, viaXp).map(a => a.name);
assert.deepEqual(names(char('gang'), 2, false), ['Acolytes']);
assert.equal(names(char('ally'), 2, false).includes('Acolytes'), false);
assert.equal(names(char('leader'), 4, false).some(n => n.endsWith('Research')), false);
assert.equal(names(char('leader'), 4, true).filter(n => n.endsWith('Research')).length, 3);

// Acolytes: 1d6 per 2 models for the chosen skill only
const gang = r.computeCharacterSkills(char('gang', ['Acolytes'], { gangModels: 5, abilityChoices: { Acolytes: ['Cunning'] } }), data);
assert.deepEqual([gang.Cunning.display, gang.Brawl.display, gang.Might.display], ['3d6', '1d6', '1d6']);

// Hindrance (core ability) hinders the two chosen skills, with Magic on or off, and nothing until they are chosen
const d6 = Object.fromEntries(['Brawl', 'Shoot', 'Dodge', 'Might', 'Finesse', 'Cunning'].map(s => [s, { count: 2, diceType: 'd6' }]));
const hindrance = (picks) => Object.values(r.computeCharacterSkills(char('sidekick', ['Hindrance'], { skillAssignments: d6, abilityChoices: { Hindrance: picks } }), data)).map(s => s.display).join(' ');
assert.equal(hindrance(['Shoot', 'Might']), '2d6 •2d6 2d6 •2d6 2d6 2d6');
assert.equal(hindrance([]), '2d6 2d6 2d6 2d6 2d6 2d6');
// Its rule against no-dice and no-action abilities holds in both directions
for (const n of ['Two-Fisted', 'Brainy', 'Beast']) assert.deepEqual(errors(n, char('sidekick', ['Hindrance'])), ['Incompatible with Hindrance'], n);
assert.deepEqual(errors('Agile', char('sidekick', ['Hindrance'])), []);
assert.deepEqual(errors('Hindrance', char('sidekick', ['Brainy'])), ['Incompatible with no-dice abilities']);
// A skill pick must be a plain string, or the editor never shows the picker
for (const a of [...Object.values(data.abilities).flat(), ...data.magic.abilities])
    for (const e of a.effects) if (Array.isArray(e.target)) assert.equal(e.target.some(t => t.startsWith('pick')), false, a.name);

// Every free ability on offer is a real one: Creeper offers the whole Epic group, Beast its own list
const everyAbility = new Set(Object.values(data.abilities).flat().map(a => a.name));
for (const a of Object.values(data.abilities).flat())
    for (const e of a.effects) if (e.type === 'grantFreeAbilities')
        for (const n of r.getGrantOptions(e, data)) assert(everyAbility.has(n), `${a.name} offers "${n}"`);
const grant = (group, name) => r.getGrantOptions(data.abilities[group].find(a => a.name === name).effects.find(e => e.type === 'grantFreeAbilities'), data);
assert.equal(grant('epic', 'Creeper').length, data.abilities.epic.length);
assert.equal(grant('level1', 'Beast').length, 9);
// ── Core rules the app has to apply, each with a name so one failure does not hide the rest ──
const failed = [];
const rule = (name, fn) => { try { fn(); } catch (e) { failed.push(`${name}: ${e.message.replace(/\s+/g, ' ')}`); } };
const dice = (c, l = league()) => Object.values(r.computeCharacterSkills(c, data, data.genres.find(g => g.name === l.genre), l)).map(s => s.display).join(' ');
const health = (c, l = league()) => r.getHealthDie(c, { ...l, characters: [c] }, data);
const leaderDice = Object.fromEntries(['Brawl', 'Shoot', 'Dodge', 'Might', 'Finesse', 'Cunning'].map(s => [s, { count: 3, diceType: 'd10' }]));
const society = (name, perk, rank) => ({ campaignState: { reputation: 130, secretSociety: name, secretSocietyPerks: [{ rank, name: perk }] } });

rule('Health goes up with Big and Giant, to d12 at most', () => {
    assert.equal(health(char('sidekick')), 'd8');
    assert.equal(health(char('sidekick', ['Big'])), 'd10');
    assert.equal(health(char('epic', ['Giant'])), 'd12');
    assert.equal(health(char('epic', ['Giant'], { freeAbilities: ['Big'] })), 'd12');
    assert.equal(health(char('follower')), 'd6*');
    assert.equal(health(char('gang', ['Big'])), 'none');
});
rule('Duo gives the Sidekick d10 Health and one more ability', () => {
    const duo = league({}, { perks: ['Duo'] });
    assert.equal(health(char('sidekick'), duo), 'd10');
    assert.equal(health(char('leader'), duo), 'd10');
    assert.equal(r.getAbilitySlots(char('sidekick'), duo, data), 3);
    assert.equal(r.getAbilitySlots(char('leader'), duo, data), 3);
});
rule('Gritty caps Health at d8', () => {
    const west = league({}, { genre: 'Pulp Westerns' });
    assert.equal(health(char('leader'), west), 'd8');
    assert.equal(health(char('follower'), west), 'd6*');
});
rule('True Believer rolls as many dice as the character level', () => {
    assert.equal(dice(char('sidekick', ['True Believer'], { skillAssignments: d6 })), '3d6 — 3d6 3d6 3d6 3d6');
    assert.equal(dice(char('ally', ['True Believer'], { skillAssignments: d6 })), '2d6 — 2d6 2d6 2d6 2d6');
});
rule('Mobs roll 1d6 for everything and fill one slot', () => {
    assert.equal(dice(char('gang')), '3d6 3d6 1d6 3d6 1d6 1d6');
    assert.equal(dice(char('gang', ['Mob'])), '1d6 1d6 1d6 1d6 1d6 1d6');
    const l = league({}, { characters: [char('gang', ['Mob'])] });
    assert.deepEqual([r.getUsedSlots(l, data), r.getTotalSlots(l, data)], [1, 10]);
});
rule('Sixth-Man gangs have six models', () => {
    assert.equal(r.getGangModels(char('gang')), 5);
    assert.equal(r.getGangModels(char('gang', ['Sixth-Man'])), 6);
    assert.equal(r.getGangModels(char('gang', ['Sixth-Man'], { gangModels: 3 })), 3);
});
rule('Abilities stay with the character types allowed to take them', () => {
    for (const t of ['leader', 'epic']) assert.equal(errors('True Believer', char(t)).length, 1, t);
    for (const t of ['follower', 'ally', 'sidekick', 'gang']) assert.deepEqual(errors('True Believer', char(t)), [], t);
    for (const t of ['leader', 'epic']) assert.equal(errors('Bodyguard', char(t)).length, 1, t);
    assert.deepEqual(errors('Bodyguard', char('sidekick')), []);
    for (const n of ['Agile', 'Dithering']) assert.equal(errors(n, char('gang')).length, 1, n);
    for (const n of ['Fierce', 'Big', 'Loyal']) assert.deepEqual(errors(n, char('gang')), [], n);
});
rule('Free picks from the same list add up', () => {
    assert.equal(r.getFreePickLimit(['level1'], ['Dithering'], data), 2);
    assert.equal(r.getFreePickLimit(['level1'], ['Dithering', 'Hindrance'], data), 4);
    assert.equal(r.getFreePickLimit(['epic'], ['Beast', 'Creeper'], data), 2);
});
rule('Reputation adds roster slots, and slots for Associates only', () => {
    const rep = (reputation, associates = []) => { const l = league({}, { campaignState: { reputation }, associates }); return [r.getUsedSlots(l, data), r.getTotalSlots(l, data)]; };
    assert.deepEqual(rep(24), [0, 10]);
    assert.deepEqual(rep(25), [0, 11]);
    assert.deepEqual(rep(100), [0, 12]);
    assert.deepEqual(rep(49, [{}, {}]), [2, 11]);
    assert.deepEqual(rep(50, [{}, {}]), [1, 11]);
    assert.deepEqual(rep(75, [{}]), [0, 11]);
});
rule('Secret Society rank 4 raises the Leader only', () => {
    const honour = league({}, society('The Society (I.R.E.S.)', 'Mantle of Honour', 4));
    assert.equal(dice(char('leader', [], { skillAssignments: leaderDice }), honour), '3d10 3d12 3d10 3d10 3d12 3d10');
    assert.equal(dice(char('sidekick', [], { skillAssignments: d6 }), honour), '2d6 2d6 2d6 2d6 2d6 2d6');
    assert.equal(health(char('leader'), league({}, society('The Guild (G13)', 'Endless River', 4))), 'd12');
});
rule('Specialists lowers three Leader skills and raises one of everybody else', () => {
    const l = league({}, { perks: ['Specialists'] });
    const pick = (...s) => ({ abilityChoices: { Specialists: s } });
    assert.equal(dice(char('leader', [], { skillAssignments: leaderDice, ...pick('Brawl', 'Shoot', 'Dodge') }), l), '3d8 3d8 3d8 3d10 3d10 3d10');
    assert.equal(dice(char('ally', [], { skillAssignments: d6, ...pick('Might') }), l), '2d6 2d6 2d6 2d8 2d6 2d6');
    assert.equal(dice(char('ally', [], { skillAssignments: d6, ...pick('Might', 'Brawl') }), l), '2d6 2d6 2d6 2d8 2d6 2d6', 'one skill at most');
    assert.equal(dice(char('leader', [], { skillAssignments: leaderDice, ...pick('Brawl') }), league()), '3d10 3d10 3d10 3d10 3d10 3d10', 'nothing without the perk');
});
rule('A Sidekick can act as Leader only when the league has no Leader', () => {
    const c = char('sidekick', [], { id: 'sk' });
    assert.equal(r.isLeader(c, league({}, { perks: ['Mastermind'], actingLeaderId: 'sk' })), true);
    assert.equal(r.isLeader(c, league({}, { characters: [c, char('leader')], actingLeaderId: 'sk' })), false);
});
rule('Mastermind: the first Sidekick is free', () => {
    assert.equal(r.getUsedSlots(league({}, { perks: ['Mastermind'], characters: [char('sidekick')] }), data), 1);
});
rule('Commander and Mastermind slots are for level 1 and 2 characters', () => {
    const l = (characters) => league({}, { characters });
    const leader = char('leader', ['Commander']);
    assert.deepEqual([r.getAvailableSlots(l([leader]), data, true), r.getAvailableSlots(l([leader]), data)], [14, 10]);
    assert.deepEqual([r.getAvailableSlots(l([leader, char('ally'), char('ally')]), data, true), r.getAvailableSlots(l([leader, char('ally'), char('ally')]), data)], [10, 10]);
    assert.equal(r.getAvailableSlots(l([char('ally')]), data), 8);
});
rule('Perks such as Amphibians add an ability without using a slot', () => {
    const slotted = (c, l) => r.getSlottedAbilities(c, l, data);
    assert.deepEqual(slotted(char('ally', ['Agile', 'Aquatic']), league({}, { perks: ['Amphibians'] })), ['Agile']);
    assert.deepEqual(slotted(char('ally', ['Agile', 'Aquatic']), league()), ['Agile', 'Aquatic']);
    assert.deepEqual(slotted(char('ally', ['Agile', 'Fierce'], { learnedAbilities: ['Fierce'] }), league()), ['Agile'], 'learned with XP');
    assert.deepEqual(r.getPerkAbilities(league({}, society('The Guild (G13)', 'Obscure by Clouds', 3)), data), ['Shadowy']);
    assert.equal(r.getAbilitySlots(char('ally'), league({}, { perks: ['Companions'] }), data), 2);
    const given = data.perks.filter(p => /may include the/.test(p.description));
    assert.equal(given.length, 11);
    for (const p of given) assert(everyAbility.has(p.extraAbility), p.name);
});
assert.equal(failed.length, 0, `\n${failed.join('\n')}\n`);

// Every ready-made caster computes to the dice printed on its card and has a legal build
const printed = {
    'Hanamura Sumire': '•2d6 — 4d8 4d8 2d6 3d8',
    'Hanamura Yuri': '4d8 — 4d8 3d8 2d6 2d6',
    'Hanamura Tsubaki': '— •2d6 4d8 2d6 3d8 4d8',
    'Hanamura Sakura': '— •2d6 4d8 2d6 4d8 3d8',
    'Slim McCoy': '3d8 2d6 3d8 3d8 2d6 2d6',
    'Neva Babul': '•2d6 •2d6 3d8 3d8 2d6 3d8',
};
for (const p of data.magic.premadeCharacters) {
    const c = char('sidekick', p.abilities, p);
    const skills = r.computeCharacterSkills(c, data);
    assert.equal(Object.values(skills).map(s => s.display).join(' '), printed[p.name], p.name);
    assert.equal(r.getSpells(c, data).length, p.spells.length, p.name);
    assert.equal(r.spellbookFits(r.getSpells(c, data), slots(c)), true, p.name);
}

// League of Legends: four Sidekicks are included in the perk's 10 slots
const sisters = league({}, { perks: ['League of Legends'], characters: Array.from({ length: 4 }, () => char('sidekick')) });
assert.equal(r.getUsedSlots(sisters, data), 10);
assert.equal(r.getTotalSlots(sisters, data), 10);
assert.equal(r.getMaxSidekicks(sisters), 4);

// Turning Magic off leaves the core lists alone
assert.equal(r.getAssociateAbilities(league({ magic: false }), data).length, 15);
assert.equal(r.getAssociateAbilities(league(), data).length, 24);
console.log('magic rules: all checks passed');
