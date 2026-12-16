// Rules check for Pulp Alley: Magic. Run from the repo root: node tests/magic-check.mjs
// It runs the rules engine straight out of index.html (sections 4 and 5 are plain JS, no JSX).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const data = JSON.parse(readFileSync(new URL('../PulpAlley_Data.json', import.meta.url), 'utf8'));
const engine = html.slice(html.indexOf('// 4. VALIDATION ENGINE'), html.indexOf('// 5b. TOPBAR COMPONENT'));
const constants = html.match(/const SKILLS = [\s\S]*?const DICE_ORDER = .*?;/)[0];
const r = new Function(`${constants}\n${engine}\nreturn { getSpellSlots, isCaster, getSpells, spellbookFits, validateAbilityForCharacter, getArcaneAbilities, computeCharacterSkills, getUsedSlots, getTotalSlots, getGrantOptions, getMaxSidekicks, getAssociateAbilities };`)();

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
