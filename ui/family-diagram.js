import { esc } from './ui.js';
import { isFormerTie, kinOffset, relationshipToUser } from './family-model.js';
import { renderFamilyTreeArt } from './family-tree-art.js';

// Original, interactive genealogy artwork. Links are explicit local records;
// this renderer does not infer characters or modify a family's saved data.
const CARD_W = 168;
const CARD_H = 124;
const PITCH_X = 204;
const PITCH_Y = 176;
const PAD = 28;
const TOP = 34;
const sameGeneration = type => type === 'partner' || type === 'sibling';
const safePortrait = value => typeof value === 'string' && value.length <= 90000 && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : '';
const tidy = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const initials = value => tidy(value).split(' ').filter(Boolean).slice(0, 2).map(part => [...part][0]).join('').toUpperCase() || '?';
const number = value => Number(value.toFixed(2));

function fitText(value, width, size = 14) {
  const text = tidy(value);
  const charWidth = char => /[MW@#%]/.test(char) ? .88 : /[ilI1.,'!|]/.test(char) ? .27 : /\s/.test(char) ? .3 : /[A-Z0-9]/.test(char) ? .62 : /[^\u0000-\u00ff]/.test(char) ? 1 : .53;
  if ([...text].reduce((sum, char) => sum + charWidth(char) * size, 0) <= width) return text;
  let used = 0, result = '';
  for (const char of [...text]) {
    const next = charWidth(char) * size;
    if (used + next > width - size) return result.trimEnd() + '…';
    used += next; result += char;
  }
  return text;
}

function makeLayout(bot) {
  const all = Array.isArray(bot?.members) ? bot.members.filter(item => item && typeof item.id === 'string') : [];
  const people = all.filter(item => item.kind !== 'pet');
  const pets = all.filter(item => item.kind === 'pet');
  const ids = new Set(people.map(item => item.id));
  const index = new Map(people.map((item, i) => [item.id, i]));
  const edges = (Array.isArray(bot?.relations) ? bot.relations : []).filter(edge => edge && ids.has(edge.from) && ids.has(edge.to) && edge.from !== edge.to && ['parent','guardian','partner','sibling'].includes(edge.type));
  // A grandmother or cousin whose link through the people between is not known.
  const kin = (Array.isArray(bot?.relations) ? bot.relations : []).filter(edge => edge && edge.type === 'kin' && ids.has(edge.from) && ids.has(edge.to) && edge.from !== edge.to);
  const parents = edges.filter(edge => edge.type === 'parent'), lateral = [];
  const leadsTo = (from, to) => {
    const seen = new Set(), queue = [from];
    while (queue.length) { const current = queue.shift(); if (current === to) return true; if (seen.has(current)) continue; seen.add(current); for (const edge of parents) if (edge.from === current) queue.push(edge.to); }
    return false;
  };
  // A guardian who looks after their own elder is drawn beside them, not as a branch.
  for (const edge of edges.filter(item => item.type === 'guardian')) (leadsTo(edge.to, edge.from) ? lateral : parents).push(edge);
  const leader = new Map(people.map(item => [item.id, item.id]));
  const find = id => { let current = id; while (leader.get(current) !== current) current = leader.get(current); return current; };
  const groupPath = (from, to) => {
    const seen = new Set(), queue = [from];
    while (queue.length) {
      const current = queue.shift();
      if (current === to) return true;
      if (seen.has(current)) continue;
      seen.add(current);
      for (const edge of parents) if (find(edge.from) === current && find(edge.to) !== current) queue.push(find(edge.to));
    }
    return false;
  };
  // Co-parents share a generation, but this does not invent a partnership.
  // Never merge a recorded ancestor into its own descendant.
  const peers = edges.filter(edge => sameGeneration(edge.type)).sort((a,b) => (a.type === 'partner' ? 0 : 1) - (b.type === 'partner' ? 0 : 1));
  for (const child of people) {
    const coParents = parents.filter(edge => edge.to === child.id && edge.type === 'parent');
    for (let i = 1; i < coParents.length; i++) peers.push({ from: coParents[0].from, to: coParents[i].from });
  }
  for (const edge of peers) {
    const from = find(edge.from), to = find(edge.to);
    if (from !== to && !groupPath(from, to) && !groupPath(to, from)) leader.set(to, from);
  }
  const groups = [...new Set(people.map(item => find(item.id)))];
  const outgoing = new Map(groups.map(id => [id, new Set()]));
  const incoming = new Map(groups.map(id => [id, 0]));
  for (const edge of parents) {
    const from = find(edge.from), to = find(edge.to);
    if (from === to || outgoing.get(from).has(to)) continue;
    outgoing.get(from).add(to); incoming.set(to, incoming.get(to) + 1);
  }
  const rank = new Map(groups.map(id => [id, 0]));
  const queue = groups.filter(id => incoming.get(id) === 0);
  while (queue.length) {
    const id = queue.shift();
    for (const child of outgoing.get(id)) {
      rank.set(child, Math.max(rank.get(child), rank.get(id) + 1));
      incoming.set(child, incoming.get(child) - 1);
      if (incoming.get(child) === 0) queue.push(child);
    }
  }
  const component = new Map();
  let componentIndex = 0;
  for (const person of people) {
    if (component.has(person.id)) continue;
    const pending = [person.id];
    while (pending.length) {
      const id = pending.shift();
      if (component.has(id)) continue;
      component.set(id, componentIndex);
      for (const edge of edges) if (edge.from === id) pending.push(edge.to); else if (edge.to === id) pending.push(edge.from);
    }
    componentIndex++;
  }
  const rootId = ids.has(bot.rootId) ? bot.rootId : people[0]?.id;
  const rootComponent = component.get(rootId);
  const linked = new Set((Array.isArray(bot?.relations) ? bot.relations : []).filter(edge => edge && edge.from !== edge.to).flatMap(edge => [edge.from, edge.to]));
  const tray = people.filter(person => person.id !== rootId && !linked.has(person.id));
  const placed = people.filter(person => !tray.includes(person));
  const rootRank = rootId ? rank.get(find(rootId)) : 0;
  // Each branch counts its own generations; a relative further off brings theirs to the right height.
  const shift = new Map([[rootComponent, -rootRank]]), kinLinks = [];
  for (let before = -1; shift.size !== before;) {
    before = shift.size;
    for (const edge of kin) {
      const from = component.get(edge.from), to = component.get(edge.to), fromRank = rank.get(find(edge.from)), toRank = rank.get(find(edge.to)), step = kinOffset(edge);
      if (from === to || shift.has(from) === shift.has(to)) continue;
      if (shift.has(from)) shift.set(to, fromRank + shift.get(from) + step - toRank);
      else shift.set(from, toRank + shift.get(to) - step - fromRank);
    }
  }
  for (const edge of kin) if (component.get(edge.from) !== component.get(edge.to)) kinLinks.push(edge);
  const levels = new Map(people.map(person => [person.id, rank.get(find(person.id)) + (shift.get(component.get(person.id)) ?? 0)]));
  const rowLevels = [...new Set(placed.map(person => levels.get(person.id)))].sort((a,b) => a-b);
  const rows = new Map(rowLevels.map(level => [level, placed.filter(person => levels.get(person.id) === level)]).filter(([, row]) => row.length));
  const position = new Map();
  const rowFor = level => rowLevels.indexOf(level);
  // Whoever belongs to the family only through a marriage that is over stands at the edge of the row, a gap
  // away: the former spouse and their own relatives. A child the two share stays with both.
  const near = new Set([rootId]), reach = [rootId], partedFrom = new Map();
  for (const edge of edges) if (edge.type === 'partner' && isFormerTie(edge)) for (const [one, two] of [[edge.from, edge.to], [edge.to, edge.from]]) partedFrom.set(one, [...partedFrom.get(one) ?? [], two]);
  for (const id of reach) for (const edge of [...edges, ...kin]) {
    if ((edge.from !== id && edge.to !== id) || (edge.type === 'partner' && isFormerTie(edge))) continue;
    const next = edge.from === id ? edge.to : edge.from;
    if (near.has(next) || (edge.type === 'parent' && edge.to === id && (partedFrom.get(next) ?? []).some(other => near.has(other) && parents.some(item => item.to === id && item.from === other)))) continue;
    near.add(next); reach.push(next);
  }
  const apart = new Set(partedFrom.size ? placed.filter(person => component.get(person.id) === rootComponent && !near.has(person.id)).map(person => person.id) : []);
  const GAP = Math.round(PITCH_X * .55), gapIn = row => row.some(person => apart.has(person.id)) && row.some(person => !apart.has(person.id)) ? GAP : 0;
  const width = Math.max(700, ...[...rows.values()].map(row => row.length * PITCH_X - (PITCH_X - CARD_W) + gapIn(row) + PAD * 2));
  const arrange = (level, direction = 0) => {
    const row = rows.get(level) || [];
    const score = person => {
      const neighbors = parents.filter(edge => direction < 0 ? edge.from === person.id : direction > 0 ? edge.to === person.id : false).map(edge => position.get(direction < 0 ? edge.to : edge.from)?.x).filter(Number.isFinite);
      return neighbors.length ? neighbors.reduce((sum, x) => sum + x, 0) / neighbors.length : width / 2;
    };
    const remaining = new Set(row.map(person => person.id));
    const ordered = [...row].sort((a,b) => score(a)-score(b) || index.get(a.id)-index.get(b.id));
    const units = [];
    for (const first of ordered) {
      if (!remaining.has(first.id)) continue;
      const unit = [], pending = [first.id];
      while (pending.length) {
        const id = pending.shift();
        if (!remaining.has(id)) continue;
        remaining.delete(id); unit.push(row.find(person => person.id === id));
        for (const edge of edges) if (edge.type === 'partner' && !isFormerTie(edge)) {
          if (edge.from === id && remaining.has(edge.to)) pending.push(edge.to);
          if (edge.to === id && remaining.has(edge.from)) pending.push(edge.from);
        }
      }
      unit.sort((a,b) => (a.id === rootId ? -1 : b.id === rootId ? 1 : index.get(a.id)-index.get(b.id)));
      units.push(unit);
    }
    const away = units.filter(unit => unit.every(person => apart.has(person.id)));
    for (const unit of away) units.splice(units.indexOf(unit), 1);
    if (level === 0) {
      const rootUnitIndex = units.findIndex(unit => unit.some(person => person.id === rootId));
      if (rootUnitIndex >= 0) {
        const [unit] = units.splice(rootUnitIndex, 1);
        units.splice(Math.ceil(units.length / 2), 0, unit);
      }
    }
    // The former spouse first, their relatives behind them.
    away.sort((a, b) => Number(b.some(person => partedFrom.has(person.id))) - Number(a.some(person => partedFrom.has(person.id))));
    const beside = units.flat(), finalRow = [...beside, ...away.flat()], gap = beside.length && away.length ? GAP : 0;
    const rowWidth = finalRow.length * CARD_W + Math.max(0, finalRow.length - 1) * (PITCH_X - CARD_W) + gap;
    const target = direction ? finalRow.reduce((sum, person) => sum + score(person), 0) / Math.max(1, finalRow.length) : width / 2;
    const center = Math.max(PAD + rowWidth / 2, Math.min(width - PAD - rowWidth / 2, target));
    for (let i = 0; i < finalRow.length; i++) position.set(finalRow[i].id, { x: number(center - rowWidth / 2 + CARD_W / 2 + i * PITCH_X + (i >= beside.length ? gap : 0)), y: TOP + rowFor(level) * PITCH_Y, level });
  };
  if (rows.has(0)) arrange(0);
  for (const level of rowLevels.filter(level => level < 0).reverse()) arrange(level, -1);
  for (const level of rowLevels.filter(level => level > 0)) arrange(level, 1);
  for (const level of rowLevels) if ((rows.get(level)||[]).some(person => !position.has(person.id))) arrange(level);
  const mainBottom = rowLevels.length ? TOP + (rowLevels.length - 1) * PITCH_Y + CARD_H : TOP + 100;
  const petColumns = Math.min(2, Math.max(1, pets.length));
  const petWidth = petColumns * CARD_W + (petColumns - 1) * 12 + 24;
  const petTop = mainBottom + 12;
  const petHeight = 36 + Math.ceil(pets.length / petColumns) * 76;
  const petLeft = width - petWidth - PAD;
  for (let i = 0; i < pets.length; i++) position.set(pets[i].id, { x: petLeft + 12 + CARD_W / 2 + (i % petColumns) * (CARD_W + 12), y: petTop + 32 + Math.floor(i / petColumns) * 76, pet: true });
  const columnsFor = room => Math.max(1, Math.min(tray.length, Math.floor((room - 24 + 12) / (CARD_W + 12))));
  const besidePets = !pets.length || tray.length < 2 || columnsFor(petLeft - 12 - PAD) >= 2;
  const trayLeft = PAD, trayTop = besidePets ? petTop : petTop + petHeight + 12;
  const trayColumns = columnsFor((besidePets && pets.length ? petLeft - 12 : width - PAD) - trayLeft);
  const trayWidth = trayColumns * CARD_W + (trayColumns - 1) * 12 + 24, trayHeight = 36 + Math.ceil(tray.length / trayColumns) * 76;
  for (let i = 0; i < tray.length; i++) position.set(tray[i].id, { x: trayLeft + 12 + CARD_W / 2 + (i % trayColumns) * (CARD_W + 12), y: trayTop + 32 + Math.floor(i / trayColumns) * 76, compact: true });
  const height = Math.max(360, pets.length ? petTop + petHeight + 20 : mainBottom + 28, tray.length ? trayTop + trayHeight + 20 : 0);
  return { all, people, pets, edges, parents, lateral, kinLinks, joined: new Set(shift.keys()), tray, position, width, height, rootId, rootComponent, component, petLeft, petTop, petWidth, petHeight, trayLeft, trayTop, trayWidth, trayHeight };
}

function branchMarkup(layout, prefix) {
  const { parents, position } = layout;
  const byChild = new Map();
  for (const edge of parents) {
    const existing = byChild.get(edge.to) || [];
    existing.push(edge); byChild.set(edge.to, existing);
  }
  const families = new Map();
  for (const [child, edges] of byChild) {
    const ordered = [...edges].sort((a,b) => a.from.localeCompare(b.from) || a.type.localeCompare(b.type));
    const key = ordered.map(edge => edge.from + ':' + edge.type).join('|') + ':' + position.get(child).level;
    if (!families.has(key)) families.set(key, { edges: ordered, children: [] });
    families.get(key).children.push(child);
  }
  return [...families.values()].map((family, groupIndex) => {
    const sources = family.edges.map(edge => {
      const point = position.get(edge.from), person = layout.all.find(member => member.id === edge.from);
      // A parent's age is readable metadata, not a branch junction.
      const ageClearance = person?.kind === 'custom' && person.profile?.age ? 12 : 0;
      return { ...point, exitY: point.y + CARD_H + ageClearance };
    });
    const children = family.children.map(id => position.get(id)).sort((a,b) => a.x-b.x);
    const sourceBottom = Math.max(...sources.map(point => point.exitY));
    const childTop = Math.min(...children.map(point => point.y));
    const startX = sources.reduce((sum, point) => sum + point.x, 0) / sources.length;
    const endX = children.reduce((sum, point) => sum + point.x, 0) / children.length;
    const joinY = sourceBottom + Math.min(22, Math.max(12, (childTop-sourceBottom)/3));
    const forkY = childTop - 20;
    const guardiansOnly = family.edges.every(edge => edge.type === 'guardian');
    const color = guardiansOnly ? '#B6A4D8' : '#D8BF82';
    const stems = sources.map(point => `<path d="M${point.x} ${point.exitY}C${point.x} ${point.exitY+15} ${startX} ${joinY-13} ${startX} ${joinY}"/>`).join('');
    const fork = children.map(point => `<path d="M${endX} ${forkY}C${endX} ${forkY+11} ${point.x} ${point.y-14} ${point.x} ${point.y}"/>`).join('');
    const trunk = `<path class="fd-branch-trunk" d="M${number(startX)} ${number(joinY)}C${number(startX)} ${number((joinY+forkY)/2)} ${number(endX)} ${number((joinY+forkY)/2)} ${number(endX)} ${number(forkY)}"/>`;
    return `<g class="fd-parent-branch ${guardiansOnly?'is-guardian':''}" stroke="${color}" data-family-branch="${groupIndex}" aria-hidden="true">${stems}${trunk}${fork}<circle cx="${number(endX)}" cy="${number(forkY)}" r="2.6" fill="${color}" stroke="none"/><path class="fd-branch-leaf" d="M${number(endX+4)} ${number(forkY-3)}q7-9 13-8q-1 7-13 8Z" fill="${color}" stroke="none"/></g>`;
  }).join('');
}

function sameRowMarkup(layout) {
  const { edges, parents, position } = layout;
  const commonParents = (a,b) => parents.some(first => first.to === a && parents.some(second => second.to === b && second.from === first.from));
  return [...edges.filter(edge => sameGeneration(edge.type)), ...layout.lateral, ...layout.kinLinks].map(edge => {
    if (edge.type === 'sibling' && commonParents(edge.from,edge.to)) return '';
    let from = position.get(edge.from), to = position.get(edge.to);
    if (from.x > to.x) [from,to] = [to,from];
    const sameRow = from.y === to.y;
    const adjacent = sameRow && to.x - from.x <= PITCH_X + 1;
    const former = isFormerTie(edge);
    const label = former ? edge.fromLabel : edge.type === 'partner' ? 'Partner' : edge.type === 'guardian' ? 'Guardian' : edge.type === 'kin' ? 'Relative' : 'Sibling';
    const color = former || edge.type === 'kin' ? '#8FA5B3' : edge.type === 'partner' ? '#B7C8D4' : edge.type === 'guardian' ? '#B6A4D8' : '#86B3BA';
    const stacked = !sameRow && Math.abs(from.x - to.x) < CARD_W;
    const side = Math.max(from.x, to.x) + CARD_W/2 - 4;
    const path = adjacent
      ? `M${from.x+34} ${from.y+36}H${to.x-34}`
      : stacked
        ? `M${side} ${from.y+36}C${side+30} ${from.y+36} ${side+30} ${to.y+36} ${side} ${to.y+36}`
        : `M${from.x} ${from.y}C${from.x} ${Math.min(from.y,to.y)-24} ${to.x} ${Math.min(from.y,to.y)-24} ${to.x} ${to.y}`;
    const x = stacked ? side + 22 : (from.x+to.x)/2, y = adjacent ? from.y+36 : stacked ? (from.y+to.y)/2 + 36 : Math.min(from.y,to.y)-17;
    const marker = edge.type === 'partner' && !former
      ? `<path d="M${x} ${y+5}c-13-8-5-15 0-9c5-6 13 1 0 9Z" fill="#102637" stroke="${color}" stroke-width="1.3"/>`
      : `<circle cx="${x}" cy="${y}" r="3.3" fill="#102637" stroke="${color}" stroke-width="1.2"/>`;
    return `<g class="fd-lateral-link fd-${edge.type}-link${former ? ' is-over' : ''}" aria-hidden="true"><path d="${path}" fill="none" stroke="${color}" stroke-width="1.4" stroke-dasharray="${edge.type==='partner'?'4 4':edge.type==='guardian'?'5 4':edge.type==='kin'?'1 6':'2 4'}"/>${marker}<title>${esc(label)}</title></g>`;
  }).join('');
}

function personNode(person, layout, bot, selectedId, prefix, index) {
  const point = layout.position.get(person.id);
  if (!point) return '';
  const selected = person.id === selectedId;
  const root = person.id === layout.rootId;
  const pet = person.kind === 'pet', compact = pet || point.compact === true;
  const canonical = person.kind === 'existing' || person.kind === 'user';
  const connected = pet || layout.joined.has(layout.component.get(person.id));
  const left = point.x-CARD_W/2;
  // The card and the details panel use the same wording.
  const relation = `${person.deceased && compact ? 'Deceased · ' : ''}${tidy(relationshipToUser(bot, person.id))}`;
  const portrait = safePortrait(person.portrait);
  const age = !canonical && !compact && person.profile?.age ? tidy(person.profile.age) : '';
  const avatarFill = root ? '#484536' : person.kind === 'custom' ? '#393E50' : pet ? '#274743' : '#294457';
  const accent = root ? '#E9CF98' : person.kind === 'custom' ? '#CCBCE5' : pet ? '#B7D7BE' : '#BDCFD9';
  const clip = `${prefix}-portrait-${index}`;
  const ax = compact ? 29 : CARD_W/2, ay = compact ? 29 : 36, radius = compact ? 20 : 29;
  const avatar = portrait
    ? `<image href="${esc(portrait)}" x="${ax-radius}" y="${ay-radius}" width="${radius*2}" height="${radius*2}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/>`
    : `<circle cx="${ax}" cy="${ay}" r="${radius}" fill="${avatarFill}"/><text x="${ax}" y="${ay+6}" text-anchor="middle" class="fd-initials" fill="${accent}">${esc(initials(person.name))}</text>`;
  const marker = compact ? '' : root
    ? '<g class="fd-root-badge"><circle cx="107" cy="58" r="9" fill="#243B42" stroke="#E4C889" stroke-opacity=".5"/><path d="m107 52 1.8 4.2 4.2 1.8-4.2 1.8-1.8 4.2-1.8-4.2-4.2-1.8 4.2-1.8Z" fill="#ECD39B"/></g>'
    : person.kind === 'custom'
      ? '<g class="fd-original-badge"><circle cx="107" cy="58" r="8" fill="#26384A" stroke="#BCAAce" stroke-opacity=".45"/><path d="M105 54c6-1 7 3 3 6-4 1-6-2-3-6Z" fill="none" stroke="#C7B7DC" stroke-width="1.2"/></g>'
      : '';
  const name = compact
    ? `<text x="58" y="24" class="fd-person-name" fill="#EEF1ED">${esc(fitText(person.name,102,16))}</text><text x="58" y="43" class="fd-person-relation fd-pet-relation" fill="${pet ? '#AAC8B9' : '#A9BDCB'}">${esc(fitText(relation,102,12))}</text>`
    : `<text x="${CARD_W/2}" y="85" text-anchor="middle" class="fd-person-name" fill="#EEF1ED">${esc(fitText(person.name,CARD_W-16,16))}</text><text x="${CARD_W/2}" y="105" text-anchor="middle" class="fd-person-relation" fill="${root?'#E4C992':'#A9BDCB'}">${esc(fitText(relation,CARD_W-14,14))}</text>${age?`<text x="${CARD_W/2}" y="121" text-anchor="middle" class="fd-person-age" fill="#AFA2C5">${esc(fitText(age,CARD_W-18,12))}</text>`:''}`;
  const passed = person.deceased && !compact ? `<g class="fd-deceased" aria-hidden="true"><rect x="${CARD_W/2-33}" y="53" width="66" height="17" rx="8.5" fill="#151D25" stroke="#9FB0BC" stroke-opacity=".6"/><text x="${CARD_W/2}" y="65" text-anchor="middle" fill="#D5DEE4">Deceased</text></g>` : '';
  const pictureLabel = `${portrait ? 'Change' : 'Add'} picture for ${person.name}`;
  const cameraX = compact ? 13 : ax + radius - 1, cameraY = compact ? 12 : ay - radius + 2;
  const pictureControl = `<g class="fd-picture-control" transform="translate(${number(left + cameraX)} ${number(point.y + cameraY)})" role="button" tabindex="0" aria-label="${esc(pictureLabel)}" data-action="family:portrait-upload" data-bot-id="${esc(bot.id)}" data-id="${esc(person.id)}"><title>${esc(pictureLabel)}</title><circle class="fd-picture-hit" r="15" fill="#0B2030" fill-opacity=".01"/><circle class="fd-picture-button" r="12" fill="#213B49" stroke="#D8C493" stroke-opacity=".7" stroke-width="1.1"/><path d="M-7-3h3l1.4-2h5.2L4-3h3v9H-7Z" fill="none" stroke="#EAD5A7" stroke-width="1.35" stroke-linejoin="round"/><circle cx="0" cy="1" r="2.6" fill="none" stroke="#EAD5A7" stroke-width="1.25"/></g>`;
  const labelBacking = compact ? '' : `<rect class="fd-person-label-backing" x="7" y="71" width="${CARD_W-14}" height="${age?54:39}" rx="10" fill="#0D2233" fill-opacity=".91"/>`;
  return `<g class="fd-node ${root?'is-root':''} ${selected?'is-selected':''} ${connected?'':'is-unlinked'} ${person.deceased?'is-deceased':''} fd-node-${esc(person.kind)}" transform="translate(${number(left)} ${point.y})" role="button" tabindex="0" aria-pressed="${selected}" aria-label="${esc(`${person.name}${relation && relation !== tidy(person.name) ? `. ${relation.replace(/^Deceased · /, '')}` : ''}${person.deceased ? '. Deceased' : ''}${age?`. Age ${age}`:''}. Select to view relationships.`)}" data-action="family:select" data-id="${esc(person.id)}"><title>${esc(`${person.name} · ${relation}${person.deceased && !compact ? ' · Deceased' : ''}`)}</title><defs><clipPath id="${clip}"><circle cx="${ax}" cy="${ay}" r="${radius}"/></clipPath></defs><rect class="fd-node-surface" x="1" y="1" width="${CARD_W-2}" height="${compact?62:CARD_H-1}" rx="${compact?12:20}" fill="${selected?'#D8C28C':'#B6CED8'}" fill-opacity="${selected?'.07':compact?'.045':'0'}" stroke="${selected?'#D8C28C':'#ADC9D6'}" stroke-opacity="${selected?'.28':compact?'.1':'0'}" stroke-width="1"/><circle class="fd-avatar-halo" cx="${ax}" cy="${ay}" r="${radius+4}" fill="#0D2233" stroke="${selected?'#EAD098':root?'#9E916B':accent}" stroke-opacity="${selected?'.95':'.22'}" stroke-width="${selected?2:1}"/>${avatar}<circle cx="${ax}" cy="${ay}" r="${radius}" fill="none" stroke="${accent}" stroke-opacity=".22"/>${labelBacking}${passed && marker ? `<g transform="translate(-46 -42)">${marker}</g>` : marker}${passed}${name}</g>${pictureControl}`;
}

export function renderFamilyDiagram(bot, { selectedId='', zoom=1, idPrefix='family-tree' }={}) {
  const prefix = String(idPrefix).replace(/[^a-zA-Z0-9_-]/g,'') || 'family-tree';
  const layout = makeLayout(bot);
  const scale = Number.isFinite(Number(zoom)) ? Math.max(.65,Math.min(1.6,Number(zoom))) : 1;
  const { width, height, pets } = layout;
  const petBackdrop = pets.length ? `<g class="fd-pets-nook" aria-hidden="true"><rect x="${layout.petLeft}" y="${layout.petTop}" width="${layout.petWidth}" height="${layout.petHeight}" rx="14" fill="#173137" fill-opacity=".45" stroke="#86B39D" stroke-opacity=".12"/><path d="M${layout.petLeft+15} ${layout.petTop+17}q6-9 12 0q0 7-6 4q-6 3-6-4Zm-3-8a2 2 0 1 0 .01 0m7-4a2 2 0 1 0 .01 0m7 4a2 2 0 1 0 .01 0" fill="none" stroke="#B8D6BC" stroke-width="1.4"/><text x="${layout.petLeft+36}" y="${layout.petTop+22}" class="fd-pets-title" fill="#B9D4C4">Pets</text></g>` : '';
  const trayBackdrop = layout.tray.length ? `<g class="fd-tray" aria-hidden="true"><rect x="${layout.trayLeft}" y="${layout.trayTop}" width="${layout.trayWidth}" height="${layout.trayHeight}" rx="14" fill="#13293A" fill-opacity=".55" stroke="#ADC9D6" stroke-opacity=".14" stroke-dasharray="4 4"/><text x="${layout.trayLeft+16}" y="${layout.trayTop+22}" class="fd-pets-title" fill="#A9BDCB">Not connected yet</text></g>` : '';
  return `<div class="fd-family-diagram"><div class="fd-scroll-region" tabindex="0" role="region" data-family-scroll="${esc(bot?.id || '')}" aria-label="Scrollable family tree for ${esc(bot?.name || 'this bot')}"><div class="fd-canvas-size" style="width:${number(width*scale)}px"><svg class="fd-tree-canvas" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="group" aria-labelledby="${prefix}-title" aria-describedby="${prefix}-description" xmlns="http://www.w3.org/2000/svg"><title id="${prefix}-title">${esc(bot?.name || 'Your')} family tree</title><desc id="${prefix}-description">A decorative tree stands behind the family. Thin gold relationship lines branch downward from parents to children, and dashed violet lines from guardians. Dashed lines join partners (marked with a heart), and dotted lines join siblings (marked with a dot) and more distant relatives. Select a person to read their relationships, or use their camera button to add a picture. The arrow keys move between people. Pets are grouped at the lower right, and people who are not connected yet wait at the lower left.</desc><defs><radialGradient id="${prefix}-canopy"><stop offset="0" stop-color="#B9B26E" stop-opacity=".06"/><stop offset="1" stop-color="#B9B26E" stop-opacity="0"/></radialGradient><pattern id="${prefix}-dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".65" fill="#BDD1D8" fill-opacity=".035"/></pattern></defs><g aria-hidden="true"><rect width="${width}" height="${height}" fill="#0D2233"/><rect width="${width}" height="${height}" fill="url(#${prefix}-dots)"/><ellipse cx="${width/2}" cy="${Math.min(height/2,300)}" rx="${width*.45}" ry="${Math.max(160,height*.38)}" fill="url(#${prefix}-canopy)"/></g>${renderFamilyTreeArt(layout,prefix)}${branchMarkup(layout,prefix)}${sameRowMarkup(layout)}${petBackdrop}${trayBackdrop}${layout.all.map((person,index)=>personNode(person,layout,bot,selectedId,prefix,index)).join('')}</svg></div></div><div class="fd-tree-legend" aria-label="Family tree legend"><span><i class="fd-legend-branch" aria-hidden="true"></i>Parent to child</span><span><i class="fd-legend-partner" aria-hidden="true"></i>Partners</span><span><i class="fd-legend-sibling" aria-hidden="true"></i>Siblings</span><span><i class="fd-legend-guardian" aria-hidden="true"></i>Guardians</span>${layout.kinLinks.length ? '<span><i class="fd-legend-kin" aria-hidden="true"></i>Other relatives</span>' : ''}<span><i class="fd-legend-original" aria-hidden="true"></i>Original character</span>${pets.length ? '<span><i class="fd-legend-pet" aria-hidden="true"></i>Pets</span>' : ''}</div><p class="fd-tree-help">Select a person to explore their connections. Use their camera button to add a picture.</p></div>`;
}
