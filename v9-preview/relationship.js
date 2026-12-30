// How the user knows a person. NULL means "not chosen": people with a workplace then count as work.
export const relationshipOptions = [
  {id: 'work', label: '仕事'},
  {id: 'family', label: '家族'},
  {id: 'friend', label: '友人'},
  {id: 'other', label: 'その他'},
];
export const relationshipFilters = [
  {id: 'all', label: '全員', kinds: null},
  {id: 'work', label: '仕事', kinds: ['work']},
  {id: 'private', label: '家族・友人', kinds: ['family', 'friend']},
  {id: 'other', label: 'その他', kinds: ['other']},
];
export const MAX_CONNECTION_NOTE = 100;

export function savedRelationshipKinds(person) {
  const saved = Array.isArray(person?.relationship_kinds) ? person.relationship_kinds : [];
  return relationshipOptions.map(option => option.id).filter(id => saved.includes(id));
}

export function relationshipKinds(person, assignment) {
  const saved = savedRelationshipKinds(person);
  if (saved.length) return saved;
  return assignment ? ['work'] : [];
}

export function matchesRelationshipFilter(person, assignment, filterId) {
  const kinds = relationshipFilters.find(filter => filter.id === filterId)?.kinds;
  return !kinds || relationshipKinds(person, assignment).some(kind => kinds.includes(kind));
}

export function connectionText(person) {
  const kinds = savedRelationshipKinds(person).filter(kind => kind !== 'work');
  if (!kinds.length) return '';
  return String(person.connection_note || '').trim() ||
    relationshipOptions.filter(option => kinds.includes(option.id)).map(option => option.label).join('・');
}

// The one line under a name. `affiliation` is the workplace text, or its "not registered" wording.
export function relationshipLine(person, assignment, affiliation) {
  const connection = connectionText(person);
  if (!connection) return affiliation;
  return assignment && savedRelationshipKinds(person).includes('work') ? `${affiliation} · ${connection}` : connection;
}

export function relationshipSearchText(person) {
  const labels = relationshipOptions.filter(option => option.id !== 'work' && savedRelationshipKinds(person).includes(option.id));
  return labels.length ? [connectionText(person), ...labels.map(option => option.label)].join(' ') : '';
}

export function relationshipValues(kinds, note) {
  const relationship_kinds = relationshipOptions.map(option => option.id).filter(id => kinds.includes(id));
  return {
    relationship_kinds: relationship_kinds.length ? relationship_kinds : null,
    connection_note: String(note || '').trim().slice(0, MAX_CONNECTION_NOTE) || null,
  };
}
